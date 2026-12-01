import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  AuditRunResultSchema,
  ExportedAuditReportSchema,
  RunComparisonSchema,
} from '@prooflab/core';
import { startDashboardServer } from '@prooflab/cli';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(process.cwd());
const FIXTURES_DIR = path.join(REPO_ROOT, 'tests', 'fixtures', 'apps');
const MCP_BIN = path.join(REPO_ROOT, 'packages', 'mcp', 'dist', 'bin.js');
const CLI_BIN = path.join(REPO_ROOT, 'packages', 'cli', 'dist', 'bin.js');

const tempDirs: string[] = [];

async function copyFixtureToTemp(fixtureName: string): Promise<string> {
  const src = path.join(FIXTURES_DIR, fixtureName);
  const dst = await fs.mkdtemp(
    path.join(os.tmpdir(), `prooflab-bdd-${fixtureName}-`),
  );
  tempDirs.push(dst);
  await fs.cp(src, dst, { recursive: true });
  return dst;
}

function parseMcpJson(result: {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
}): Record<string, unknown> {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const textBlock = result.content?.find((c) => c.type === 'text');
  return JSON.parse(textBlock?.text ?? '{}') as Record<string, unknown>;
}

async function withRealStdioMcpClient<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MCP_BIN],
    cwd: REPO_ROOT,
  });
  const client = new Client(
    { name: 'prooflab-bdd-verifier', version: '2.0.0' },
    { capabilities: {} },
  );
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

async function runCliBin(
  args: string[],
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [
      CLI_BIN,
      ...args,
    ]);
    return { stdout, stderr, exitCode: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number };
    return {
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? '',
      exitCode: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('ProofLab 2.0 End-to-End BDD / SBE Examples A through H', () => {
  it('Examples A, G, and Real Stdio MCP: React working primary flow + repeated unchanged rerun', async () => {
    const projectDir = await copyFixtureToTemp('react-working');

    await withRealStdioMcpClient(async (client) => {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'audit_flow',
        'compare_ab_urls',
        'compare_runs',
        'create_test_spec',
        'export_report',
        'get_findings',
        'inspect_project',
        'run_ux_audit',
      ]);

      // 1. Inspect project (read-only)
      const inspectRes = await client.callTool({
        name: 'inspect_project',
        arguments: { projectRoot: projectDir, staticDir: '.' },
      });
      expect(inspectRes.isError).not.toBe(true);
      const inspected = parseMcpJson(inspectRes as never);
      expect(inspected.framework).toBe('react');
      expect(inspected.serverStatus).toBe('static_dir_ready');

      // 2. Create BDD spec for Example A
      const specRes = await client.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot: projectDir,
          title: 'Example A React Primary Flow',
          staticDir: '.',
          userGoals: ['Submit a search query and complete the primary order flow'],
          routes: ['/'],
          viewports: [
            { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
            { name: 'mobile-375', width: 375, height: 812, isMobile: true },
          ],
          scenarios: [
            {
              id: 'react-primary',
              name: 'Complete primary order',
              userGoal: 'Place an order',
              given: 'User opens the React storefront',
              when: 'User fills order input and activates Place Order',
              then: 'Order confirmation appears cleanly',
              route: '/',
              steps: [
                { action: 'fill', selector: '#order-search', value: 'Notebook' },
                { action: 'click', selector: '#search-btn' },
                { action: 'click', selector: '#place-order-btn', inputMethod: 'keyboard' },
                { action: 'expectText', selector: '#order-confirmation', contains: 'Order confirmed' },
              ],
            },
          ],
        },
      });
      expect(specRes.isError).not.toBe(true);
      const specData = parseMcpJson(specRes as never);
      const specId = (specData.spec as { specId: string }).specId;
      expect(String(specData.gherkinPreview)).toContain('Feature: Example A React Primary Flow');

      // 3. Run baseline audit (Example A)
      const run1Res = await client.callTool({
        name: 'run_ux_audit',
        arguments: { projectRoot: projectDir, specId, staticDir: '.' },
      });
      expect(run1Res.isError).not.toBe(true);
      const run1 = AuditRunResultSchema.parse(parseMcpJson(run1Res as never));
      expect(run1.target.frameworkDetected).toBe('react');
      expect(run1.epistemic.isHumanUsabilityEvidence).toBe(false);
      expect(run1.humanUsabilityEvidence.status).toBe('none_recorded');
      expect(run1.automatedTaskChecks[0].status).toBe('passed');
      expect(
        run1.accessibilityViolations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious',
        ),
      ).toHaveLength(0);
      expect(
        run1.heuristicObservations.filter((h) => h.ruleId === 'horizontal_overflow'),
      ).toHaveLength(0);

      // 4. Repeat audit with zero code changes (Example G)
      const run2Res = await client.callTool({
        name: 'run_ux_audit',
        arguments: { projectRoot: projectDir, specId, staticDir: '.' },
      });
      expect(run2Res.isError).not.toBe(true);
      const run2 = AuditRunResultSchema.parse(parseMcpJson(run2Res as never));

      const cmpRes = await client.callTool({
        name: 'compare_runs',
        arguments: {
          projectRoot: projectDir,
          baselineRunId: run1.runId,
          candidateRunId: run2.runId,
        },
      });
      expect(cmpRes.isError).not.toBe(true);
      const cmp = RunComparisonSchema.parse(parseMcpJson(cmpRes as never));
      expect(cmp.verdict).toBe('UNCHANGED');
      expect(cmp.resolvedFindings).toHaveLength(0);
      expect(cmp.newFindings).toHaveLength(0);
    });
  });

  it('Examples B & H (MCP + Dashboard Bridge): Static HTML missing button labels -> approved fix -> verified IMPROVED', async () => {
    const projectDir = await copyFixtureToTemp('static-unlabelled');

    await withRealStdioMcpClient(async (client) => {
      const specRes = await client.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot: projectDir,
          title: 'Example B/H Static Accessibility Audit',
          staticDir: '.',
          userGoals: ['Ensure all interactive buttons have accessible names'],
          routes: ['/'],
          viewports: [
            { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
          ],
        },
      });
      const specId = (parseMcpJson(specRes as never).spec as { specId: string }).specId;

      // Baseline run (before fix)
      const baseRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: { projectRoot: projectDir, specId, staticDir: '.' },
      });
      const baseRun = AuditRunResultSchema.parse(parseMcpJson(baseRes as never));
      expect(baseRun.target.frameworkDetected).toBe('static-html');
      expect(
        baseRun.accessibilityViolations.some((v) => v.ruleId === 'button-name'),
      ).toBe(true);

      const findingsRes = await client.callTool({
        name: 'get_findings',
        arguments: { projectRoot: projectDir, runId: baseRun.runId },
      });
      const findingsData = parseMcpJson(findingsRes as never);
      expect(Number(findingsData.totalCount)).toBeGreaterThanOrEqual(1);

      // Apply approved fix on temp fixture: add aria-label to icon-only button
      const htmlPath = path.join(projectDir, 'index.html');
      const beforeHtml = await fs.readFile(htmlPath, 'utf8');
      const afterHtml = beforeHtml.replace(
        '<button id="save-btn"',
        '<button id="save-btn" aria-label="Save bookmark"',
      );
      expect(afterHtml).not.toBe(beforeHtml);
      await fs.writeFile(htmlPath, afterHtml, 'utf8');

      // Retest identical spec (after fix)
      const afterRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: { projectRoot: projectDir, specId, staticDir: '.' },
      });
      const afterRun = AuditRunResultSchema.parse(parseMcpJson(afterRes as never));
      expect(
        afterRun.accessibilityViolations.some((v) => v.ruleId === 'button-name'),
      ).toBe(false);

      // Compare before vs after
      const cmpRes = await client.callTool({
        name: 'compare_runs',
        arguments: {
          projectRoot: projectDir,
          baselineRunId: baseRun.runId,
          candidateRunId: afterRun.runId,
        },
      });
      const comparison = RunComparisonSchema.parse(parseMcpJson(cmpRes as never));
      expect(comparison.verdict).toBe('IMPROVED');
      expect(
        comparison.resolvedFindings.some((f) => f.ruleId === 'button-name'),
      ).toBe(true);
      expect(comparison.newFindings).toHaveLength(0);
      expect(comparison.screenshotPairs.length).toBeGreaterThanOrEqual(1);
      expect(comparison.epistemicNote).toMatch(/human usability/i);

      // Export JSON & verify dashboard compatibility
      const exportRes = await client.callTool({
        name: 'export_report',
        arguments: {
          projectRoot: projectDir,
          runId: afterRun.runId,
          compareWithRunId: baseRun.runId,
          format: 'json',
        },
      });
      const exportedMeta = parseMcpJson(exportRes as never);
      expect(exportedMeta.dashboardImportCompatible).toBe(true);
      const reportJson = ExportedAuditReportSchema.parse(
        JSON.parse(await fs.readFile(String(exportedMeta.reportPath), 'utf8')),
      );
      expect(reportJson.comparison?.verdict).toBe('IMPROVED');

      // Verify dashboard localhost bridge serves runs & screenshots cleanly
      const srv = await startDashboardServer({
        projectRoot: projectDir,
        distDir: path.join(REPO_ROOT, 'dist'),
        port: 0,
      });
      try {
        const apiRes = await fetch(`${srv.url}/api/prooflab/audits`);
        expect(apiRes.status).toBe(200);
        const payload = (await apiRes.json()) as {
          runs: Array<{ run: { runId: string } }>;
          latestComparison?: { verdict: string };
        };
        expect(payload.runs.length).toBe(2);
        expect(payload.latestComparison?.verdict).toBe('IMPROVED');
      } finally {
        await srv.close();
      }
    });
  });

  it('Examples C, D, E, and F (CLI Fallback without MCP): mobile overflow, broken multi-step form, unreachable server, and CLI --json parity', async () => {
    // Example C via CLI --json (Vue responsive overflow)
    const vueDir = await copyFixtureToTemp('responsive-overflow');
    const cInspect = await runCliBin([
      'inspect',
      '--project',
      vueDir,
      '--static-dir',
      '.',
      '--json',
    ]);
    expect(cInspect.exitCode).toBe(0);
    expect(JSON.parse(cInspect.stdout).framework).toBe('vue');

    const cAudit = await runCliBin([
      'audit',
      '--project',
      vueDir,
      '--static-dir',
      '.',
      '--json',
    ]);
    expect(cAudit.exitCode).toBe(0);
    const cRun = AuditRunResultSchema.parse(JSON.parse(cAudit.stdout));
    const overflowFindings = cRun.heuristicObservations.filter(
      (h) => h.ruleId === 'horizontal_overflow',
    );
    expect(overflowFindings.some((h) => h.viewport === 'mobile-375')).toBe(true);
    expect(overflowFindings.some((h) => h.viewport === 'mobile-320')).toBe(true);
    expect(overflowFindings.some((h) => h.viewport === 'desktop-1440')).toBe(false);

    const cFindings = await runCliBin([
      'findings',
      '--project',
      vueDir,
      '--run',
      cRun.runId,
      '--json',
    ]);
    expect(cFindings.exitCode).toBe(0);
    expect(JSON.parse(cFindings.stdout).totalCount).toBeGreaterThanOrEqual(2);

    const cExport = await runCliBin([
      'export',
      '--project',
      vueDir,
      '--run',
      cRun.runId,
      '--format',
      'markdown',
      '--json',
    ]);
    expect(cExport.exitCode).toBe(0);
    const mdPath = JSON.parse(cExport.stdout).reportPath as string;
    const mdText = await fs.readFile(mdPath, 'utf8');
    expect(mdText).toContain('Epistemic Boundary');

    // Example D via MCP (Svelte broken multi-step form)
    const svelteDir = await copyFixtureToTemp('broken-multistep-form');
    await withRealStdioMcpClient(async (client) => {
      const specRes = await client.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot: svelteDir,
          title: 'Example D Multi-Step Checkout',
          staticDir: '.',
          userGoals: ['Complete 3-step checkout form'],
          routes: ['/'],
          viewports: [
            { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
          ],
          scenarios: [
            {
              id: 'multistep-checkout',
              name: 'Advance through 3 steps',
              userGoal: 'Complete onboarding',
              given: 'User starts on Step 1',
              when: 'User completes Step 1 and clicks Continue on Step 2',
              then: 'Step 3 confirmation becomes visible',
              route: '/',
              steps: [
                { action: 'fill', selector: '#full-name', value: 'Ada' },
                { action: 'click', selector: '#step1-next' },
                { action: 'expectVisible', selector: '#step-2' },
                { action: 'fill', selector: '#company-name', value: 'ProofLab' },
                { action: 'click', selector: '#step2-continue' },
                { action: 'expectVisible', selector: '#step-3', timeoutMs: 1200 },
              ],
            },
          ],
        },
      });
      const specId = (parseMcpJson(specRes as never).spec as { specId: string }).specId;
      const runRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: { projectRoot: svelteDir, specId, staticDir: '.' },
      });
      const dRun = AuditRunResultSchema.parse(parseMcpJson(runRes as never));
      expect(dRun.target.frameworkDetected).toBe('svelte');
      expect(dRun.automatedTaskChecks[0].status).toBe('failed');
      expect(dRun.automatedTaskChecks[0].consoleErrors.length).toBeGreaterThan(0);
      expect(dRun.automatedTaskChecks[0].screenshotPath).toBeTruthy();
    });

    // Example E via CLI --json (App with no running server)
    const unstartedDir = await copyFixtureToTemp('unstarted-app');
    const eInspect = await runCliBin([
      'inspect',
      '--project',
      unstartedDir,
      '--url',
      'http://127.0.0.1:59999',
      '--json',
    ]);
    expect(eInspect.exitCode).toBe(0);
    const eInspectData = JSON.parse(eInspect.stdout);
    expect(eInspectData.serverStatus).toBe('unreachable');
    expect(eInspectData.devCommands).toContain('npm run dev');

    const eAudit = await runCliBin([
      'audit',
      '--project',
      unstartedDir,
      '--url',
      'http://127.0.0.1:59999',
      '--json',
    ]);
    expect(eAudit.exitCode).not.toBe(0);
    const combined = eAudit.stdout.trim() || eAudit.stderr.trim();
    expect(JSON.parse(combined).error.code).toBe('TARGET_UNREACHABLE');
  });
});
