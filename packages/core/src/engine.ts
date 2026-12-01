import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AuditRunResultSchema,
  PROOFLAB_V2_SCHEMA_VERSION,
  ProofLabError,
  createDefaultEpistemicDisclosure,
  type AuditRunResult,
  type AuditSpec,
  type EvidenceBucket,
  type ProjectInspection,
  type RunComparison,
  type Severity,
  type UnifiedFinding,
} from './types/audit.js';
import { AdapterRegistry } from './adapters/registry.js';
import type {
  SupportedPlatformKind,
  TargetPlatformAdapter,
} from './adapters/types.js';
import { loadProofLabConfig } from './config/configStore.js';
import {
  inspectProject,
  type InspectProjectInput,
} from './inspector/projectInspector.js';
import {
  createTestSpec,
  loadTestSpec,
  type CreateTestSpecInput,
  type CreateTestSpecOutput,
} from './spec/specBuilder.js';
import {
  assertPathInsideRoot,
  assertScenariosRespectMutationPolicy,
  createSecurityPolicy,
  validateTargetUrl,
} from './security/targetPolicy.js';
import { SecretRedactor, sanitizeUrlForReport } from './security/redactor.js';
import {
  getRunDirectory,
  listAuditRuns,
  loadAuditRun,
  saveAuditRun,
} from './storage/runStore.js';
import { extractUnifiedFindings } from './explainer/plainLanguage.js';
import {
  compareRuns,
  type CompareRunsOptions,
} from './compare/runComparator.js';
import {
  exportAuditReport,
  type ExportReportFormat,
  type ExportReportOutput,
} from './export/reportExporter.js';

export interface RunUxAuditInput {
  projectRoot: string;
  specId?: string;
  inlineSpec?: Omit<CreateTestSpecInput, 'projectRoot' | 'persist'>;
  targetUrl?: string;
  staticDir?: string;
  platform?: SupportedPlatformKind;
  includeLighthouse?: boolean;
  allowMutations?: boolean;
  allowedOrigins?: string[];
  maxRunDurationMs?: number;
  userConfigPath?: string;
}

export interface GetFindingsInput {
  projectRoot: string;
  runId: string;
  bucket?: EvidenceBucket;
  minSeverity?: Severity;
  limit?: number;
}

export interface GetFindingsOutput {
  runId: string;
  epistemic: AuditRunResult['epistemic'];
  totalCount: number;
  findings: UnifiedFinding[];
}

export interface CompareAbUrlsInput {
  projectRoot: string;
  urlA: string;
  urlB: string;
  labelA?: string;
  labelB?: string;
  userGoal?: string;
  includeLighthouse?: boolean;
  maxRunDurationMs?: number;
  userConfigPath?: string;
}

export interface CompareAbUrlsOutput {
  specId: string;
  labelA: string;
  labelB: string;
  urlA: string;
  urlB: string;
  runA: AuditRunResult;
  runB: AuditRunResult;
  findingsA: UnifiedFinding[];
  findingsB: UnifiedFinding[];
  comparison: RunComparison;
}

export class ProofLabEngine {
  readonly adapters = new AdapterRegistry();

  constructor(initialAdapters: TargetPlatformAdapter[] = []) {
    for (const adapter of initialAdapters) {
      this.adapters.register(adapter);
    }
  }

  registerAdapter(adapter: TargetPlatformAdapter): void {
    this.adapters.register(adapter);
  }

  async inspectProject(input: InspectProjectInput): Promise<ProjectInspection> {
    const config = await loadProofLabConfig(input.projectRoot);
    return inspectProject({
      ...input,
      allowedOrigins: [
        ...config.project.allowedOrigins,
        ...(input.allowedOrigins ?? []),
      ],
    });
  }

  async createTestSpec(
    input: CreateTestSpecInput,
  ): Promise<CreateTestSpecOutput> {
    return createTestSpec(input);
  }

  async runUxAudit(input: RunUxAuditInput): Promise<AuditRunResult> {
    const startedAt = Date.now();
    const resolvedRoot = path.resolve(input.projectRoot);
    const platform = input.platform ?? 'web';
    const adapter = this.adapters.get(platform);
    const config = await loadProofLabConfig(resolvedRoot, {
      userConfigPath: input.userConfigPath,
    });

    let spec: AuditSpec;
    if (input.specId) {
      spec = await loadTestSpec(resolvedRoot, input.specId);
    } else if (input.inlineSpec) {
      const created = await createTestSpec({
        ...input.inlineSpec,
        projectRoot: resolvedRoot,
        persist: true,
      });
      spec = created.spec;
    } else {
      const inspection = await inspectProject({
        projectRoot: resolvedRoot,
        probeServer: false,
      });
      const created = await createTestSpec({
        projectRoot: resolvedRoot,
        title: `UX Audit — ${inspection.projectName}`,
        targetUrl: input.targetUrl ?? config.project.defaultTargetUrl,
        staticDir: input.staticDir ?? config.project.staticDir,
        userGoals: inspection.suggestedUserGoals,
        routes:
          config.project.defaultRoutes.length > 0
            ? config.project.defaultRoutes
            : inspection.discoveredRoutes,
        viewports: config.project.defaultViewports,
        checks: {
          includeLighthouse:
            input.includeLighthouse ?? config.user.includeLighthouseByDefault,
        },
        persist: true,
      });
      spec = created.spec;
    }

    if (input.includeLighthouse !== undefined) {
      spec = {
        ...spec,
        checks: {
          ...spec.checks,
          includeLighthouse: input.includeLighthouse,
        },
      };
    }

    const effectiveTargetUrl =
      input.targetUrl ?? spec.targetUrl ?? config.project.defaultTargetUrl;
    const effectiveStaticDir =
      input.staticDir ?? spec.staticDir ?? config.project.staticDir;

    if (!effectiveTargetUrl && !effectiveStaticDir) {
      throw new ProofLabError(
        'INVALID_INPUT',
        'No targetUrl or staticDir specified for audit execution.',
        {
          hint: 'Pass targetUrl (e.g., http://127.0.0.1:5173) or staticDir (e.g., ".") for static HTML sites.',
        },
      );
    }

    const policy = createSecurityPolicy({
      projectRoot: resolvedRoot,
      allowedOrigins: [
        ...config.project.allowedOrigins,
        ...(input.allowedOrigins ?? []),
      ],
      allowMutations: input.allowMutations ?? config.project.allowMutations,
      maxRunDurationMs: input.maxRunDurationMs,
    });

    if (effectiveTargetUrl) {
      validateTargetUrl(effectiveTargetUrl, policy.allowedOrigins);
      assertScenariosRespectMutationPolicy(
        effectiveTargetUrl,
        spec.scenarios,
        policy,
      );
    }

    let safeStaticDir: string | undefined;
    if (effectiveStaticDir) {
      safeStaticDir = assertPathInsideRoot(effectiveStaticDir, resolvedRoot);
    }

    const inspection = await inspectProject({
      projectRoot: resolvedRoot,
      probeServer: false,
    });

    const runId = `run-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID().slice(0, 6)}`;
    const artifactDir = getRunDirectory(resolvedRoot, runId);
    await fs.mkdir(artifactDir, { recursive: true });

    const redactor = new SecretRedactor();

    const adapterOutput = await adapter.executeAudit({
      runId,
      spec,
      targetUrl: effectiveTargetUrl,
      staticDir: safeStaticDir,
      artifactDir,
      policy,
      redactor,
      frameworkDetected: inspection.framework,
      projectName: inspection.projectName,
      browserExecutablePath: config.user.browserExecutablePath,
    });

    const rawRun: AuditRunResult = {
      schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
      runId,
      specId: spec.specId,
      specTitle: spec.title,
      createdAtIso: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
      platform: adapter.platform,
      adapterId: adapter.id,
      target: {
        projectName: inspection.projectName,
        projectRoot: resolvedRoot,
        origin: sanitizeUrlForReport(adapterOutput.resolvedOrigin),
        frameworkDetected: inspection.framework,
        routesAudited: adapterOutput.routesAudited,
        viewports: spec.viewports,
      },
      epistemic: createDefaultEpistemicDisclosure(),
      automatedTaskChecks: adapterOutput.automatedTaskChecks,
      accessibilityViolations: adapterOutput.accessibilityViolations,
      performanceMeasurements: adapterOutput.performanceMeasurements,
      heuristicObservations: adapterOutput.heuristicObservations,
      humanUsabilityEvidence: {
        status: 'none_recorded',
        sessionCount: 0,
        linkedSessionIds: [],
        note: 'No human usability sessions are attached to this automated audit run. Run ProofLab Human A/B studies separately to collect human participant data.',
      },
      artifacts: adapterOutput.artifacts,
      redactionSummary: redactor.getSummary(),
      environment: {
        nodeVersion: process.version,
        os: `${os.platform()}-${os.arch()}`,
        browserName: adapterOutput.browserName,
        ...(adapterOutput.browserVersion
          ? { browserVersion: adapterOutput.browserVersion }
          : {}),
      },
    };

    const redactedRun = AuditRunResultSchema.parse(
      redactor.redactValue(rawRun),
    );
    redactedRun.redactionSummary = redactor.getSummary();

    await saveAuditRun(resolvedRoot, redactedRun);
    return redactedRun;
  }

  async getFindings(input: GetFindingsInput): Promise<GetFindingsOutput> {
    const run = await loadAuditRun(input.projectRoot, input.runId);
    const all = extractUnifiedFindings(run, {
      bucket: input.bucket,
      minSeverity: input.minSeverity,
    });
    const limit = Math.min(input.limit ?? 25, 100);
    return {
      runId: run.runId,
      epistemic: run.epistemic,
      totalCount: all.length,
      findings: all.slice(0, limit),
    };
  }

  async compareRuns(
    projectRoot: string,
    baselineRunId: string,
    candidateRunId: string,
    options?: CompareRunsOptions,
  ): Promise<RunComparison> {
    const [baseline, candidate] = await Promise.all([
      loadAuditRun(projectRoot, baselineRunId),
      loadAuditRun(projectRoot, candidateRunId),
    ]);
    return compareRuns(baseline, candidate, options);
  }

  async exportReport(options: {
    projectRoot: string;
    runId: string;
    compareWithRunId?: string;
    format?: ExportReportFormat;
    outputPath?: string;
  }): Promise<ExportReportOutput> {
    const run = await loadAuditRun(options.projectRoot, options.runId);
    let comparison: RunComparison | undefined;
    if (options.compareWithRunId) {
      const baseline = await loadAuditRun(
        options.projectRoot,
        options.compareWithRunId,
      );
      comparison = compareRuns(baseline, run);
    }
    return exportAuditReport({
      projectRoot: options.projectRoot,
      run,
      comparison,
      format: options.format ?? 'markdown',
      outputPath: options.outputPath,
    });
  }

  async listRuns(projectRoot: string): Promise<AuditRunResult[]> {
    return listAuditRuns(projectRoot);
  }

  /**
   * Compares two live website URLs (Version A vs. Version B) side-by-side under
   * one shared deterministic audit spec (desktop + mobile, WCAG 2.2 AA Axe,
   * responsive & UX heuristics, and lab Web Vitals).
   */
  async compareAbUrls(
    input: CompareAbUrlsInput,
  ): Promise<CompareAbUrlsOutput> {
    const resolvedRoot = path.resolve(input.projectRoot);
    const parseSafeHttpUrl = (raw: string, fieldName: string): URL => {
      let parsed: URL;
      try {
        parsed = new URL(raw.trim());
      } catch {
        throw new ProofLabError(
          'INVALID_INPUT',
          `${fieldName} must be a valid http:// or https:// URL.`,
          { hint: 'Include https:// or http:// (for example, https://example.com or http://127.0.0.1:3000).' },
        );
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new ProofLabError(
          'INVALID_INPUT',
          `${fieldName} must use http:// or https://.`,
        );
      }
      if (parsed.username || parsed.password) {
        throw new ProofLabError(
          'TARGET_BLOCKED_BY_POLICY',
          `${fieldName} must not contain embedded credentials.`,
        );
      }
      return parsed;
    };

    const parsedA = parseSafeHttpUrl(input.urlA, 'urlA');
    const parsedB = parseSafeHttpUrl(input.urlB, 'urlB');
    const routeA = `${parsedA.pathname || '/'}${parsedA.search || ''}`;
    const routeB = `${parsedB.pathname || '/'}${parsedB.search || ''}`;

    const labelA = (input.labelA?.trim() || 'Version A').slice(0, 60);
    const labelB = (input.labelB?.trim() || 'Version B').slice(0, 60);
    const goalText =
      input.userGoal?.trim() ||
      `Compare ${labelA} and ${labelB} for usability, accessibility, and mobile layout clarity`;

    const abSlug = crypto
      .createHash('sha256')
      .update(`${parsedA.toString()}::${parsedB.toString()}::${goalText}`)
      .digest('hex')
      .slice(0, 10);
    const sharedSpecId = `ab-compare-${abSlug}`;

    const abViewports = [
      { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
      { name: 'mobile-375', width: 375, height: 812, isMobile: true },
    ];

    const runA = await this.runUxAudit({
      projectRoot: resolvedRoot,
      targetUrl: parsedA.origin,
      allowedOrigins: [parsedA.origin],
      includeLighthouse: input.includeLighthouse ?? false,
      maxRunDurationMs: input.maxRunDurationMs ?? 45_000,
      userConfigPath: input.userConfigPath,
      inlineSpec: {
        specId: sharedSpecId,
        title: `A/B Comparison — ${labelA} vs. ${labelB}`,
        targetUrl: parsedA.origin,
        userGoals: [goalText],
        routes: [routeA],
        viewports: abViewports,
        checks: {
          accessibility: true,
          responsive: true,
          keyboard: true,
          reducedMotion: true,
          performance: true,
          includeLighthouse: input.includeLighthouse ?? false,
          screenshots: true,
        },
      },
    });

    const runB = await this.runUxAudit({
      projectRoot: resolvedRoot,
      targetUrl: parsedB.origin,
      allowedOrigins: [parsedB.origin],
      includeLighthouse: input.includeLighthouse ?? false,
      maxRunDurationMs: input.maxRunDurationMs ?? 45_000,
      userConfigPath: input.userConfigPath,
      inlineSpec: {
        specId: sharedSpecId,
        title: `A/B Comparison — ${labelA} vs. ${labelB}`,
        targetUrl: parsedB.origin,
        userGoals: [goalText],
        routes: [routeB],
        viewports: abViewports,
        checks: {
          accessibility: true,
          responsive: true,
          keyboard: true,
          reducedMotion: true,
          performance: true,
          includeLighthouse: input.includeLighthouse ?? false,
          screenshots: true,
        },
      },
    });

    const comparison = compareRuns(runA, runB);
    const findingsA = extractUnifiedFindings(runA);
    const findingsB = extractUnifiedFindings(runB);

    return {
      specId: sharedSpecId,
      labelA,
      labelB,
      urlA: sanitizeUrlForReport(parsedA.toString()),
      urlB: sanitizeUrlForReport(parsedB.toString()),
      runA,
      runB,
      findingsA,
      findingsB,
      comparison,
    };
  }
}
