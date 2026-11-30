import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AuditChecksConfigSchema,
  AuditSpecSchema,
  DEFAULT_VIEWPORTS,
  PROOFLAB_V2_SCHEMA_VERSION,
  ProofLabError,
  TaskScenarioSchema,
  ViewportPresetSchema,
  type AuditChecksConfig,
  type AuditSpec,
  type TaskScenario,
  type ViewportPreset,
} from '../types/audit.js';
import {
  assertPathInsideRoot,
  DEFAULT_EXECUTION_LIMITS,
} from '../security/targetPolicy.js';

export interface CreateTestSpecInput {
  projectRoot: string;
  specId?: string;
  title: string;
  targetUrl?: string;
  staticDir?: string;
  userGoals: string[];
  routes?: string[];
  viewports?: ViewportPreset[];
  scenarios?: TaskScenario[];
  checks?: Partial<AuditChecksConfig>;
  persist?: boolean;
}

export interface CreateTestSpecOutput {
  spec: AuditSpec;
  specPath: string | null;
  gherkinPreview: string;
  validationWarnings: string[];
}

export function renderSpecAsGherkin(spec: AuditSpec): string {
  const lines: string[] = [
    `Feature: ${spec.title}`,
    `  As a user evaluating ${spec.routes.join(', ')}`,
    `  I want measurable automated UX, accessibility, and responsive checks`,
    `  So that verifiable engineering issues are surfaced before release`,
    '',
  ];

  if (spec.scenarios.length === 0) {
    lines.push(
      `  Scenario: Baseline route accessibility, responsive layout, and performance sweep`,
      `    Given the application is reachable at the configured target`,
      `    When ProofLab audits routes ${spec.routes.join(', ')} across ${spec.viewports.map((v) => `${v.width}x${v.height}`).join(', ')}`,
      `    Then zero critical or serious automated accessibility violations, horizontal overflows, or unlabelled interactive controls should occur`,
    );
  } else {
    for (const scenario of spec.scenarios) {
      lines.push(
        `  Scenario: ${scenario.name}`,
        `    Given ${scenario.given}`,
        `    When ${scenario.when}`,
        `    Then ${scenario.then}`,
        '',
      );
    }
  }

  return lines.join('\n').trim() + '\n';
}

export async function createTestSpec(
  input: CreateTestSpecInput,
): Promise<CreateTestSpecOutput> {
  const resolvedRoot = path.resolve(input.projectRoot);
  const validationWarnings: string[] = [];

  if (!input.title || input.title.trim().length === 0) {
    throw new ProofLabError('SPEC_INVALID', 'Spec title must be a non-empty string.');
  }

  const routes = (input.routes && input.routes.length > 0 ? input.routes : ['/'])
    .map((r) => (r.startsWith('/') ? r : `/${r}`))
    .slice(0, DEFAULT_EXECUTION_LIMITS.maxRoutes);

  if (input.routes && input.routes.length > DEFAULT_EXECUTION_LIMITS.maxRoutes) {
    validationWarnings.push(
      `Routes truncated to execution safety cap (${DEFAULT_EXECUTION_LIMITS.maxRoutes}).`,
    );
  }

  const viewports = (
    input.viewports && input.viewports.length > 0
      ? input.viewports
      : DEFAULT_VIEWPORTS
  ).map((vp) => ViewportPresetSchema.parse(vp));

  const scenarios = (input.scenarios ?? []).map((sc) =>
    TaskScenarioSchema.parse(sc),
  );

  if (scenarios.length === 0) {
    validationWarnings.push(
      'No multi-step task scenarios provided; audit will run route-level accessibility, responsive, keyboard, reduced-motion, performance, and UX heuristic checks.',
    );
  }

  const checks = AuditChecksConfigSchema.parse(input.checks ?? {});
  const specId =
    input.specId?.trim() ||
    `spec-${crypto.randomUUID().slice(0, 8)}`;

  const spec: AuditSpec = AuditSpecSchema.parse({
    schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
    specId,
    title: input.title.trim(),
    createdAtIso: new Date().toISOString(),
    projectRoot: resolvedRoot,
    ...(input.targetUrl ? { targetUrl: input.targetUrl } : {}),
    ...(input.staticDir ? { staticDir: input.staticDir } : {}),
    userGoals:
      input.userGoals.length > 0
        ? input.userGoals
        : ['Verify primary user interaction and interface usability'],
    routes,
    viewports,
    scenarios,
    checks,
  });

  let specPath: string | null = null;
  if (input.persist !== false) {
    const specsDir = assertPathInsideRoot(
      path.join('.prooflab', 'specs'),
      resolvedRoot,
    );
    await fs.mkdir(specsDir, { recursive: true });
    specPath = assertPathInsideRoot(
      path.join('.prooflab', 'specs', `${spec.specId}.json`),
      resolvedRoot,
    );
    await fs.writeFile(specPath, JSON.stringify(spec, null, 2), 'utf8');
  }

  return {
    spec,
    specPath,
    gherkinPreview: renderSpecAsGherkin(spec),
    validationWarnings,
  };
}

export async function loadTestSpec(
  projectRoot: string,
  specId: string,
): Promise<AuditSpec> {
  const safeId = specId.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeId || safeId !== specId) {
    throw new ProofLabError(
      'SPEC_INVALID',
      `Invalid specId "${specId}". Only alphanumeric characters, ".", "_", and "-" are permitted.`,
    );
  }
  const specPath = assertPathInsideRoot(
    path.join('.prooflab', 'specs', `${safeId}.json`),
    projectRoot,
  );
  try {
    const raw = await fs.readFile(specPath, 'utf8');
    return AuditSpecSchema.parse(JSON.parse(raw));
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT'
    ) {
      throw new ProofLabError(
        'SPEC_NOT_FOUND',
        `Test spec "${specId}" was not found under .prooflab/specs/.`,
        { hint: 'Run create_test_spec first or list existing specs in .prooflab/specs/.' },
      );
    }
    throw new ProofLabError(
      'SPEC_INVALID',
      `Failed to load spec "${specId}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
