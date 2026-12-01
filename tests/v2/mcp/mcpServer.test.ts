import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  ProofLabEngine,
  ProofLabError,
  type AdapterAuditOutput,
  type AdapterAuditRequest,
  type TargetPlatformAdapter,
} from '@prooflab/core';
import {
  PROOFLAB_TOOL_NAMES,
  createDefaultEngine,
  createProofLabMcpServer,
  startStreamableHttpServer,
} from '@prooflab/mcp';

const tempDirs: string[] = [];

async function makeTempProject(
  files: Record<string, string>,
): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prooflab-mcp-test-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

function createDeterministicFakeAdapter(): {
  adapter: TargetPlatformAdapter;
  setFixedMode: (fixed: boolean) => void;
} {
  let fixedMode = false;

  const adapter: TargetPlatformAdapter = {
    id: 'fake-web-playwright',
    platform: 'web',
    supportStatus: 'supported',
    capabilities: {
      automatedTasks: true,
      accessibilityTree: true,
      axeRules: true,
      responsiveViewports: true,
      webVitals: true,
      lighthouse: false,
      screenshots: true,
    },
    async executeAudit(request: AdapterAuditRequest): Promise<AdapterAuditOutput> {
      const screenshotPath = path.join(request.artifactDir, 'home-desktop-1440.png');
      await fs.writeFile(screenshotPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

      const routesAudited = request.spec.routes.length > 0 ? request.spec.routes : ['/'];
      const resolvedOrigin = request.targetUrl ?? 'http://127.0.0.1:4199';

      if (fixedMode) {
        return {
          resolvedOrigin,
          routesAudited,
          automatedTaskChecks: request.spec.scenarios.map((sc) => ({
            scenarioId: sc.id,
            name: sc.name,
            userGoal: sc.userGoal,
            route: sc.route,
            viewport: sc.viewport ?? 'desktop-1440',
            status: 'passed',
            durationMs: 145,
            stepsCompleted: sc.steps.length,
            totalSteps: sc.steps.length,
            consoleErrors: [],
            networkErrors: [],
            screenshotPath,
          })),
          accessibilityViolations: [],
          performanceMeasurements: [
            {
              route: routesAudited[0] ?? '/',
              viewport: 'desktop-1440',
              kind: 'lab',
              environment: 'fake-chromium',
              lcpMs: 180,
              cls: 0.001,
              inpMs: 24,
              domContentLoadedMs: 95,
              transferBytes: 24000,
              externalRequestCount: 0,
            },
          ],
          heuristicObservations: [],
          artifacts: [
            {
              id: `art-${request.runId}-home`,
              kind: 'screenshot',
              label: 'initial',
              route: routesAudited[0] ?? '/',
              viewport: 'desktop-1440',
              path: screenshotPath,
              createdAtIso: new Date().toISOString(),
            },
          ],
          browserName: 'chromium-fake',
          browserVersion: '1.0.0',
        };
      }

      return {
        resolvedOrigin,
        routesAudited,
        automatedTaskChecks: request.spec.scenarios.map((sc) => ({
          scenarioId: sc.id,
          name: sc.name,
          userGoal: sc.userGoal,
          route: sc.route,
          viewport: sc.viewport ?? 'desktop-1440',
          status: 'failed',
          durationMs: 210,
          stepsCompleted: 1,
          totalSteps: sc.steps.length,
          failedStepIndex: 1,
          failedStepDescription: 'click button#submit',
          failureReason: 'Submit button is disabled due to missing aria-label validation',
          consoleErrors: [],
          networkErrors: [],
          screenshotPath,
        })),
        accessibilityViolations: [
          {
            id: 'a11y-1',
            ruleId: 'button-name',
            impact: 'serious',
            wcagTags: ['wcag2a', 'wcag412'],
            description: 'Buttons must have discernible text',
            help: 'Buttons must have discernible text',
            helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/button-name',
            route: routesAudited[0] ?? '/',
            viewport: 'desktop-1440',
            selectors: ['button.icon-only'],
            htmlSnippets: ['<button class="icon-only"></button>'],
            screenshotPath,
          },
        ],
        performanceMeasurements: [
          {
            route: routesAudited[0] ?? '/',
            viewport: 'desktop-1440',
            kind: 'lab',
            environment: 'fake-chromium',
            lcpMs: 220,
            cls: 0.004,
            inpMs: 30,
            domContentLoadedMs: 110,
            transferBytes: 26000,
            externalRequestCount: 0,
          },
        ],
        heuristicObservations: [
          {
            id: 'heur-overflow-1',
            ruleId: 'horizontal-overflow',
            severity: 'serious',
            title: 'Horizontal page overflow on mobile-375',
            route: routesAudited[0] ?? '/',
            viewport: 'mobile-375',
            selector: 'body',
            measuredValue: '428px > 375px (+53px)',
            description: 'Page content overflows the mobile viewport horizontally.',
            userImpact: 'Mobile users must scroll horizontally to read content.',
            suggestedFix: 'Remove fixed pixel widths and ensure containers use max-width: 100%.',
            screenshotPath,
          },
        ],
        artifacts: [
          {
            id: `art-${request.runId}-home`,
            kind: 'screenshot',
            label: 'initial',
            route: routesAudited[0] ?? '/',
            viewport: 'desktop-1440',
            path: screenshotPath,
            createdAtIso: new Date().toISOString(),
          },
        ],
        browserName: 'chromium-fake',
        browserVersion: '1.0.0',
      };
    },
    async dispose() {
      // no-op
    },
  };

  return {
    adapter,
    setFixedMode(fixed: boolean) {
      fixedMode = fixed;
    },
  };
}

function parseToolTextJson<T>(result: {
  content?: Array<{ type: string; text?: string }>;
}): T {
  const first = result.content?.[0];
  expect(first?.type).toBe('text');
  expect(typeof first?.text).toBe('string');
  return JSON.parse(first!.text!) as T;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('@prooflab/mcp server over real MCP JSON-RPC protocol (InMemoryTransport)', () => {
  it('initializes, exposes all 6 tools with proper annotations, and runs full audit + compare + export lifecycle', async () => {
    const projectRoot = await makeTempProject({
      'package.json': JSON.stringify({
        name: 'sample-react-app',
        scripts: { dev: 'vite' },
        dependencies: { react: '^19.0.0' },
      }),
      'index.html': '<!doctype html><html><body><main><h1>Sample</h1></main></body></html>',
    });

    const fake = createDeterministicFakeAdapter();
    const engine = new ProofLabEngine([fake.adapter]);
    const mcpServer = createProofLabMcpServer(engine);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // 1. listTools() returns all 6 stable tools with clear annotations
      const listed = await client.listTools();
      const names = listed.tools.map((t) => t.name);
      expect(names).toEqual([...PROOFLAB_TOOL_NAMES]);

      const byName = new Map(listed.tools.map((t) => [t.name, t]));
      expect(byName.get('inspect_project')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('inspect_project')?.annotations?.destructiveHint).toBe(false);
      expect(byName.get('create_test_spec')?.annotations?.readOnlyHint).toBe(false);
      expect(byName.get('create_test_spec')?.annotations?.idempotentHint).toBe(true);
      expect(byName.get('run_ux_audit')?.annotations?.readOnlyHint).toBe(false);
      expect(byName.get('run_ux_audit')?.annotations?.openWorldHint).toBe(false);
      expect(byName.get('get_findings')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('compare_runs')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('export_report')?.annotations?.readOnlyHint).toBe(false);
      expect(byName.get('export_report')?.annotations?.idempotentHint).toBe(true);

      for (const tool of listed.tools) {
        expect(tool.description?.toLowerCase()).toContain('never edits target project source code');
      }

      // 2. inspect_project
      const inspectRes = await client.callTool({
        name: 'inspect_project',
        arguments: {
          projectRoot,
          staticDir: '.',
        },
      });
      expect(inspectRes.isError).not.toBe(true);
      const inspected = parseToolTextJson<{
        projectName: string;
        framework: string;
        serverStatus: string;
      }>(inspectRes as { content?: Array<{ type: string; text?: string }> });
      expect(inspected.projectName).toBe('sample-react-app');
      expect(inspected.framework).toBe('react');
      expect(inspected.serverStatus).toBe('static_dir_ready');
      expect(inspectRes.structuredContent).toBeDefined();

      // 3. create_test_spec
      const specRes = await client.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot,
          specId: 'spec-checkout-flow',
          title: 'Checkout Flow Audit',
          staticDir: '.',
          userGoals: ['Submit checkout cleanly with accessible controls'],
          routes: ['/'],
          scenarios: [
            {
              id: 'sc-submit',
              name: 'Submit form',
              userGoal: 'Complete form submission',
              given: 'User is on /',
              when: 'User clicks submit',
              then: 'Confirmation appears',
              route: '/',
              steps: [
                { action: 'goto', url: '/' },
                { action: 'click', selector: 'button#submit' },
              ],
            },
          ],
        },
      });
      expect(specRes.isError).not.toBe(true);
      const specData = parseToolTextJson<{
        spec: { specId: string };
        specPath: string;
        gherkinPreview: string;
      }>(specRes as { content?: Array<{ type: string; text?: string }> });
      expect(specData.spec.specId).toBe('spec-checkout-flow');
      expect(specData.gherkinPreview).toContain('Feature: Checkout Flow Audit');

      // 4. run_ux_audit (baseline)
      const baselineRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: {
          projectRoot,
          specId: 'spec-checkout-flow',
        },
      });
      expect(baselineRes.isError).not.toBe(true);
      const baselineRun = parseToolTextJson<{
        runId: string;
        epistemic: { isHumanUsabilityEvidence: boolean };
        humanUsabilityEvidence: { sessionCount: number; status: string };
        accessibilityViolations: unknown[];
      }>(baselineRes as { content?: Array<{ type: string; text?: string }> });
      expect(baselineRun.runId).toMatch(/^run-/);
      expect(baselineRun.epistemic.isHumanUsabilityEvidence).toBe(false);
      expect(baselineRun.humanUsabilityEvidence.sessionCount).toBe(0);
      expect(baselineRun.accessibilityViolations).toHaveLength(1);

      // 5. get_findings (filtered)
      const findingsRes = await client.callTool({
        name: 'get_findings',
        arguments: {
          projectRoot,
          runId: baselineRun.runId,
          bucket: 'accessibility_rule_violations',
          minSeverity: 'serious',
        },
      });
      expect(findingsRes.isError).not.toBe(true);
      const findingsData = parseToolTextJson<{
        runId: string;
        totalCount: number;
        findings: Array<{ ruleId: string; bucket: string }>;
      }>(findingsRes as { content?: Array<{ type: string; text?: string }> });
      expect(findingsData.totalCount).toBe(1);
      expect(findingsData.findings[0]?.ruleId).toBe('button-name');

      // 6. run_ux_audit (candidate after fix) + compare_runs
      fake.setFixedMode(true);
      const candidateRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: {
          projectRoot,
          specId: 'spec-checkout-flow',
        },
      });
      expect(candidateRes.isError).not.toBe(true);
      const candidateRun = parseToolTextJson<{ runId: string }>(
        candidateRes as { content?: Array<{ type: string; text?: string }> },
      );

      const compareRes = await client.callTool({
        name: 'compare_runs',
        arguments: {
          projectRoot,
          baselineRunId: baselineRun.runId,
          candidateRunId: candidateRun.runId,
        },
      });
      expect(compareRes.isError).not.toBe(true);
      const comparison = parseToolTextJson<{
        specMatch: boolean;
        verdict: string;
        resolvedFindings: unknown[];
        newFindings: unknown[];
      }>(compareRes as { content?: Array<{ type: string; text?: string }> });
      expect(comparison.specMatch).toBe(true);
      expect(comparison.verdict).toBe('IMPROVED');
      expect(comparison.resolvedFindings.length).toBeGreaterThanOrEqual(2);
      expect(comparison.newFindings).toHaveLength(0);

      // 7. export_report (markdown + json)
      const exportRes = await client.callTool({
        name: 'export_report',
        arguments: {
          projectRoot,
          runId: candidateRun.runId,
          compareWithRunId: baselineRun.runId,
          format: 'markdown',
        },
      });
      expect(exportRes.isError).not.toBe(true);
      const exported = parseToolTextJson<{
        reportPath: string;
        format: string;
        dashboardImportCompatible: boolean;
      }>(exportRes as { content?: Array<{ type: string; text?: string }> });
      expect(exported.format).toBe('markdown');
      expect(exported.dashboardImportCompatible).toBe(false);
      const md = await fs.readFile(exported.reportPath, 'utf8');
      expect(md).toContain('Before / After Comparison');
      expect(md).toContain('IMPROVED');

      const exportJsonRes = await client.callTool({
        name: 'export_report',
        arguments: {
          projectRoot,
          runId: candidateRun.runId,
          compareWithRunId: baselineRun.runId,
          format: 'json',
        },
      });
      expect(exportJsonRes.isError).not.toBe(true);
      const exportedJson = parseToolTextJson<{
        reportPath: string;
        format: string;
        dashboardImportCompatible: boolean;
      }>(exportJsonRes as { content?: Array<{ type: string; text?: string }> });
      expect(exportedJson.format).toBe('json');
      expect(exportedJson.dashboardImportCompatible).toBe(true);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it('returns structured isError responses for TARGET_BLOCKED_BY_POLICY and RUN_NOT_FOUND', async () => {
    const projectRoot = await makeTempProject({
      'index.html': '<!doctype html><html><body><h1>Static</h1></body></html>',
    });

    const fake = createDeterministicFakeAdapter();
    const engine = new ProofLabEngine([fake.adapter]);
    const mcpServer = createProofLabMcpServer(engine);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-error-client', version: '1.0.0' });

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const blockedRes = await client.callTool({
        name: 'run_ux_audit',
        arguments: {
          projectRoot,
          targetUrl: 'https://prod.example.com',
        },
      });
      expect(blockedRes.isError).toBe(true);
      const blockedErr = parseToolTextJson<{ error: { code: string; message: string } }>(
        blockedRes as { content?: Array<{ type: string; text?: string }> },
      );
      expect(blockedErr.error.code).toBe('TARGET_BLOCKED_BY_POLICY');

      const missingRunRes = await client.callTool({
        name: 'get_findings',
        arguments: {
          projectRoot,
          runId: 'run-does-not-exist',
        },
      });
      expect(missingRunRes.isError).toBe(true);
      const missingErr = parseToolTextJson<{ error: { code: string; message: string } }>(
        missingRunRes as { content?: Array<{ type: string; text?: string }> },
      );
      expect(missingErr.error.code).toBe('RUN_NOT_FOUND');
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });
});

describe('@prooflab/mcp Streamable HTTP transport', () => {
  it('refuses non-loopback host binding without authToken', async () => {
    const prevToken = process.env.PROOFLAB_MCP_TOKEN;
    delete process.env.PROOFLAB_MCP_TOKEN;
    try {
      await expect(
        startStreamableHttpServer({ host: '0.0.0.0', port: 0 }),
      ).rejects.toThrow(ProofLabError);

      try {
        await startStreamableHttpServer({ host: '0.0.0.0', port: 0 });
      } catch (err) {
        expect((err as ProofLabError).code).toBe('TARGET_BLOCKED_BY_POLICY');
      }
    } finally {
      if (prevToken !== undefined) {
        process.env.PROOFLAB_MCP_TOKEN = prevToken;
      }
    }
  });

  it('starts on 127.0.0.1, enforces Origin DNS-rebinding protection, serves MCP over StreamableHTTPClientTransport, and shuts down cleanly', async () => {
    const projectRoot = await makeTempProject({
      'index.html': '<!doctype html><html><body><h1>HTTP MCP</h1></body></html>',
    });

    const fake = createDeterministicFakeAdapter();
    const engine = new ProofLabEngine([fake.adapter]);

    const started = await startStreamableHttpServer({
      engine,
      host: '127.0.0.1',
      port: 0,
    });

    try {
      expect(started.host).toBe('127.0.0.1');
      expect(started.port).toBeGreaterThan(0);
      expect(started.url).toBe(`http://127.0.0.1:${started.port}/mcp`);

      // Untrusted Origin header must be rejected (DNS-rebinding protection)
      const evilRes = await fetch(started.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil-rebinding.example',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      expect(evilRes.status).toBe(403);

      // Connect real StreamableHTTPClientTransport
      const clientTransport = new StreamableHTTPClientTransport(new URL(started.url));
      const client = new Client({ name: 'test-http-client', version: '1.0.0' });
      await client.connect(clientTransport);

      try {
        const tools = await client.listTools();
        expect(tools.tools.map((t) => t.name)).toEqual([...PROOFLAB_TOOL_NAMES]);

        const inspectedRes = await client.callTool({
          name: 'inspect_project',
          arguments: { projectRoot, staticDir: '.' },
        });
        expect(inspectedRes.isError).not.toBe(true);
        const inspected = parseToolTextJson<{ framework: string }>(
          inspectedRes as { content?: Array<{ type: string; text?: string }> },
        );
        expect(inspected.framework).toBe('static-html');
      } finally {
        await client.close();
      }
    } finally {
      await started.close();
    }
  });

  it('enforces Bearer token authentication when authToken is configured', async () => {
    const fake = createDeterministicFakeAdapter();
    const engine = new ProofLabEngine([fake.adapter]);

    const started = await startStreamableHttpServer({
      engine,
      host: '127.0.0.1',
      port: 0,
      authToken: 'secret-test-token',
    });

    try {
      const unauth = await fetch(started.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      expect(unauth.status).toBe(401);

      const clientTransport = new StreamableHTTPClientTransport(new URL(started.url), {
        requestInit: {
          headers: {
            Authorization: 'Bearer secret-test-token',
          },
        },
      });
      const client = new Client({ name: 'test-auth-client', version: '1.0.0' });
      await client.connect(clientTransport);
      try {
        const tools = await client.listTools();
        expect(tools.tools).toHaveLength(PROOFLAB_TOOL_NAMES.length);
      } finally {
        await client.close();
      }
    } finally {
      await started.close();
    }
  });

  it('executes single-call audit_flow MCP tool with openModal behavioral probe and file:line source mapping', async () => {
    const projectRoot = await makeTempProject({
      'index.html': [
        '<!doctype html><html lang="en"><head><title>Flow</title></head><body><main>',
        '<h1>Pricing</h1><p>Save 50% yearly</p><p>60% OFF today</p>',
        '<button id="open-btn" aria-haspopup="dialog" onclick="document.getElementById(\'dlg\').style.display=\'block\'">Open modal settings</button>',
        '<div id="dlg" role="dialog" style="display:none"><button id="ok">Done</button></div>',
        '</main></body></html>',
      ].join(''),
    });

    const engine = createDefaultEngine();
    const server = createProofLabMcpServer(engine);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-flow-client', version: '1.0.0' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);

    try {
      const flowRes = await client.callTool({
        name: 'audit_flow',
        arguments: {
          projectRoot,
          staticDir: '.',
          route: '/',
          userGoal: 'Verify pricing copy and modal dismissal',
          steps: [{ action: 'openModal', selector: '#open-btn' }],
          includeMobile: false,
        },
      });
      expect(flowRes.isError).not.toBe(true);
      const parsed = parseToolTextJson<{
        schemaVersion: string;
        summary: { caughtBeyondStaticScannersCount: number };
        findings: Array<{
          ruleId: string;
          sourceLocation?: { filePath: string; line: number };
          wcagCriterion?: { id: string };
        }>;
        a11yTreeSnapshots: unknown[];
      }>(flowRes as { content?: Array<{ type: string; text?: string }> });

      expect(parsed.schemaVersion).toBe('2.0');
      expect(parsed.summary.caughtBeyondStaticScannersCount).toBeGreaterThanOrEqual(2);
      expect(parsed.a11yTreeSnapshots.length).toBeGreaterThanOrEqual(1);
      expect(parsed.findings.some((f) => f.ruleId === 'modal_escape_broken')).toBe(true);
      expect(
        parsed.findings.some((f) => f.sourceLocation?.filePath === 'index.html'),
      ).toBe(true);
    } finally {
      await Promise.all([client.close(), server.close(), engine.adapters.disposeAll()]);
    }
  }, 30_000);
});
