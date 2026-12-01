import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  EvidenceBucketSchema,
  ProofLabEngine,
  ProofLabError,
  SeveritySchema,
  type ExportReportFormat,
} from '@prooflab/core';
import { startDashboardServer } from './dashboardServer.js';
import { runDoctor, type DoctorReport } from './doctor.js';
import { createDefaultCliEngine } from './engineFactory.js';
import {
  ALL_AGENT_HARNESSES,
  runInitAgent,
  type AgentHarnessSelection,
  type ConfigScope,
  type InitAgentResult,
  type TargetOs,
} from './harnesses/index.js';

export const PROOFLAB_CLI_VERSION = '3.0.0' as const;

export interface RunCliDeps {
  engine?: ProofLabEngine;
  stdout?: (s: string) => void;
  stderr?: (s: string) => void;
  cwd?: string;
  homeDir?: string;
}

const VALID_HARNESSES = new Set<AgentHarnessSelection>([
  ...ALL_AGENT_HARNESSES,
  'all',
]);

const HARNESS_LIST_HELP = [...ALL_AGENT_HARNESSES, 'all'].join('|');

const VALID_SCOPES = new Set<ConfigScope>(['project', 'user']);
const VALID_OS = new Set<TargetOs>(['macos', 'linux', 'windows']);
const VALID_FORMATS = new Set<ExportReportFormat>(['json', 'markdown', 'html']);

function formatHelp(): string {
  return [
    `ProofLab CLI v${PROOFLAB_CLI_VERSION} — Automated Engineering UX Audit Harness`,
    '',
    'Usage:',
    '  prooflab inspect [--project <dir>] [--url <url>] [--static-dir <dir>] [--json]',
    '  prooflab spec --title <t> [--goal <g>...] [--route <r>...] [--url <url>] [--static-dir <dir>] [--project <dir>] [--json]',
    '  prooflab audit [--spec <id>] [--url <url>] [--static-dir <dir>] [--platform web] [--project <dir>] [--lighthouse] [--allow-mutations] [--json]',
    '  prooflab flow [--url <url>] [--static-dir <dir>] [--route <r>] [--goal <g>] [--project <dir>] [--no-mobile] [--lighthouse] [--json]',
    '  prooflab ab --url-a <urlA> --url-b <urlB> [--label-a <name>] [--label-b <name>] [--goal <text>] [--project <dir>] [--json]',
    '  prooflab findings --run <runId> [--bucket <b>] [--min-severity <s>] [--limit <n>] [--project <dir>] [--json]',
    '  prooflab compare --baseline <id> --candidate <id> [--project <dir>] [--json]',
    '  prooflab export --run <id> [--compare <baseId>] [--format json|markdown|html] [--out <path>] [--project <dir>] [--json]',
    `  prooflab init-agent <${HARNESS_LIST_HELP}> [--scope project|user] [--os macos|linux|windows] [--local-bin] [--remote-url <url>] [--install-skill] [--install-rules] [--write] [--confirm-user-scope] [--project <dir>] [--json]`,
    `  prooflab doctor [--agent <${HARNESS_LIST_HELP}>] [--project <dir>] [--skip-mcp-probe] [--json]`,
    '  prooflab dashboard [--project <dir>] [--port 4180]',
    '',
    'Notes:',
    '  - Automated audits report separated evidence buckets with isHumanUsabilityEvidence=false.',
    '  - ProofLab never invents synthetic UX scores and never edits target project source code.',
    '  - init-agent defaults to --dry-run; --scope user --write requires --confirm-user-scope.',
    '',
  ].join('\n');
}

function emitError(
  err: unknown,
  asJson: boolean,
  stderr: (s: string) => void,
): number {
  const structured =
    err instanceof ProofLabError
      ? err.toStructured()
      : {
          code: 'INVALID_INPUT',
          message: err instanceof Error ? err.message : String(err),
        };

  if (asJson) {
    stderr(`${JSON.stringify({ error: structured }, null, 2)}\n`);
  } else {
    stderr(`Error [${structured.code}]: ${structured.message}\n`);
    if ('hint' in structured && structured.hint) {
      stderr(`Hint: ${structured.hint}\n`);
    }
  }
  return 1;
}

function formatInitAgentHuman(result: InitAgentResult): string {
  const lines: string[] = [
    `ProofLab Agent Setup (${result.dryRun ? 'DRY RUN — no files written' : 'WRITTEN'})`,
    `Scope: ${result.scope} | Target OS: ${result.os}`,
    '',
  ];

  for (const plan of result.plans) {
    lines.push(
      `=== ${plan.displayName} (${plan.harness}) ===`,
      `  Config (${plan.os}): ${plan.configPath}`,
      `  macOS/Linux path: ${plan.macosPath}`,
      `  Windows path:     ${plan.windowsPath}`,
      `  Skill (${plan.os}):  ${plan.skillPath}`,
      `  Rules (${plan.os}):  ${plan.rulesPath}`,
      `  Existing config:  ${plan.existingConfigFound ? 'yes (non-destructive merge)' : 'no (new file)'}`,
    );
    if (plan.cliAlternative) {
      lines.push(`  CLI command:      ${plan.cliAlternative}`);
    }
    lines.push(
      '',
      plan.mergedContent.trimEnd(),
      '',
    );
  }

  if (result.wroteFiles.length > 0) {
    lines.push('Wrote files:');
    for (const file of result.wroteFiles) {
      lines.push(`  - ${file}`);
    }
    if (result.installedSkillDirs.length > 0) {
      lines.push('Installed skill directories:');
      for (const dir of result.installedSkillDirs) {
        lines.push(`  - ${dir}`);
      }
    }
    if (result.installedRulesFiles.length > 0) {
      lines.push('Updated agent rules files:');
      for (const file of result.installedRulesFiles) {
        lines.push(`  - ${file}`);
      }
    }
  } else {
    lines.push(
      'Dry run complete. Re-run with `--write --scope project` (or `--write --scope user --confirm-user-scope`) to write files.',
    );
  }

  return `${lines.join('\n')}\n`;
}

function formatDoctorHuman(report: DoctorReport): string {
  const lines: string[] = [
    `ProofLab Doctor — Overall Status: ${report.overallStatus.toUpperCase()}`,
    `Runtime: Node v${report.runtime.nodeVersion} (${report.runtime.platform}/${report.runtime.arch})`,
    `Project: ${report.projectRoot}`,
    '',
    'Core & Protocol Checks:',
  ];

  for (const check of report.checks) {
    lines.push(`  [${check.status.toUpperCase()}] ${check.label}: ${check.detail}`);
  }

  lines.push('', 'Coding Agent Harnesses:');
  for (const agent of report.agents) {
    const hostTag = agent.hostInstalled ? 'host:detected' : 'host:not-found';
    const cfgTag = agent.projectServerConfigured
      ? 'project-mcp:configured'
      : agent.projectConfigExists
        ? 'project-mcp:missing-prooflab'
        : 'project-mcp:not-configured';
    const skillTag = agent.projectSkillInstalled ? 'skill:installed' : 'skill:none';
    const rulesTag = agent.projectRulesConfigured ? 'rules:installed' : 'rules:none';
    lines.push(
      `  - ${agent.displayName} (${agent.harness}): ${hostTag} | ${cfgTag} | ${skillTag} | ${rulesTag}`,
    );
    for (const issue of agent.issues) {
      lines.push(`      Issue: ${issue}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function runCli(
  argv: string[],
  deps?: RunCliDeps,
): Promise<number> {
  const stdout = deps?.stdout ?? ((s: string) => { process.stdout.write(s); });
  const stderr = deps?.stderr ?? ((s: string) => { process.stderr.write(s); });
  const cwd = deps?.cwd ?? process.cwd();
  const wantsJsonEarly = argv.includes('--json');

  if (
    argv.length === 0 ||
    argv[0] === '--help' ||
    argv[0] === '-h' ||
    argv[0] === 'help'
  ) {
    stdout(formatHelp());
    return 0;
  }

  if (argv[0] === '--version' || argv[0] === '-v') {
    stdout(`${PROOFLAB_CLI_VERSION}\n`);
    return 0;
  }

  const [command, ...rest] = argv;
  const getEngine = (): ProofLabEngine =>
    deps?.engine ?? createDefaultCliEngine();

  try {
    switch (command) {
      case 'inspect': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            url: { type: 'string' },
            'static-dir': { type: 'string' },
            'allowed-origin': { type: 'string', multiple: true },
            'no-probe': { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });
        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const result = await getEngine().inspectProject({
          projectRoot,
          targetUrl: values.url,
          staticDir: values['static-dir'],
          allowedOrigins: values['allowed-origin'],
          probeServer: !values['no-probe'],
        });

        if (values.json) {
          stdout(`${JSON.stringify(result, null, 2)}\n`);
        } else {
          stdout(
            [
              `Project: ${result.projectName} (${result.framework})`,
              `Root: ${result.projectRoot}`,
              `Package manager: ${result.packageManager}`,
              `Routes: ${result.discoveredRoutes.join(', ')}`,
              `Server status: ${result.serverStatus}${result.checkedUrl ? ` (${result.checkedUrl})` : ''}`,
              `Notice: ${result.redactionNotice}`,
              '',
            ].join('\n'),
          );
        }
        return 0;
      }

      case 'spec': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            'spec-id': { type: 'string' },
            title: { type: 'string' },
            goal: { type: 'string', multiple: true },
            route: { type: 'string', multiple: true },
            url: { type: 'string' },
            'static-dir': { type: 'string' },
            lighthouse: { type: 'boolean', default: false },
            'no-persist': { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });

        if (!values.title || values.title.trim().length === 0) {
          throw new ProofLabError(
            'INVALID_INPUT',
            'Missing required option `--title <title>` for `prooflab spec`.',
          );
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const userGoals =
          values.goal && values.goal.length > 0
            ? values.goal
            : ['Verify primary user interaction and interface usability'];

        const result = await getEngine().createTestSpec({
          projectRoot,
          specId: values['spec-id'],
          title: values.title,
          targetUrl: values.url,
          staticDir: values['static-dir'],
          userGoals,
          routes: values.route,
          checks: values.lighthouse ? { includeLighthouse: true } : undefined,
          persist: !values['no-persist'],
        });

        if (values.json) {
          stdout(`${JSON.stringify(result, null, 2)}\n`);
        } else {
          stdout(
            [
              `Created spec: ${result.spec.specId} (${result.spec.title})`,
              `Saved path: ${result.specPath ?? '(not persisted)'}`,
              '',
              result.gherkinPreview,
            ].join('\n'),
          );
        }
        return 0;
      }

      case 'audit': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            spec: { type: 'string' },
            url: { type: 'string' },
            'static-dir': { type: 'string' },
            platform: { type: 'string' },
            lighthouse: { type: 'boolean' },
            'allow-mutations': { type: 'boolean', default: false },
            'allowed-origin': { type: 'string', multiple: true },
            'max-duration-ms': { type: 'string' },
            json: { type: 'boolean', default: false },
          },
        });

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        let maxRunDurationMs: number | undefined;
        if (values['max-duration-ms'] !== undefined) {
          const parsed = Number.parseInt(values['max-duration-ms'], 10);
          if (!Number.isInteger(parsed) || parsed < 1000) {
            throw new ProofLabError(
              'INVALID_INPUT',
              `Invalid --max-duration-ms "${values['max-duration-ms']}". Expected integer >= 1000.`,
            );
          }
          maxRunDurationMs = parsed;
        }

        const run = await getEngine().runUxAudit({
          projectRoot,
          specId: values.spec,
          targetUrl: values.url,
          staticDir: values['static-dir'],
          platform: values.platform,
          includeLighthouse: values.lighthouse,
          allowMutations: values['allow-mutations'],
          allowedOrigins: values['allowed-origin'],
          maxRunDurationMs,
        });

        if (values.json) {
          stdout(`${JSON.stringify(run, null, 2)}\n`);
        } else {
          const passedTasks = run.automatedTaskChecks.filter(
            (t) => t.status === 'passed',
          ).length;
          stdout(
            [
              `Run ID: ${run.runId}`,
              `Spec: ${run.specId} (${run.specTitle})`,
              `Target: ${run.target.origin} (${run.target.frameworkDetected})`,
              `1. Automated Task Checks: ${passedTasks}/${run.automatedTaskChecks.length} passed`,
              `2. Accessibility Rule Violations: ${run.accessibilityViolations.length}`,
              `3. Lab Performance Samples: ${run.performanceMeasurements.length}`,
              `4. Heuristic UX Observations: ${run.heuristicObservations.length}`,
              `5. Human Usability Evidence: ${run.humanUsabilityEvidence.status} (sessions: ${run.humanUsabilityEvidence.sessionCount})`,
              `Disclosure: isHumanUsabilityEvidence=${String(run.epistemic.isHumanUsabilityEvidence)}`,
              '',
            ].join('\n'),
          );
        }
        return 0;
      }

      case 'findings': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            run: { type: 'string' },
            bucket: { type: 'string' },
            'min-severity': { type: 'string' },
            limit: { type: 'string' },
            json: { type: 'boolean', default: false },
          },
        });

        if (!values.run) {
          throw new ProofLabError(
            'INVALID_INPUT',
            'Missing required option `--run <runId>` for `prooflab findings`.',
          );
        }

        const bucket = values.bucket
          ? EvidenceBucketSchema.parse(values.bucket)
          : undefined;
        const minSeverity = values['min-severity']
          ? SeveritySchema.parse(values['min-severity'])
          : undefined;
        let limit: number | undefined;
        if (values.limit !== undefined) {
          const parsed = Number.parseInt(values.limit, 10);
          if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
            throw new ProofLabError(
              'INVALID_INPUT',
              `Invalid --limit "${values.limit}". Expected integer 1-100.`,
            );
          }
          limit = parsed;
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const result = await getEngine().getFindings({
          projectRoot,
          runId: values.run,
          bucket,
          minSeverity,
          limit,
        });

        if (values.json) {
          stdout(`${JSON.stringify(result, null, 2)}\n`);
        } else {
          const lines = [
            `Findings for ${result.runId}: ${result.findings.length} of ${result.totalCount} shown`,
            `Evidence actor: ${result.epistemic.actor} (isHumanUsabilityEvidence=${String(result.epistemic.isHumanUsabilityEvidence)})`,
            '',
          ];
          for (const f of result.findings) {
            lines.push(
              `- [${f.severity.toUpperCase()}] (${f.bucket}) ${f.title}`,
              `  Summary: ${f.plainLanguageSummary}`,
              `  Fix: ${f.suggestedFix}`,
            );
          }
          stdout(`${lines.join('\n')}\n`);
        }
        return 0;
      }

      case 'compare': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            baseline: { type: 'string' },
            candidate: { type: 'string' },
            'noise-floor-ms': { type: 'string' },
            'force-different-spec': { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });

        if (!values.baseline || !values.candidate) {
          throw new ProofLabError(
            'INVALID_INPUT',
            'Missing required options `--baseline <runId>` and `--candidate <runId>` for `prooflab compare`.',
          );
        }

        let timingNoiseFloorMs: number | undefined;
        if (values['noise-floor-ms'] !== undefined) {
          const parsed = Number.parseFloat(values['noise-floor-ms']);
          if (!Number.isFinite(parsed) || parsed < 0) {
            throw new ProofLabError(
              'INVALID_INPUT',
              `Invalid --noise-floor-ms "${values['noise-floor-ms']}".`,
            );
          }
          timingNoiseFloorMs = parsed;
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const comparison = await getEngine().compareRuns(
          projectRoot,
          values.baseline,
          values.candidate,
          {
            timingNoiseFloorMs,
            forceDifferentSpec: values['force-different-spec'],
          },
        );

        if (values.json) {
          stdout(`${JSON.stringify(comparison, null, 2)}\n`);
        } else {
          stdout(
            [
              `Comparison: ${comparison.baselineRunId} -> ${comparison.candidateRunId}`,
              `Verdict: ${comparison.verdict} (specMatch=${String(comparison.specMatch)})`,
              `Resolved: ${comparison.resolvedFindings.length} | New: ${comparison.newFindings.length} | Persisting: ${comparison.persistingFindings.length}`,
              `Summary: ${comparison.summary}`,
              `Note: ${comparison.epistemicNote}`,
              '',
            ].join('\n'),
          );
        }
        return 0;
      }

      case 'export': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            run: { type: 'string' },
            compare: { type: 'string' },
            format: { type: 'string' },
            out: { type: 'string' },
            json: { type: 'boolean', default: false },
          },
        });

        if (!values.run) {
          throw new ProofLabError(
            'INVALID_INPUT',
            'Missing required option `--run <runId>` for `prooflab export`.',
          );
        }

        const format = (values.format ?? 'markdown') as ExportReportFormat;
        if (!VALID_FORMATS.has(format)) {
          throw new ProofLabError(
            'INVALID_INPUT',
            `Invalid --format "${values.format}". Expected one of: json, markdown, html.`,
          );
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const exported = await getEngine().exportReport({
          projectRoot,
          runId: values.run,
          compareWithRunId: values.compare,
          format,
          outputPath: values.out,
        });

        if (values.json) {
          stdout(`${JSON.stringify(exported, null, 2)}\n`);
        } else {
          stdout(
            [
              `Exported ${exported.format.toUpperCase()} report (schema ${exported.schemaVersion})`,
              `Path: ${exported.reportPath}`,
              `Redacted items: ${exported.redactionSummary.redactedCount}`,
              '',
            ].join('\n'),
          );
        }
        return 0;
      }

      case 'init-agent': {
        const { values, positionals } = parseArgs({
          args: rest,
          strict: true,
          allowPositionals: true,
          options: {
            project: { type: 'string' },
            scope: { type: 'string' },
            os: { type: 'string' },
            write: { type: 'boolean', default: false },
            'dry-run': { type: 'boolean', default: false },
            'confirm-user-scope': { type: 'boolean', default: false },
            'install-skill': { type: 'boolean', default: false },
            'install-rules': { type: 'boolean', default: false },
            'remote-url': { type: 'string' },
            'local-bin': { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });

        const rawHarness = (positionals[0] ?? 'all') as AgentHarnessSelection;
        if (!VALID_HARNESSES.has(rawHarness)) {
          throw new ProofLabError(
            'INVALID_INPUT',
            `Unknown harness "${rawHarness}". Expected one of: ${[...ALL_AGENT_HARNESSES, 'all'].join(', ')}.`,
          );
        }

        const scope = (values.scope ?? 'project') as ConfigScope;
        if (!VALID_SCOPES.has(scope)) {
          throw new ProofLabError(
            'INVALID_INPUT',
            `Invalid --scope "${values.scope}". Expected "project" or "user".`,
          );
        }

        let targetOs: TargetOs | undefined;
        if (values.os !== undefined) {
          const normalizedOs = values.os.toLowerCase() as TargetOs;
          if (!VALID_OS.has(normalizedOs)) {
            throw new ProofLabError(
              'INVALID_INPUT',
              `Invalid --os "${values.os}". Expected one of: macos, linux, windows.`,
            );
          }
          targetOs = normalizedOs;
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const shouldWrite = Boolean(values.write) && !values['dry-run'];

        const result = await runInitAgent({
          harness: rawHarness,
          projectRoot,
          scope,
          targetOs,
          write: shouldWrite,
          confirmUserScope: values['confirm-user-scope'],
          installSkill: values['install-skill'],
          installRules: values['install-rules'],
          remoteUrl: values['remote-url'],
          localBin: values['local-bin'],
          homeDir: deps?.homeDir,
        });

        if (values.json) {
          stdout(`${JSON.stringify(result, null, 2)}\n`);
        } else {
          stdout(formatInitAgentHuman(result));
        }
        return 0;
      }

      case 'doctor': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            agent: { type: 'string' },
            os: { type: 'string' },
            'skip-mcp-probe': { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });

        const agent = (values.agent ?? 'all') as AgentHarnessSelection;
        if (!VALID_HARNESSES.has(agent)) {
          throw new ProofLabError(
            'INVALID_INPUT',
            `Unknown agent "${agent}". Expected one of: ${[...ALL_AGENT_HARNESSES, 'all'].join(', ')}.`,
          );
        }

        let targetOs: TargetOs | undefined;
        if (values.os !== undefined) {
          const normalizedOs = values.os.toLowerCase() as TargetOs;
          if (!VALID_OS.has(normalizedOs)) {
            throw new ProofLabError(
              'INVALID_INPUT',
              `Invalid --os "${values.os}". Expected one of: macos, linux, windows.`,
            );
          }
          targetOs = normalizedOs;
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const report = await runDoctor({
          projectRoot,
          agent,
          homeDir: deps?.homeDir,
          skipMcpProbe: values['skip-mcp-probe'],
          targetOs,
        });

        if (values.json) {
          stdout(`${JSON.stringify(report, null, 2)}\n`);
        } else {
          stdout(formatDoctorHuman(report));
        }
        return report.overallStatus === 'error' ? 1 : 0;
      }

      case 'dashboard': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            port: { type: 'string' },
            host: { type: 'string' },
            'dist-dir': { type: 'string' },
            json: { type: 'boolean', default: false },
          },
        });

        const parsedPort =
          values.port !== undefined ? Number.parseInt(values.port, 10) : 4180;
        if (!Number.isInteger(parsedPort) || parsedPort < 0 || parsedPort > 65535) {
          throw new ProofLabError(
            'INVALID_INPUT',
            `Invalid --port "${values.port}". Expected integer 0-65535.`,
          );
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const started = await startDashboardServer({
          projectRoot,
          host: values.host ?? '127.0.0.1',
          port: parsedPort,
          distDir: values['dist-dir'],
        });

        if (values.json) {
          stdout(`${JSON.stringify({ url: started.url, host: started.host, port: started.port }, null, 2)}\n`);
        } else {
          stdout(`ProofLab Dashboard listening at ${started.url}/audits\n`);
          stdout(`Press Ctrl+C to stop.\n`);
        }

        await new Promise<void>((resolve) => {
          const shutdown = () => {
            void started.close().finally(resolve);
          };
          process.once('SIGINT', shutdown);
          process.once('SIGTERM', shutdown);
        });
        return 0;
      }

      case 'flow': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            project: { type: 'string' },
            url: { type: 'string' },
            'static-dir': { type: 'string' },
            route: { type: 'string' },
            goal: { type: 'string' },
            'no-mobile': { type: 'boolean', default: false },
            lighthouse: { type: 'boolean', default: false },
            'allow-mutations': { type: 'boolean', default: false },
            'allowed-origin': { type: 'string', multiple: true },
            json: { type: 'boolean', default: false },
          },
        });

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const engine = deps?.engine ?? createDefaultCliEngine();
        try {
          const out = await engine.auditFlow({
            projectRoot,
            targetUrl: values.url,
            staticDir: values['static-dir'],
            route: values.route,
            userGoal: values.goal,
            includeMobile: !values['no-mobile'],
            includeLighthouse: values.lighthouse,
            allowMutations: values['allow-mutations'],
            allowedOrigins: values['allowed-origin'],
          });
          if (values.json) {
            stdout(`${JSON.stringify(out, null, 2)}\n`);
          } else {
            stdout(
              [
                `ProofLab 3.0 Fused Flow Audit — Run ${out.runId}`,
                `Target: ${out.targetOrigin} (${out.frameworkDetected})`,
                `Findings: ${out.summary.totalFindings} total (${out.summary.caughtBeyondStaticScannersCount} caught beyond Lighthouse/Axe)`,
                `A11y Tree Snapshots: ${out.a11yTreeSnapshots.length} (unlabeled controls: ${out.summary.a11yUnlabeledTotal})`,
                `Disclosure: isHumanUsabilityEvidence=${String(out.epistemic.isHumanUsabilityEvidence)}`,
                '',
              ].join('\n'),
            );
          }
          return 0;
        } finally {
          if (!deps?.engine) {
            await engine.adapters.disposeAll();
          }
        }
      }

      case 'ab': {
        const { values } = parseArgs({
          args: rest,
          strict: true,
          options: {
            'url-a': { type: 'string' },
            'url-b': { type: 'string' },
            'label-a': { type: 'string' },
            'label-b': { type: 'string' },
            goal: { type: 'string' },
            project: { type: 'string' },
            lighthouse: { type: 'boolean', default: false },
            json: { type: 'boolean', default: false },
          },
        });

        const urlA = values['url-a']?.trim();
        const urlB = values['url-b']?.trim();
        if (!urlA || !urlB) {
          throw new ProofLabError(
            'INVALID_INPUT',
            'Both --url-a and --url-b are required for A/B URL comparison.',
            { hint: 'Example: prooflab ab --url-a http://127.0.0.1:3000 --url-b http://127.0.0.1:3001' },
          );
        }

        const projectRoot = path.resolve(cwd, values.project ?? '.');
        const engine = deps?.engine ?? createDefaultCliEngine();
        try {
          const result = await engine.compareAbUrls({
            projectRoot,
            urlA,
            urlB,
            labelA: values['label-a'],
            labelB: values['label-b'],
            userGoal: values.goal,
            includeLighthouse: values.lighthouse,
          });
          if (values.json) {
            stdout(`${JSON.stringify(result, null, 2)}\n`);
          } else {
            stdout(`ProofLab A/B URL Comparison (${result.comparison.verdict})\n`);
            stdout(`Version A (${result.labelA}): ${result.urlA} -> ${result.findingsA.length} issues\n`);
            stdout(`Version B (${result.labelB}): ${result.urlB} -> ${result.findingsB.length} issues\n`);
            stdout(`Summary: ${result.comparison.summary}\n`);
            stdout(`Note: Automated browser audit only (isHumanUsabilityEvidence=false).\n`);
          }
          return 0;
        } finally {
          if (!deps?.engine) {
            await engine.adapters.disposeAll();
          }
        }
      }

      default:
        throw new ProofLabError(
          'INVALID_INPUT',
          `Unknown command "${command}". Run \`prooflab --help\` for available commands.`,
        );
    }
  } catch (err: unknown) {
    return emitError(err, wantsJsonEarly, stderr);
  }
}
