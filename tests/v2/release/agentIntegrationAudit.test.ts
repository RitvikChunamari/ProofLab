import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  ProofLabEngine,
  type AuditRunResult,
  type GetFindingsOutput,
  type ProjectInspection,
  type RunComparison,
  type ExportReportOutput,
} from '@prooflab/core';
import {
  createWebPlaywrightAdapter,
  startEphemeralStaticServer,
} from '@prooflab/adapter-web';
import {
  PROOFLAB_TOOL_NAMES,
  startStreamableHttpServer,
} from '@prooflab/mcp';
import {
  OPENCODE_SCHEMA_URL,
  runInitAgent,
  type InitAgentResult,
} from '@prooflab/cli';

const execFileAsync = promisify(execFile);

const REPO_ROOT = process.cwd();
const FIXTURES_DIR = path.join(REPO_ROOT, 'tests', 'fixtures', 'apps');
const MCP_BIN = path.join(REPO_ROOT, 'packages', 'mcp', 'dist', 'bin.js');
const CLI_BIN = path.join(REPO_ROOT, 'packages', 'cli', 'dist', 'bin.js');

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function copyFixture(fixtureName: string): Promise<string> {
  const target = await makeTempDir(`prooflab-rel-${fixtureName}-`);
  await fs.cp(path.join(FIXTURES_DIR, fixtureName), target, {
    recursive: true,
  });
  return target;
}

async function hashNonProoflabFiles(rootDir: string): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  async function walk(current: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.prooflab') continue;
      const full = path.join(current, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const bytes = await fs.readFile(full);
        hashes[rel] = crypto.createHash('sha256').update(bytes).digest('hex');
      }
    }
  }
  await walk(rootDir);
  return hashes;
}

function parseToolResult<T>(raw: unknown): {
  isError: boolean;
  payload: T;
  text: string;
} {
  const res = raw as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  const text =
    res.content?.find((c) => c.type === 'text' && typeof c.text === 'string')?.text ??
    '';
  const payload = text ? (JSON.parse(text) as T) : (undefined as T);
  return {
    isError: Boolean(res.isError),
    payload,
    text,
  };
}

function normalizeFindingSignature(findings: GetFindingsOutput['findings']): string[] {
  return findings
    .map(
      (f) =>
        `${f.bucket}|${f.severity}|${f.ruleId ?? f.title}|${f.route}|${f.viewport}`,
    )
    .sort();
}

async function runCliSubprocess(
  args: string[],
  cwd: string = REPO_ROOT,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_BIN, ...args], {
      cwd,
      timeout: 90_000,
    });
    return { exitCode: 0, stdout, stderr };
  } catch (err: unknown) {
    const execErr = err as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
    };
    return {
      exitCode: typeof execErr.code === 'number' ? execErr.code : 1,
      stdout: execErr.stdout ?? '',
      stderr: execErr.stderr ?? '',
    };
  }
}

async function connectStdioClient(
  command: string,
  args: string[],
): Promise<{ client: Client; close: () => Promise<void> }> {
  const transport = new StdioClientTransport({
    command,
    args,
    stderr: 'pipe',
  });
  const client = new Client({
    name: 'prooflab-release-stdio-client',
    version: '2.0.0',
  });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close();
      await transport.close();
    },
  };
}

async function connectHttpClient(
  url: string,
): Promise<{ client: Client; close: () => Promise<void> }> {
  const transport = new StreamableHTTPClientTransport(new URL(url));
  const client = new Client({
    name: 'prooflab-release-http-client',
    version: '2.0.0',
  });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close();
      await transport.close();
    },
  };
}

describe('ProofLab 2.0 Release-Readiness Audit — Universal Agent Integrations', () => {
  it('Scenario 1: Generated harness configs boot real Stdio & Streamable HTTP MCP servers with identical 6-tool schemas', async () => {
    // Verify built binaries have executable permissions on POSIX
    if (process.platform !== 'win32') {
      const [mcpStat, cliStat] = await Promise.all([
        fs.stat(MCP_BIN),
        fs.stat(CLI_BIN),
      ]);
      expect((mcpStat.mode & 0o111) !== 0).toBe(true);
      expect((cliStat.mode & 0o111) !== 0).toBe(true);
    }

    const projectDir = await makeTempDir('prooflab-rel-discovery-');
    const setup = await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'project',
      localBin: true,
      installSkill: true,
      write: true,
    });

    expect(setup.dryRun).toBe(false);
    expect(setup.installedSkillDirs).toHaveLength(8); // 9 harnesses with .agents shared by Codex+Antigravity

    // Extract actual command & args from all 4 emitted harness configs
    const codexToml = await fs.readFile(path.join(projectDir, '.codex', 'config.toml'), 'utf8');
    const claudeJson = JSON.parse(await fs.readFile(path.join(projectDir, '.mcp.json'), 'utf8')) as {
      mcpServers: { prooflab: { command: string; args: string[] } };
    };
    const agJson = JSON.parse(
      await fs.readFile(path.join(projectDir, '.agents', 'mcp_config.json'), 'utf8'),
    ) as { mcpServers: { prooflab: { command: string; args: string[] } } };
    const ocJson = JSON.parse(await fs.readFile(path.join(projectDir, 'opencode.json'), 'utf8')) as {
      mcp: { prooflab: { command: string[] } };
    };

    expect(codexToml).toContain(`command = "node"`);
    expect(codexToml).toContain(MCP_BIN.replace(/\\/g, '\\\\'));
    expect(claudeJson.mcpServers.prooflab.command).toBe('node');
    expect(claudeJson.mcpServers.prooflab.args).toEqual([MCP_BIN]);
    expect(agJson.mcpServers.prooflab.command).toBe('node');
    expect(agJson.mcpServers.prooflab.args).toEqual([MCP_BIN]);
    expect(ocJson.mcp.prooflab.command).toEqual(['node', MCP_BIN]);

    // Boot real MCP server over Stdio using the EXACT emitted command array from opencode.json / claude .mcp.json
    const [cmd, ...cmdArgs] = ocJson.mcp.prooflab.command;
    const stdioConn = await connectStdioClient(cmd, cmdArgs);

    // Boot real MCP server over Streamable HTTP
    const httpServer = await startStreamableHttpServer({ host: '127.0.0.1', port: 0 });
    const httpConn = await connectHttpClient(httpServer.url);

    try {
      const stdioTools = await stdioConn.client.listTools();
      const httpTools = await httpConn.client.listTools();

      const stdioNames = stdioTools.tools.map((t) => t.name);
      const httpNames = httpTools.tools.map((t) => t.name);

      expect(stdioNames).toEqual([...PROOFLAB_TOOL_NAMES]);
      expect(httpNames).toEqual([...PROOFLAB_TOOL_NAMES]);

      // Verify exact schema parity between Stdio and Streamable HTTP transports
      const normalizeSchemas = (tools: typeof stdioTools.tools) =>
        tools.map((t) => ({
          name: t.name,
          required: [...(t.inputSchema.required ?? [])].sort(),
          properties: Object.keys(t.inputSchema.properties ?? {}).sort(),
        }));
      expect(normalizeSchemas(stdioTools.tools)).toEqual(normalizeSchemas(httpTools.tools));
    } finally {
      await stdioConn.close();
      await httpConn.close();
      await httpServer.close();
    }
  });

  it('Scenario 2: Two distinct MCP clients (Stdio + Streamable HTTP) and CLI fallback audit the same app and yield equivalent findings', async () => {
    const projectDir = await copyFixture('static-unlabelled');
    const appServer = await startEphemeralStaticServer(projectDir);
    const httpServer = await startStreamableHttpServer({ host: '127.0.0.1', port: 0 });
    const stdioConn = await connectStdioClient(process.execPath, [MCP_BIN]);
    const httpConn = await connectHttpClient(httpServer.url);

    try {
      const specId = 'release-equivalence-spec';

      // Client A (Stdio): create shared spec
      const created = parseToolResult<{ spec: { specId: string } }>(
        await stdioConn.client.callTool({
          name: 'create_test_spec',
          arguments: {
            projectRoot: projectDir,
            specId,
            title: 'Cross-Agent Equivalence Check',
            targetUrl: appServer.origin,
            userGoals: ['Submit email contact form cleanly'],
            routes: ['/'],
            viewports: [
              { name: 'desktop-1440', width: 1440, height: 900 },
              { name: 'mobile-375', width: 375, height: 812 },
            ],
          },
        }),
      );
      expect(created.isError).toBe(false);
      expect(created.payload.spec.specId).toBe(specId);

      // Client A (MCP Stdio): run audit
      const runA = parseToolResult<AuditRunResult>(
        await stdioConn.client.callTool({
          name: 'run_ux_audit',
          arguments: { projectRoot: projectDir, specId, targetUrl: appServer.origin },
        }),
      );
      expect(runA.isError).toBe(false);

      // Client B (MCP Streamable HTTP): run same spec against same running app
      const runB = parseToolResult<AuditRunResult>(
        await httpConn.client.callTool({
          name: 'run_ux_audit',
          arguments: { projectRoot: projectDir, specId, targetUrl: appServer.origin },
        }),
      );
      expect(runB.isError).toBe(false);

      // Client C (Standalone CLI fallback subprocess): run same spec
      const cliRunRes = await runCliSubprocess([
        'audit',
        '--project',
        projectDir,
        '--spec',
        specId,
        '--url',
        appServer.origin,
        '--json',
      ]);
      expect(cliRunRes.exitCode).toBe(0);
      const runC = JSON.parse(cliRunRes.stdout) as AuditRunResult;

      // All 3 runs share identical schemaVersion & epistemic truth
      for (const r of [runA.payload, runB.payload, runC]) {
        expect(r.schemaVersion).toBe('2.0');
        expect(r.specId).toBe(specId);
        expect(r.target.frameworkDetected).toBe('static-html');
        expect(r.epistemic.isHumanUsabilityEvidence).toBe(false);
        expect(r.humanUsabilityEvidence.status).toBe('none_recorded');
        expect(r.artifacts.length).toBeGreaterThanOrEqual(2);
        const shotPath = r.artifacts[0].path;
        const header = (await fs.readFile(shotPath)).subarray(0, 4);
        expect(Array.from(header)).toEqual([0x89, 0x50, 0x4e, 0x47]);
      }

      // Retrieve findings from each client and verify exact deterministic finding equivalence
      const findingsA = parseToolResult<GetFindingsOutput>(
        await stdioConn.client.callTool({
          name: 'get_findings',
          arguments: { projectRoot: projectDir, runId: runA.payload.runId },
        }),
      );
      const findingsB = parseToolResult<GetFindingsOutput>(
        await httpConn.client.callTool({
          name: 'get_findings',
          arguments: { projectRoot: projectDir, runId: runB.payload.runId },
        }),
      );
      const cliFindingsRes = await runCliSubprocess([
        'findings',
        '--project',
        projectDir,
        '--run',
        runC.runId,
        '--json',
      ]);
      expect(cliFindingsRes.exitCode).toBe(0);
      const findingsC = JSON.parse(cliFindingsRes.stdout) as GetFindingsOutput;

      const sigA = normalizeFindingSignature(findingsA.payload.findings);
      const sigB = normalizeFindingSignature(findingsB.payload.findings);
      const sigC = normalizeFindingSignature(findingsC.findings);

      expect(sigA.length).toBeGreaterThan(0);
      expect(sigB).toEqual(sigA);
      expect(sigC).toEqual(sigA);

      // Compare Client A vs Client B and Client A vs Client C -> UNCHANGED with documented lab deltas
      const cmpAB = parseToolResult<RunComparison>(
        await stdioConn.client.callTool({
          name: 'compare_runs',
          arguments: {
            projectRoot: projectDir,
            baselineRunId: runA.payload.runId,
            candidateRunId: runB.payload.runId,
          },
        }),
      );
      expect(cmpAB.isError).toBe(false);
      expect(cmpAB.payload.specMatch).toBe(true);
      expect(cmpAB.payload.verdict).toBe('UNCHANGED');
      expect(cmpAB.payload.resolvedFindings).toHaveLength(0);
      expect(cmpAB.payload.newFindings).toHaveLength(0);
      expect(cmpAB.payload.performanceDeltas.length).toBeGreaterThan(0);

      const cliCmpRes = await runCliSubprocess([
        'compare',
        '--project',
        projectDir,
        '--baseline',
        runA.payload.runId,
        '--candidate',
        runC.runId,
        '--json',
      ]);
      expect(cliCmpRes.exitCode).toBe(0);
      const cmpAC = JSON.parse(cliCmpRes.stdout) as RunComparison;
      expect(cmpAC.specMatch).toBe(true);
      expect(cmpAC.verdict).toBe('UNCHANGED');
    } finally {
      await stdioConn.close();
      await httpConn.close();
      await httpServer.close();
      await appServer.close();
    }
  });

  it('Scenario 3: Zero unapproved project file edits before approval, then post-fix rerun verifies IMPROVED', async () => {
    const projectDir = await copyFixture('static-unlabelled');
    const beforeHashes = await hashNonProoflabFiles(projectDir);

    const stdioConn = await connectStdioClient(process.execPath, [MCP_BIN]);
    try {
      const specId = 'approval-gated-fix-spec';

      const inspected = parseToolResult<ProjectInspection>(
        await stdioConn.client.callTool({
          name: 'inspect_project',
          arguments: { projectRoot: projectDir, staticDir: '.', probeServer: false },
        }),
      );
      expect(inspected.isError).toBe(false);

      await stdioConn.client.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot: projectDir,
          specId,
          title: 'Form Accessibility Verification',
          staticDir: '.',
          userGoals: ['Complete contact form with accessible labels'],
          routes: ['/'],
          viewports: [{ name: 'desktop-1440', width: 1440, height: 900 }],
        },
      });

      const baseline = parseToolResult<AuditRunResult>(
        await stdioConn.client.callTool({
          name: 'run_ux_audit',
          arguments: { projectRoot: projectDir, specId, staticDir: '.' },
        }),
      );
      expect(baseline.isError).toBe(false);

      const findings = parseToolResult<GetFindingsOutput>(
        await stdioConn.client.callTool({
          name: 'get_findings',
          arguments: { projectRoot: projectDir, runId: baseline.payload.runId },
        }),
      );
      expect(findings.isError).toBe(false);
      expect(
        findings.payload.findings.some((f) => f.ruleId === 'button-name'),
      ).toBe(true);

      const exportedBefore = parseToolResult<ExportReportOutput>(
        await stdioConn.client.callTool({
          name: 'export_report',
          arguments: {
            projectRoot: projectDir,
            runId: baseline.payload.runId,
            format: 'json',
          },
        }),
      );
      expect(exportedBefore.isError).toBe(false);
      const exportedJson = JSON.parse(
        await fs.readFile(exportedBefore.payload.reportPath, 'utf8'),
      ) as { schemaVersion: string; run: { runId: string } };
      expect(exportedJson.schemaVersion).toBe('2.0');
      expect(exportedJson.run.runId).toBe(baseline.payload.runId);

      // CRITICAL ASSERTION: Zero target project source files modified by ProofLab!
      const afterAuditHashes = await hashNonProoflabFiles(projectDir);
      expect(afterAuditHashes).toEqual(beforeHashes);

      // Simulate developer-approved minimal fix to index.html (add accessible aria-label to icon save button)
      const indexPath = path.join(projectDir, 'index.html');
      const originalHtml = await fs.readFile(indexPath, 'utf8');
      const fixedHtml = originalHtml.replace(
        '<button id="save-btn" type="button">',
        '<button id="save-btn" type="button" aria-label="Save draft">',
      );
      await fs.writeFile(indexPath, fixedHtml, 'utf8');

      // Re-run original specId after approved fix
      const candidate = parseToolResult<AuditRunResult>(
        await stdioConn.client.callTool({
          name: 'run_ux_audit',
          arguments: { projectRoot: projectDir, specId, staticDir: '.' },
        }),
      );
      expect(candidate.isError).toBe(false);
      expect(candidate.payload.accessibilityViolations).toHaveLength(0);

      const comparison = parseToolResult<RunComparison>(
        await stdioConn.client.callTool({
          name: 'compare_runs',
          arguments: {
            projectRoot: projectDir,
            baselineRunId: baseline.payload.runId,
            candidateRunId: candidate.payload.runId,
          },
        }),
      );
      expect(comparison.isError).toBe(false);
      expect(comparison.payload.verdict).toBe('IMPROVED');
      expect(comparison.payload.resolvedFindings.some((f) => f.ruleId === 'button-name')).toBe(true);
      expect(comparison.payload.newFindings).toHaveLength(0);

      const exportedCmp = parseToolResult<ExportReportOutput>(
        await stdioConn.client.callTool({
          name: 'export_report',
          arguments: {
            projectRoot: projectDir,
            runId: candidate.payload.runId,
            compareWithRunId: baseline.payload.runId,
            format: 'markdown',
          },
        }),
      );
      expect(exportedCmp.isError).toBe(false);
      const md = await fs.readFile(exportedCmp.payload.reportPath, 'utf8');
      expect(md).toContain('IMPROVED');
      expect(md).toContain(baseline.payload.runId);
      expect(md).toContain(candidate.payload.runId);
    } finally {
      await stdioConn.close();
    }
  });

  it('Scenario 4: Unsupported platforms (android, desktop) return UNSUPPORTED_PLATFORM cleanly with zero ghost runs via MCP and CLI', async () => {
    const projectDir = await copyFixture('react-working');
    const stdioConn = await connectStdioClient(process.execPath, [MCP_BIN]);

    try {
      for (const unsupported of ['android', 'desktop'] as const) {
        // MCP path
        const mcpRes = parseToolResult<{ error: { code: string; message: string } }>(
          await stdioConn.client.callTool({
            name: 'run_ux_audit',
            arguments: {
              projectRoot: projectDir,
              staticDir: '.',
              platform: unsupported,
            },
          }),
        );
        expect(mcpRes.isError).toBe(true);
        expect(mcpRes.payload.error.code).toBe('UNSUPPORTED_PLATFORM');
        expect(mcpRes.payload.error.message.toLowerCase()).toContain(unsupported);

        // CLI path
        const cliRes = await runCliSubprocess([
          'audit',
          '--project',
          projectDir,
          '--static-dir',
          '.',
          '--platform',
          unsupported,
          '--json',
        ]);
        expect(cliRes.exitCode).toBe(1);
        const cliErr = JSON.parse(cliRes.stderr) as {
          error: { code: string; message: string };
        };
        expect(cliErr.error.code).toBe('UNSUPPORTED_PLATFORM');
        expect(cliErr.error.message.toLowerCase()).toContain(unsupported);
      }

      // Verify zero ghost run directories were created under .prooflab/runs/
      const runsDir = path.join(projectDir, '.prooflab', 'runs');
      await expect(fs.access(runsDir)).rejects.toThrow();
    } finally {
      await stdioConn.close();
    }
  });

  it('Scenario 5: Multi-project isolation on one shared MCP server prevents cross-project leakage and path traversal', async () => {
    const alphaDir = await copyFixture('react-working');
    const betaDir = await copyFixture('static-unlabelled');

    const httpServer = await startStreamableHttpServer({ host: '127.0.0.1', port: 0 });
    const conn = await connectHttpClient(httpServer.url);

    try {
      const alphaRun = parseToolResult<AuditRunResult>(
        await conn.client.callTool({
          name: 'run_ux_audit',
          arguments: {
            projectRoot: alphaDir,
            inlineSpec: {
              specId: 'alpha-spec',
              title: 'Alpha Clean Audit',
              staticDir: '.',
              userGoals: ['Verify Alpha clean state'],
              routes: ['/'],
              viewports: [{ name: 'desktop-1440', width: 1440, height: 900 }],
            },
          },
        }),
      );
      expect(alphaRun.isError).toBe(false);

      const betaRun = parseToolResult<AuditRunResult>(
        await conn.client.callTool({
          name: 'run_ux_audit',
          arguments: {
            projectRoot: betaDir,
            inlineSpec: {
              specId: 'beta-spec',
              title: 'Beta A11y Audit',
              staticDir: '.',
              userGoals: ['Verify Beta issues'],
              routes: ['/'],
              viewports: [{ name: 'desktop-1440', width: 1440, height: 900 }],
            },
          },
        }),
      );
      expect(betaRun.isError).toBe(false);

      // Verify isolated run storage directories
      const alphaRuns = await fs.readdir(path.join(alphaDir, '.prooflab', 'runs'));
      const betaRuns = await fs.readdir(path.join(betaDir, '.prooflab', 'runs'));
      expect(alphaRuns).toEqual([alphaRun.payload.runId]);
      expect(betaRuns).toEqual([betaRun.payload.runId]);

      // Cross-project get_findings must fail with RUN_NOT_FOUND
      const crossFindings = parseToolResult<{ error: { code: string } }>(
        await conn.client.callTool({
          name: 'get_findings',
          arguments: { projectRoot: alphaDir, runId: betaRun.payload.runId },
        }),
      );
      expect(crossFindings.isError).toBe(true);
      expect(crossFindings.payload.error.code).toBe('RUN_NOT_FOUND');

      // Cross-project compare_runs must fail with RUN_NOT_FOUND
      const crossCompare = parseToolResult<{ error: { code: string } }>(
        await conn.client.callTool({
          name: 'compare_runs',
          arguments: {
            projectRoot: alphaDir,
            baselineRunId: alphaRun.payload.runId,
            candidateRunId: betaRun.payload.runId,
          },
        }),
      );
      expect(crossCompare.isError).toBe(true);
      expect(crossCompare.payload.error.code).toBe('RUN_NOT_FOUND');

      // Cross-project path traversal in export_report must be blocked
      const leakPath = path.join(betaDir, 'leaked-from-alpha.md');
      const crossExport = parseToolResult<{ error: { code: string } }>(
        await conn.client.callTool({
          name: 'export_report',
          arguments: {
            projectRoot: alphaDir,
            runId: alphaRun.payload.runId,
            format: 'markdown',
            outputPath: leakPath,
          },
        }),
      );
      expect(crossExport.isError).toBe(true);
      expect(crossExport.payload.error.code).toBe('PATH_OUTSIDE_WORKSPACE');
      await expect(fs.access(leakPath)).rejects.toThrow();
    } finally {
      await conn.close();
      await httpServer.close();
    }
  });

  it('Scenario 6: All 6 web framework fixtures (React, Next.js, Vue, Svelte, Astro, Plain HTML) pass real browser verification', async () => {
    const engine = new ProofLabEngine([createWebPlaywrightAdapter()]);

    const matrix = [
      {
        fixture: 'react-working',
        expectedFramework: 'react',
        expectedRoutes: ['/'],
        scenario: {
          id: 'react-order',
          name: 'Search and place order',
          userGoal: 'Find Field Grid Notebook and confirm order',
          given: 'User visits catalog page',
          when: 'User searches notebook and clicks order button',
          then: 'Order confirmation appears',
          route: '/',
          viewport: 'desktop-1440',
          steps: [
            { action: 'fill' as const, selector: '#order-search', value: 'Notebook' },
            { action: 'click' as const, selector: '#search-btn' },
            { action: 'click' as const, selector: '#place-order-btn' },
            { action: 'expectText' as const, selector: '#order-confirmation', contains: 'Field Grid Notebook' },
          ],
        },
        assertRun: (run: AuditRunResult) => {
          expect(run.automatedTaskChecks[0]?.status).toBe('passed');
          expect(run.accessibilityViolations).toHaveLength(0);
        },
      },
      {
        fixture: 'nextjs-app',
        expectedFramework: 'nextjs',
        expectedRoutes: ['/', '/pricing'],
        scenario: {
          id: 'next-pricing-toggle',
          name: 'Switch to annual billing and select Pro plan',
          userGoal: 'Compare annual pricing and choose Pro Workspace',
          given: 'User opens Next.js pricing route',
          when: 'User toggles annual cadence and selects Pro',
          then: 'Confirmation shows Selected Pro Workspace (annual)',
          route: '/pricing',
          viewport: 'desktop-1440',
          steps: [
            { action: 'click' as const, selector: '#cadence-annual' },
            { action: 'expectText' as const, selector: '#price-display', contains: '$24' },
            { action: 'click' as const, selector: '#select-pro' },
            { action: 'expectText' as const, selector: '#billing-status', contains: 'annual' },
          ],
        },
        assertRun: (run: AuditRunResult) => {
          expect(run.target.routesAudited).toEqual(['/', '/pricing']);
          expect(run.automatedTaskChecks[0]?.status).toBe('passed');
          expect(run.accessibilityViolations).toHaveLength(0);
        },
      },
      {
        fixture: 'responsive-overflow',
        expectedFramework: 'vue',
        expectedRoutes: ['/'],
        assertRun: (run: AuditRunResult) => {
          expect(
            run.heuristicObservations.some((o) => o.ruleId === 'horizontal_overflow'),
          ).toBe(true);
        },
      },
      {
        fixture: 'broken-multistep-form',
        expectedFramework: 'svelte',
        expectedRoutes: ['/'],
        scenario: {
          id: 'svelte-multistep',
          name: 'Complete 2-step form',
          userGoal: 'Advance past step 1 and submit step 2',
          given: 'User opens multi-step form',
          when: 'User fills step 1 and attempts step 2 submission',
          then: 'Confirmation message appears',
          route: '/',
          viewport: 'desktop-1440',
          steps: [
            { action: 'fill' as const, selector: '#full-name', value: 'Ada Lovelace' },
            { action: 'click' as const, selector: '#step1-next' },
            { action: 'fill' as const, selector: '#company-name', value: 'Analytical Engines' },
            { action: 'click' as const, selector: '#step2-continue' },
            { action: 'expectVisible' as const, selector: '#wizard-complete', timeoutMs: 1500 },
          ],
        },
        assertRun: (run: AuditRunResult) => {
          expect(run.automatedTaskChecks[0]?.status).toBe('failed');
          expect(run.automatedTaskChecks[0]?.consoleErrors.length ?? 0).toBeGreaterThan(0);
        },
      },
      {
        fixture: 'astro-docs',
        expectedFramework: 'astro',
        expectedRoutes: ['/', '/docs'],
        scenario: {
          id: 'astro-docs-filter',
          name: 'Filter API documentation endpoints',
          userGoal: 'Narrow guide items to webhook signatures',
          given: 'User visits Astro docs page',
          when: 'User types webhook into filter input',
          then: 'Webhook item remains visible',
          route: '/docs',
          viewport: 'desktop-1440',
          steps: [
            { action: 'fill' as const, selector: '#guide-filter', value: 'webhook' },
            { action: 'expectVisible' as const, selector: 'li[data-topic="webhooks"]' },
          ],
        },
        assertRun: (run: AuditRunResult) => {
          expect(run.target.routesAudited).toEqual(['/', '/docs']);
          expect(run.automatedTaskChecks[0]?.status).toBe('passed');
          expect(run.accessibilityViolations).toHaveLength(0);
        },
      },
      {
        fixture: 'static-unlabelled',
        expectedFramework: 'static-html',
        expectedRoutes: ['/'],
        assertRun: (run: AuditRunResult) => {
          expect(
            run.accessibilityViolations.some((v) => v.ruleId === 'button-name'),
          ).toBe(true);
        },
      },
    ];

    for (const entry of matrix) {
      const dir = await copyFixture(entry.fixture);
      const inspected = await engine.inspectProject({
        projectRoot: dir,
        staticDir: '.',
        probeServer: false,
      });
      expect(inspected.framework).toBe(entry.expectedFramework);
      for (const route of entry.expectedRoutes) {
        expect(inspected.discoveredRoutes).toContain(route);
      }

      const run = await engine.runUxAudit({
        projectRoot: dir,
        inlineSpec: {
          specId: `fw-${entry.expectedFramework}`,
          title: `Framework Check — ${entry.expectedFramework}`,
          staticDir: '.',
          userGoals: [`Audit ${entry.expectedFramework} fixture`],
          routes: entry.expectedRoutes,
          viewports: [
            { name: 'desktop-1440', width: 1440, height: 900 },
            { name: 'mobile-375', width: 375, height: 812 },
          ],
          scenarios: entry.scenario ? [entry.scenario] : [],
        },
      });

      expect(run.schemaVersion).toBe('2.0');
      expect(run.target.frameworkDetected).toBe(entry.expectedFramework);
      expect(run.performanceMeasurements.length).toBeGreaterThan(0);
      expect(run.performanceMeasurements.every((m) => m.kind === 'lab')).toBe(true);
      expect(run.artifacts.length).toBeGreaterThan(0);
      expect(run.epistemic.isHumanUsabilityEvidence).toBe(false);
      entry.assertRun(run);
    }
  }, 180_000);

  it('Harness config integrity: --remote-url across all 4 harnesses, OpenCode v2 mcp.servers merge, --install-skill refs, and Windows escaping', async () => {
    const remoteDir = await makeTempDir('prooflab-rel-remote-');
    const remotePlan = await runInitAgent({
      harness: 'all',
      projectRoot: remoteDir,
      scope: 'project',
      remoteUrl: 'http://127.0.0.1:4179/mcp',
      write: false,
    });

    expect(remotePlan.dryRun).toBe(true);
    const byHarness = Object.fromEntries(remotePlan.plans.map((p) => [p.harness, p]));
    expect(byHarness.codex.snippet).toContain('url = "http://127.0.0.1:4179/mcp"');
    expect(byHarness.claude.snippet).toContain('"type": "http"');
    expect(byHarness.claude.cliAlternative).toContain('--transport http');
    expect(byHarness.antigravity.snippet).toContain('"serverUrl": "http://127.0.0.1:4179/mcp"');
    expect(byHarness.opencode.snippet).toContain('"type": "remote"');
    expect(byHarness.opencode.cliAlternative).toContain('--url http://127.0.0.1:4179/mcp');

    // OpenCode v2 existing mcp.servers merge should NOT create a sibling mcp.prooflab key
    const ocV2Dir = await makeTempDir('prooflab-rel-ocv2-');
    await fs.writeFile(
      path.join(ocV2Dir, 'opencode.json'),
      JSON.stringify(
        {
          $schema: OPENCODE_SCHEMA_URL,
          mcp: {
            servers: {
              existing_srv: {
                type: 'local',
                command: ['node', 'existing.js'],
                disabled: false,
              },
            },
          },
        },
        null,
        2,
      ),
      'utf8',
    );
    const ocMerge = await runInitAgent({
      harness: 'opencode',
      projectRoot: ocV2Dir,
      scope: 'project',
      localBin: true,
      installSkill: true,
      write: true,
    });
    expect(ocMerge.installedSkillDirs).toEqual([
      path.join(ocV2Dir, '.opencode', 'skills', 'prooflab'),
    ]);
    const mergedOc = JSON.parse(
      await fs.readFile(path.join(ocV2Dir, 'opencode.json'), 'utf8'),
    ) as { mcp: Record<string, unknown> & { servers?: Record<string, { command?: string[]; disabled?: boolean }> } };
    expect(mergedOc.mcp.prooflab).toBeUndefined();
    expect(mergedOc.mcp.servers?.existing_srv).toBeDefined();
    expect(mergedOc.mcp.servers?.prooflab?.command).toEqual(['node', MCP_BIN]);
    expect(mergedOc.mcp.servers?.prooflab?.disabled).toBe(false);

    // Verify installed skill files & relative reference links exist on disk
    const installedSkillMd = path.join(ocV2Dir, '.opencode', 'skills', 'prooflab', 'SKILL.md');
    const skillText = await fs.readFile(installedSkillMd, 'utf8');
    const refLinks = [...skillText.matchAll(/references\/[a-zA-Z0-9._-]+\.md/g)].map((m) => m[0]);
    expect(refLinks.length).toBeGreaterThanOrEqual(2);
    for (const relRef of refLinks) {
      await expect(
        fs.access(path.join(ocV2Dir, '.opencode', 'skills', 'prooflab', relRef)),
      ).resolves.toBeUndefined();
    }

    // Windows path generation & TOML backslash escaping (unit-level check on non-Windows host)
    const winPlan = await runInitAgent({
      harness: 'all',
      projectRoot: remoteDir,
      scope: 'user',
      targetOs: 'windows',
      command: 'node',
      args: ['C:\\Users\\dev\\ProofLab\\packages\\mcp\\dist\\bin.js'],
      write: false,
    });
    const winCodex = winPlan.plans.find((p) => p.harness === 'codex')!;
    expect(winCodex.configPath).toBe('%USERPROFILE%\\.codex\\config.toml');
    expect(winCodex.skillPath).toBe('%USERPROFILE%\\.agents\\skills\\prooflab\\SKILL.md');
    expect(winCodex.snippet).toContain(
      '"C:\\\\Users\\\\dev\\\\ProofLab\\\\packages\\\\mcp\\\\dist\\\\bin.js"',
    );
    const winClaude = winPlan.plans.find((p) => p.harness === 'claude')!;
    expect(winClaude.configPath).toBe('%USERPROFILE%\\.claude.json');
    expect(winClaude.skillPath).toBe('%USERPROFILE%\\.claude\\skills\\prooflab\\SKILL.md');
    const winAg = winPlan.plans.find((p) => p.harness === 'antigravity')!;
    expect(winAg.configPath).toBe('%USERPROFILE%\\.gemini\\config\\mcp_config.json');
    expect(winAg.skillPath).toBe('%USERPROFILE%\\.gemini\\config\\skills\\prooflab\\SKILL.md');
    const winOc = winPlan.plans.find((p) => p.harness === 'opencode')!;
    expect(winOc.configPath).toBe('%USERPROFILE%\\.config\\opencode\\opencode.json');
    expect(winOc.skillPath).toBe('%USERPROFILE%\\.config\\opencode\\skills\\prooflab\\SKILL.md');

    // User-scope write with --install-skill must still be REFUSED without --confirm-user-scope
    const fakeHome = await makeTempDir('prooflab-rel-home-');
    await expect(
      runInitAgent({
        harness: 'claude',
        projectRoot: remoteDir,
        scope: 'user',
        installSkill: true,
        write: true,
        homeDir: fakeHome,
      }),
    ).rejects.toMatchObject({ code: 'TARGET_BLOCKED_BY_POLICY' });
    await expect(fs.access(path.join(fakeHome, '.claude.json'))).rejects.toThrow();
    await expect(
      fs.access(path.join(fakeHome, '.claude', 'skills', 'prooflab', 'SKILL.md')),
    ).rejects.toThrow();

    // Confirmed user-scope write into isolated fakeHome installs BOTH config and skill
    const confirmed: InitAgentResult = await runInitAgent({
      harness: 'claude',
      projectRoot: remoteDir,
      scope: 'user',
      installSkill: true,
      write: true,
      confirmUserScope: true,
      homeDir: fakeHome,
    });
    expect(confirmed.installedSkillDirs).toEqual([
      path.join(fakeHome, '.claude', 'skills', 'prooflab'),
    ]);
    await expect(fs.access(path.join(fakeHome, '.claude.json'))).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(fakeHome, '.claude', 'skills', 'prooflab', 'SKILL.md')),
    ).resolves.toBeUndefined();
  });
});
