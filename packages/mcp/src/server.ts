import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  AuditChecksConfigSchema,
  EvidenceBucketSchema,
  ProofLabEngine,
  ProofLabError,
  SeveritySchema,
  TaskScenarioSchema,
  ViewportPresetSchema,
  type TaskScenario,
} from '@prooflab/core';
import { createDefaultEngine } from './engineFactory.js';
import {
  PROOFLAB_AGENTS_GUIDE,
  PROOFLAB_EPISTEMIC_GUIDE,
  PROOFLAB_WORKFLOW_GUIDE,
} from './guides.js';

export const PROOFLAB_MCP_SERVER_INFO = {
  name: 'prooflab',
  version: '3.0.0',
} as const;

export const PROOFLAB_TOOL_NAMES = [
  'inspect_project',
  'create_test_spec',
  'run_ux_audit',
  'audit_flow',
  'get_findings',
  'compare_runs',
  'compare_ab_urls',
  'export_report',
] as const;

export type ProofLabToolName = (typeof PROOFLAB_TOOL_NAMES)[number];

export const PROOFLAB_PROMPT_NAMES = [
  'prooflab_audit_app',
  'prooflab_audit_flow',
  'prooflab_verify_fix',
  'prooflab_ab_test_urls',
] as const;

export type ProofLabPromptName = (typeof PROOFLAB_PROMPT_NAMES)[number];

export const PROOFLAB_RESOURCE_URIS = [
  'prooflab://guide/workflow',
  'prooflab://guide/epistemics',
  'prooflab://guide/agents',
] as const;

export type ProofLabResourceUri = (typeof PROOFLAB_RESOURCE_URIS)[number];

/**
 * Flat, cross-LLM-compatible MCP step schema (zero `anyOf` / `oneOf` / `const`).
 * Avoids Gemini/Vertex FunctionDeclaration `const`/`anyOf` rejections and reduces
 * tools/list token overhead by ~85% across Codex, Claude Code, Antigravity,
 * OpenCode, Cursor, Windsurf, VS Code Copilot, Gemini CLI, and Cline/Roo.
 * Runtime handlers strictly validate every step through `@prooflab/core` TaskScenarioSchema.
 */
const McpTaskStepSchema = z.object({
  action: z
    .enum([
      'goto',
      'click',
      'fill',
      'select',
      'press',
      'expectVisible',
      'expectText',
      'expectUrl',
    ])
    .describe('Step action.'),
  url: z.string().min(1).optional().describe('Target route/URL (goto).'),
  selector: z.string().min(1).optional().describe('Element CSS/Playwright selector.'),
  value: z.string().optional().describe('Value for fill/select.'),
  key: z.string().min(1).optional().describe('Key name (press).'),
  contains: z.string().min(1).optional().describe('Expected substring (expectText/expectUrl).'),
  timeoutMs: z.number().int().min(100).max(30_000).optional().describe('Timeout ms.'),
  inputMethod: z.enum(['pointer', 'keyboard']).optional().describe('Input method.'),
  mutating: z.boolean().optional().describe('Mutates non-loopback state.'),
  description: z.string().optional().describe('Step description.'),
});

const McpTaskScenarioSchema = z.object({
  id: z.string().min(1).describe('Scenario ID.'),
  name: z.string().min(1).describe('Scenario name.'),
  userGoal: z.string().min(1).describe('User goal.'),
  given: z.string().min(1).describe('Given precondition.'),
  when: z.string().min(1).describe('When user action.'),
  then: z.string().min(1).describe('Then expected result.'),
  route: z.string().min(1).default('/').describe('Start route (default "/").'),
  viewport: z.string().optional().describe('Viewport preset name.'),
  steps: z.array(McpTaskStepSchema).min(1).max(25).describe('1-25 interaction steps.'),
});

const McpInlineSpecSchema = z.object({
  specId: z.string().optional().describe('Deterministic spec ID.'),
  title: z.string().min(1).describe('Spec title.'),
  userGoals: z.array(z.string().min(1)).min(1).describe('User goals.'),
  routes: z.array(z.string().min(1)).optional().describe('Routes (default ["/"]).'),
  viewports: z.array(ViewportPresetSchema).optional().describe('Viewport presets.'),
  scenarios: z.array(McpTaskScenarioSchema).optional().describe('BDD scenarios.'),
  checks: AuditChecksConfigSchema.partial().optional().describe('Check toggles.'),
  targetUrl: z.string().optional().describe('Default target URL.'),
  staticDir: z.string().optional().describe('Static dir inside projectRoot.'),
});

const McpFlowStepSchema = z.object({
  action: z
    .enum(['click', 'fill', 'press', 'openModal', 'expectVisible'])
    .describe('Interaction action.'),
  selector: z.string().min(1).optional().describe('Element selector.'),
  value: z.string().optional().describe('Text value (fill).'),
  key: z.string().min(1).optional().describe('Key name (press).'),
  mutating: z.boolean().optional().describe('Mutates non-loopback state.'),
  description: z.string().optional().describe('Step note.'),
});

function parseScenariosStrictly(
  rawScenarios: readonly unknown[] | undefined,
): TaskScenario[] | undefined {
  if (!rawScenarios) return undefined;
  return rawScenarios.map((scenario) => TaskScenarioSchema.parse(scenario));
}

function expandUserPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('file://')) {
    try {
      return fileURLToPath(trimmed);
    } catch {
      // fall through to standard error handling
    }
  }
  if (trimmed === '~') {
    return os.homedir();
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

async function resolveFirstClientRoot(server: McpServer): Promise<string | null> {
  try {
    const caps = server.server.getClientCapabilities();
    if (!caps?.roots) return null;
    const response = await server.server.listRoots();
    const firstFileRoot = response.roots.find((root) =>
      root.uri.startsWith('file://'),
    );
    if (!firstFileRoot) return null;
    return fileURLToPath(firstFileRoot.uri);
  } catch {
    return null;
  }
}

async function resolveProjectRootArg(
  rawProjectRoot: string | undefined,
  server: McpServer,
): Promise<string> {
  if (rawProjectRoot && rawProjectRoot.trim().length > 0) {
    const expanded = expandUserPath(rawProjectRoot);
    if (path.isAbsolute(expanded)) {
      return path.resolve(expanded);
    }
    const clientRoot = await resolveFirstClientRoot(server);
    return path.resolve(clientRoot ?? process.cwd(), expanded);
  }

  const clientRoot = await resolveFirstClientRoot(server);
  if (clientRoot) {
    return path.resolve(clientRoot);
  }
  return path.resolve(process.cwd());
}

function toSuccessResult(payload: unknown): CallToolResult {
  const structured =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : { result: payload };

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(structured, null, 2),
      },
    ],
    structuredContent: structured,
  };
}

function toErrorResult(err: unknown): CallToolResult {
  if (err instanceof ProofLabError) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({ error: err.toStructured() }, null, 2),
        },
      ],
    };
  }

  if (err instanceof z.ZodError) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              error: {
                code: 'INVALID_INPUT',
                message: 'Invalid tool input arguments.',
                details: { issues: err.issues },
              },
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            error: {
              code: 'ADAPTER_ERROR',
              message: err instanceof Error ? err.message : String(err),
            },
          },
          null,
          2,
        ),
      },
    ],
  };
}

export function createProofLabMcpServer(engine?: ProofLabEngine): McpServer {
  const activeEngine = engine ?? createDefaultEngine();

  const server = new McpServer(PROOFLAB_MCP_SERVER_INFO, {
    capabilities: {
      tools: {},
      prompts: {},
      resources: {},
    },
  });

  // 1. inspect_project
  server.registerTool(
    'inspect_project',
    {
      title: 'Inspect Project for UX Audit',
      description:
        'Read-only inspection of a web project workspace to detect framework, dev commands, routes, static HTML entry points, and optional local dev server reachability. Use first when auditing UI/UX, accessibility, mobile responsiveness, or post-edit web changes. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z.string().min(1).optional().describe('Workspace root path or file:// URI.'),
        targetUrl: z.string().optional().describe('Running target URL (loopback by default).'),
        staticDir: z.string().optional().describe('Static directory inside projectRoot.'),
        allowedOrigins: z.array(z.string()).optional().describe('Authorized non-loopback origins.'),
        probeServer: z.boolean().optional().describe('Probe targetUrl reachability (default true).'),
      },
      annotations: {
        title: 'Inspect Project',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.inspectProject({
          projectRoot,
          targetUrl: args.targetUrl,
          staticDir: args.staticDir,
          allowedOrigins: args.allowedOrigins,
          probeServer: args.probeServer,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 2. create_test_spec
  server.registerTool(
    'create_test_spec',
    {
      title: 'Create UX Audit Test Spec',
      description:
        'Create and persist a structured BDD/SBE UX audit specification under .prooflab/specs/ defining user goals, routes, viewport presets, and optional multi-step task scenarios. Re-running the same specId enables apples-to-apples before/after verification. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Path (or file:// URI) to the target project workspace root. Defaults to the MCP client workspace root or current working directory.',
          ),
        specId: z
          .string()
          .optional()
          .describe('Optional deterministic spec ID (alphanumeric, ".", "_", "-").'),
        title: z
          .string()
          .min(1)
          .describe('Human-readable title for the UX audit specification.'),
        targetUrl: z.string().optional().describe('Optional default target URL.'),
        staticDir: z
          .string()
          .optional()
          .describe('Optional static directory inside projectRoot.'),
        userGoals: z
          .array(z.string().min(1))
          .min(1)
          .describe('Concrete task-oriented user goals to evaluate.'),
        routes: z
          .array(z.string().min(1))
          .optional()
          .describe('Routes to audit (defaults to ["/"]).'),
        viewports: z
          .array(ViewportPresetSchema)
          .optional()
          .describe('Viewport presets to audit (defaults to 1440, 768, 375, 320).'),
        scenarios: z
          .array(McpTaskScenarioSchema)
          .optional()
          .describe('Optional BDD/SBE interactive user task scenarios.'),
        checks: AuditChecksConfigSchema.partial()
          .optional()
          .describe(
            'Optional toggles for accessibility, responsive, keyboard, reducedMotion, performance, includeLighthouse, screenshots.',
          ),
        persist: z
          .boolean()
          .optional()
          .describe('Whether to save the spec under .prooflab/specs/ (default true).'),
      },
      annotations: {
        title: 'Create Test Spec',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const scenarios = parseScenariosStrictly(args.scenarios);
        const result = await activeEngine.createTestSpec({
          projectRoot,
          specId: args.specId,
          title: args.title,
          targetUrl: args.targetUrl,
          staticDir: args.staticDir,
          userGoals: args.userGoals,
          routes: args.routes,
          viewports: args.viewports,
          scenarios,
          checks: args.checks,
          persist: args.persist,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 3. run_ux_audit
  server.registerTool(
    'run_ux_audit',
    {
      title: 'Run Automated UX Audit',
      description:
        'Execute an automated real-browser UX, accessibility (axe-core), responsive layout, keyboard, reduced-motion, and lab performance audit against a local dev server or static directory. Reports 5 separated evidence buckets with isHumanUsabilityEvidence=false and never invents a synthetic UX score. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Path (or file:// URI) to the target project workspace root. Defaults to the MCP client workspace root or current working directory.',
          ),
        specId: z
          .string()
          .optional()
          .describe('Existing specId from create_test_spec for repeatable before/after runs.'),
        inlineSpec: McpInlineSpecSchema.optional().describe(
          'Optional inline spec to create and execute in one call.',
        ),
        targetUrl: z
          .string()
          .optional()
          .describe('Running target URL (loopback by default unless allowlisted).'),
        staticDir: z
          .string()
          .optional()
          .describe('Static directory inside projectRoot to serve ephemerally on 127.0.0.1.'),
        platform: z
          .string()
          .optional()
          .describe('Target platform adapter (default: "web").'),
        includeLighthouse: z
          .boolean()
          .optional()
          .describe('Optional opt-in Lighthouse lab audit (default false).'),
        allowMutations: z
          .boolean()
          .optional()
          .describe(
            'Explicit opt-in for mutating actions on allowlisted non-loopback origins (default false).',
          ),
        allowedOrigins: z
          .array(z.string())
          .optional()
          .describe('Explicitly authorized non-loopback target origins.'),
        maxRunDurationMs: z
          .number()
          .int()
          .min(1000)
          .max(300_000)
          .optional()
          .describe('Optional run timeout cap in milliseconds.'),
      },
      annotations: {
        title: 'Run UX Audit',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const inlineSpec = args.inlineSpec
          ? {
              ...args.inlineSpec,
              scenarios: parseScenariosStrictly(args.inlineSpec.scenarios),
            }
          : undefined;
        const result = await activeEngine.runUxAudit({
          projectRoot,
          specId: args.specId,
          inlineSpec,
          targetUrl: args.targetUrl,
          staticDir: args.staticDir,
          platform: args.platform,
          includeLighthouse: args.includeLighthouse,
          allowMutations: args.allowMutations,
          allowedOrigins: args.allowedOrigins,
          maxRunDurationMs: args.maxRunDurationMs,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 4. audit_flow (single-call fused audit for minimal agent roundtrips)
  server.registerTool(
    'audit_flow',
    {
      title: 'Run Fused Single-Call UX & Trap Flow Audit',
      description:
        'Single-call fused audit combining navigation, optional steps (click, fill, press, openModal, expectVisible), Axe WCAG 2.2 AA, interactive behavioral traps, desktop/mobile layout, A11y tree snapshot, screenshot bounds, and read-only file:line fixes. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe('Workspace root path or file:// URI (defaults to MCP root or cwd).'),
        targetUrl: z
          .string()
          .optional()
          .describe('Running target URL (loopback by default).'),
        staticDir: z
          .string()
          .optional()
          .describe('Static directory inside projectRoot.'),
        route: z
          .string()
          .min(1)
          .optional()
          .describe('Route path (default "/").'),
        userGoal: z
          .string()
          .min(1)
          .optional()
          .describe('Visitor goal to evaluate.'),
        steps: z
          .array(McpFlowStepSchema)
          .max(15)
          .optional()
          .describe('Optional steps: click, fill, press, openModal, expectVisible.'),
        includeMobile: z
          .boolean()
          .optional()
          .describe('Also check mobile-375 (default true).'),
        includeLighthouse: z
          .boolean()
          .optional()
          .describe('Optional Lighthouse check (default false).'),
        allowMutations: z
          .boolean()
          .optional()
          .describe('Allow mutating steps on allowlisted non-loopback origins.'),
        allowedOrigins: z
          .array(z.string())
          .optional()
          .describe('Authorized non-loopback origins.'),
        maxRunDurationMs: z
          .number()
          .int()
          .min(1000)
          .max(300_000)
          .optional()
          .describe('Run timeout cap in ms.'),
      },
      annotations: {
        title: 'Audit Flow (Single Call)',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.auditFlow({
          projectRoot,
          targetUrl: args.targetUrl,
          staticDir: args.staticDir,
          route: args.route,
          userGoal: args.userGoal,
          steps: args.steps,
          includeMobile: args.includeMobile,
          includeLighthouse: args.includeLighthouse,
          allowMutations: args.allowMutations,
          allowedOrigins: args.allowedOrigins,
          maxRunDurationMs: args.maxRunDurationMs,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 5. get_findings
  server.registerTool(
    'get_findings',
    {
      title: 'Get Prioritized Audit Findings',
      description:
        'Retrieve prioritized plain-language findings from a stored ProofLab audit run, optionally filtered by evidence bucket and minimum severity. Use this to explain concrete UI/UX issues and propose minimal fixes for user approval. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Path (or file:// URI) to the target project workspace root. Defaults to the MCP client workspace root or current working directory.',
          ),
        runId: z.string().min(1).describe('Audit runId returned by run_ux_audit.'),
        bucket: EvidenceBucketSchema.optional().describe(
          'Optional evidence bucket filter.',
        ),
        minSeverity: SeveritySchema.optional().describe(
          'Optional minimum severity filter (critical, serious, moderate, minor, info).',
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Maximum number of findings to return (default 25, max 100).'),
      },
      annotations: {
        title: 'Get Findings',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.getFindings({
          projectRoot,
          runId: args.runId,
          bucket: args.bucket,
          minSeverity: args.minSeverity,
          limit: args.limit,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 5. compare_runs
  server.registerTool(
    'compare_runs',
    {
      title: 'Compare Before/After Audit Runs',
      description:
        'Compare a baseline audit run against a candidate post-fix audit run on the same spec, reporting resolved, new, and persisting findings, task deltas, screenshot pairs, and noise-floor-filtered lab performance deltas. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Path (or file:// URI) to the target project workspace root. Defaults to the MCP client workspace root or current working directory.',
          ),
        baselineRunId: z
          .string()
          .min(1)
          .describe('Baseline (before-fix) audit runId.'),
        candidateRunId: z
          .string()
          .min(1)
          .describe('Candidate (after-fix) audit runId.'),
        timingNoiseFloorMs: z
          .number()
          .nonnegative()
          .optional()
          .describe('Lab timing noise floor in milliseconds (default 300ms).'),
        forceDifferentSpec: z
          .boolean()
          .optional()
          .describe('Set true to compute a diff even when specId differs (default false).'),
      },
      annotations: {
        title: 'Compare Runs',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.compareRuns(
          projectRoot,
          args.baselineRunId,
          args.candidateRunId,
          {
            timingNoiseFloorMs: args.timingNoiseFloorMs,
            forceDifferentSpec: args.forceDifferentSpec,
          },
        );
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 7. compare_ab_urls
  server.registerTool(
    'compare_ab_urls',
    {
      title: 'Compare Two Website URLs (A/B Audit)',
      description:
        'Audit two website URLs (A vs. B) side-by-side in desktop and mobile Chromium for WCAG 2.2 AA, interactive behavioral traps, Accessibility Tree diff, screenshot pins, file:line fixes, and speed deltas. ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        urlA: z.string().min(1).describe('URL for Version A.'),
        urlB: z.string().min(1).describe('URL for Version B.'),
        labelA: z.string().min(1).optional().describe('Label for Version A.'),
        labelB: z.string().min(1).optional().describe('Label for Version B.'),
        userGoal: z.string().min(1).optional().describe('Visitor goal for both versions.'),
        projectRoot: z.string().min(1).optional().describe('Workspace root path (defaults to MCP root or cwd).'),
        includeLighthouse: z.boolean().optional().describe('Optional local Lighthouse check.'),
      },
      annotations: {
        title: 'Compare Two Website URLs (A/B Audit)',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.compareAbUrls({
          projectRoot,
          urlA: args.urlA,
          urlB: args.urlB,
          labelA: args.labelA,
          labelB: args.labelB,
          userGoal: args.userGoal,
          includeLighthouse: args.includeLighthouse,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // 7. export_report
  server.registerTool(
    'export_report',
    {
      title: 'Export UX Audit Report',
      description:
        'Export a redacted, dashboard-compatible ProofLab 2.0 audit report in JSON, Markdown, or HTML format with optional before/after comparison under .prooflab/reports/ (or a workspace-contained outputPath). ProofLab NEVER edits target project source code directly.',
      inputSchema: {
        projectRoot: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Path (or file:// URI) to the target project workspace root. Defaults to the MCP client workspace root or current working directory.',
          ),
        runId: z.string().min(1).describe('Audit runId to export.'),
        compareWithRunId: z
          .string()
          .optional()
          .describe('Optional baseline runId to include a before/after comparison section.'),
        format: z
          .enum(['json', 'markdown', 'html'])
          .optional()
          .describe('Report output format (default "markdown").'),
        outputPath: z
          .string()
          .optional()
          .describe('Optional workspace-contained output path inside projectRoot.'),
      },
      annotations: {
        title: 'Export Report',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const projectRoot = await resolveProjectRootArg(args.projectRoot, server);
        const result = await activeEngine.exportReport({
          projectRoot,
          runId: args.runId,
          compareWithRunId: args.compareWithRunId,
          format: args.format,
          outputPath: args.outputPath,
        });
        return toSuccessResult(result);
      } catch (err: unknown) {
        return toErrorResult(err);
      }
    },
  );

  // Standard MCP Prompts (for agents without native SKILL.md loaders)
  server.registerPrompt(
    'prooflab_audit_app',
    {
      title: 'Run ProofLab UX Audit',
      description:
        'Guided ProofLab workflow to inspect a web application, build a repeatable BDD UX spec, execute a real-browser audit, and propose minimal approval-gated fixes.',
      argsSchema: {
        projectRoot: z
          .string()
          .optional()
          .describe('Optional absolute path to the project root.'),
        targetUrl: z
          .string()
          .optional()
          .describe('Optional local running dev-server URL (e.g., http://127.0.0.1:5173).'),
        userGoal: z
          .string()
          .optional()
          .describe('Optional primary user goal to prioritize during the audit.'),
      },
    },
    async (args) => {
      const targetHint = args.targetUrl
        ? `Target URL: ${args.targetUrl}`
        : 'Target URL: detect via inspect_project or use staticDir if static HTML.';
      const rootHint = args.projectRoot
        ? `Project root: ${args.projectRoot}`
        : 'Project root: use the current workspace root.';
      const goalHint = args.userGoal
        ? `Primary user goal: ${args.userGoal}`
        : 'Primary user goal: derive concrete task-oriented goals from inspect_project.';

      return {
        description:
          'Run a repeatable, approval-gated ProofLab UX audit with separated evidence buckets.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                'Run ProofLab on this web application following strict evidence discipline:',
                `- ${rootHint}`,
                `- ${targetHint}`,
                `- ${goalHint}`,
                '',
                'Steps:',
                '1. Call `inspect_project` (read-only) to identify framework, routes, and server status.',
                '2. Call `create_test_spec` with a deterministic `specId` and concrete task goals.',
                '3. Call `run_ux_audit` using that `specId`.',
                '4. Call `get_findings` and summarize results across the 5 separated evidence buckets (keeping `isHumanUsabilityEvidence=false` and never inventing a composite UX score).',
                '5. Propose minimal targeted fixes and STOP to ask for explicit user approval before modifying any project source file.',
              ].join('\n'),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'prooflab_audit_flow',
    {
      title: 'Single-Call Flow Audit with ProofLab 3.0',
      description:
        'Run audit_flow once to capture interactive behavioral traps (modal keyboard traps, hover-only controls, contradictory copy), A11y tree snapshot, normalized screenshot bounds, WCAG 2.2 criteria, and file:line code fixes.',
      argsSchema: {
        projectRoot: z
          .string()
          .optional()
          .describe('Optional absolute path to the project root.'),
        targetUrl: z
          .string()
          .optional()
          .describe('Optional local dev-server URL (e.g., http://127.0.0.1:5173).'),
        route: z
          .string()
          .optional()
          .describe('Route path to audit (default "/").'),
        userGoal: z
          .string()
          .optional()
          .describe('Primary visitor goal to evaluate.'),
      },
    },
    async (args) => ({
      description: 'Execute a single-call fused UX & behavioral trap audit via audit_flow.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Run ProofLab 3.0 single-call `audit_flow` on this web app:',
              ...(args.projectRoot ? [`- projectRoot: ${args.projectRoot}`] : []),
              ...(args.targetUrl ? [`- targetUrl: ${args.targetUrl}`] : []),
              `- route: ${args.route ?? '/'}`,
              ...(args.userGoal ? [`- userGoal: ${args.userGoal}`] : []),
              '',
              'Call `audit_flow` once, report findings marked `caughtBeyondStaticScanners` alongside WCAG 2.2 criteria and exact `file:line` fixes, inspect `a11yTreeSnapshots`, and STOP for explicit user approval before modifying any project source code.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'prooflab_verify_fix',
    {
      title: 'Verify UX Fix with ProofLab',
      description:
        'Re-run the original ProofLab specId after an approved code change, compare against the baseline run, and export a before/after report.',
      argsSchema: {
        specId: z.string().min(1).describe('Original specId used in the baseline audit.'),
        baselineRunId: z.string().min(1).describe('Baseline runId from before the fix.'),
        projectRoot: z
          .string()
          .optional()
          .describe('Optional absolute path to the project root.'),
        targetUrl: z
          .string()
          .optional()
          .describe('Optional local dev-server URL.'),
      },
    },
    async (args) => ({
      description: 'Re-run original specId and compare baseline vs candidate evidence honestly.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Verify the approved UX fix using ProofLab:`,
              `- specId: ${args.specId}`,
              `- baselineRunId: ${args.baselineRunId}`,
              ...(args.projectRoot ? [`- projectRoot: ${args.projectRoot}`] : []),
              ...(args.targetUrl ? [`- targetUrl: ${args.targetUrl}`] : []),
              '',
              'Steps:',
              '1. Call `run_ux_audit` with the exact same `specId`.',
              '2. Call `compare_runs(baselineRunId, candidateRunId)` and report the exact verdict (`IMPROVED`, `REGRESSED`, `MIXED`, `UNCHANGED`, or `INCOMPARABLE`) plus resolved/new/persisting findings and noise-floor-filtered lab timing deltas.',
              '3. Call `export_report` with `compareWithRunId: baselineRunId` to save the comparison report.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'prooflab_ab_test_urls',
    {
      title: 'A/B Test Two Website URLs with ProofLab',
      description:
        'Compare Version A and Version B of a website side-by-side for usability, accessibility, mobile layout, and speed using compare_ab_urls.',
      argsSchema: {
        urlA: z.string().min(1).describe('URL for Version A (baseline design).'),
        urlB: z.string().min(1).describe('URL for Version B (challenger design).'),
        userGoal: z
          .string()
          .optional()
          .describe('Optional goal visitors should accomplish on both versions.'),
      },
    },
    async (args) => ({
      description: 'Compare Version A vs. Version B side-by-side with ProofLab MCP.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Run a side-by-side A/B usability, accessibility, and mobile audit using ProofLab MCP:',
              `- Version A: ${args.urlA}`,
              `- Version B: ${args.urlB}`,
              ...(args.userGoal ? [`- Visitor Goal: ${args.userGoal}`] : []),
              '',
              'Steps:',
              '1. Call `compare_ab_urls` with `urlA`, `urlB`, and `userGoal`.',
              '2. Present a plain-English summary comparing Version A vs. Version B across accessibility issues, mobile layout issues, UX heuristics, and load speed — without inventing fake composite scores and clearly noting `isHumanUsabilityEvidence: false`.',
              '3. Highlight specific, actionable fixes for whichever version has issues, and STOP for user approval before editing any project source files.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  // Standard MCP Resources (portable docs over pure MCP)
  server.registerResource(
    'prooflab-workflow-guide',
    'prooflab://guide/workflow',
    {
      title: 'ProofLab Agent Workflow & Approval Gate',
      description: 'Step-by-step ProofLab UX audit workflow and mandatory approval gate.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: PROOFLAB_WORKFLOW_GUIDE,
        },
      ],
    }),
  );

  server.registerResource(
    'prooflab-epistemic-guide',
    'prooflab://guide/epistemics',
    {
      title: 'ProofLab 5 Evidence Buckets & Epistemic Rules',
      description:
        'Definitions of ProofLab evidence buckets, noise floor rules, and zero-synthetic-score discipline.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: PROOFLAB_EPISTEMIC_GUIDE,
        },
      ],
    }),
  );

  server.registerResource(
    'prooflab-agents-guide',
    'prooflab://guide/agents',
    {
      title: 'ProofLab Supported Coding Agents Reference',
      description:
        'Config paths, root keys, and skill locations for all 9 supported coding agents plus CLI fallback.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: PROOFLAB_AGENTS_GUIDE,
        },
      ],
    }),
  );

  return server;
}
