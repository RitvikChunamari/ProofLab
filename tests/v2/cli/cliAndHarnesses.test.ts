import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ProofLabEngine,
  type AdapterAuditOutput,
  type AdapterAuditRequest,
  type TargetPlatformAdapter,
} from '@prooflab/core';
import {
  OPENCODE_SCHEMA_URL,
  runCli,
  startDashboardServer,
  type DashboardAuditsPayload,
  type InitAgentResult,
} from '@prooflab/cli';

const tempDirs: string[] = [];

async function makeTempDir(
  prefix: string,
  files: Record<string, string | Buffer> = {},
): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
  return dir;
}

function createFakeCliAdapter(): {
  adapter: TargetPlatformAdapter;
  setFixed: (fixed: boolean) => void;
} {
  let fixed = false;
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);

  const adapter: TargetPlatformAdapter = {
    id: 'fake-cli-playwright',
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
      const screenshotPath = path.join(request.artifactDir, 'desktop-1440.png');
      await fs.writeFile(screenshotPath, pngHeader);

      return {
        resolvedOrigin: request.targetUrl ?? 'http://127.0.0.1:4173',
        routesAudited: request.spec.routes,
        automatedTaskChecks: [],
        accessibilityViolations: fixed
          ? []
          : [
              {
                id: 'a11y-label-1',
                ruleId: 'label',
                impact: 'critical',
                wcagTags: ['wcag2a', 'wcag131'],
                description: 'Form elements must have labels',
                help: 'Form elements must have labels',
                route: '/',
                viewport: 'desktop-1440',
                selectors: ['input#email'],
                htmlSnippets: ['<input id="email" type="email">'],
                screenshotPath,
              },
            ],
        performanceMeasurements: [
          {
            route: '/',
            viewport: 'desktop-1440',
            kind: 'lab',
            environment: 'fake-chromium',
            lcpMs: fixed ? 190 : 240,
            cls: 0.002,
            inpMs: 28,
            domContentLoadedMs: 88,
            transferBytes: 18400,
            externalRequestCount: 0,
          },
        ],
        heuristicObservations: fixed
          ? []
          : [
              {
                id: 'heur-tap-1',
                ruleId: 'touch-target-size',
                severity: 'moderate',
                title: 'Small tap target on mobile-375',
                route: '/',
                viewport: 'mobile-375',
                selector: 'button.close-icon',
                measuredValue: '20x20px',
                description: 'Interactive control is smaller than 24x24px.',
                userImpact: 'Mobile users may mis-tap the close button.',
                suggestedFix: 'Increase button minimum width and height to at least 44x44px.',
                screenshotPath,
              },
            ],
        artifacts: [
          {
            id: `shot-${request.runId}`,
            kind: 'screenshot',
            label: 'initial',
            route: '/',
            viewport: 'desktop-1440',
            path: screenshotPath,
            createdAtIso: new Date().toISOString(),
          },
        ],
        browserName: 'chromium-fake',
      };
    },
    async dispose() {
      // no-op
    },
  };

  return {
    adapter,
    setFixed(v: boolean) {
      fixed = v;
    },
  };
}

async function execCliJson<T>(
  argv: string[],
  deps: { engine?: ProofLabEngine; cwd?: string; homeDir?: string } = {},
): Promise<{ exitCode: number; data?: T; stdout: string; stderr: string }> {
  let stdout = '';
  let stderr = '';
  const exitCode = await runCli(argv, {
    ...deps,
    stdout: (s) => {
      stdout += s;
    },
    stderr: (s) => {
      stderr += s;
    },
  });
  return {
    exitCode,
    data: exitCode === 0 && stdout.trim() ? (JSON.parse(stdout) as T) : undefined,
    stdout,
    stderr,
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('@prooflab/cli JSON parity across inspect -> spec -> audit -> findings -> compare -> export (Example F)', () => {
  it('executes the complete Example F workflow purely via CLI --json commands', async () => {
    const projectRoot = await makeTempDir('prooflab-cli-project-', {
      'package.json': JSON.stringify({
        name: 'example-f-webapp',
        scripts: { dev: 'vite' },
        dependencies: { react: '^19.0.0' },
      }),
      'index.html': '<!doctype html><html><body><main><h1>Example F</h1></main></body></html>',
    });

    const fake = createFakeCliAdapter();
    const engine = new ProofLabEngine([fake.adapter]);

    // 1. inspect
    const inspect = await execCliJson<{ projectName: string; framework: string }>(
      ['inspect', '--project', projectRoot, '--static-dir', '.', '--json'],
      { engine },
    );
    expect(inspect.exitCode).toBe(0);
    expect(inspect.data?.projectName).toBe('example-f-webapp');
    expect(inspect.data?.framework).toBe('react');

    // 2. spec
    const spec = await execCliJson<{ spec: { specId: string }; specPath: string }>(
      [
        'spec',
        '--project',
        projectRoot,
        '--title',
        'Signup Form Audit',
        '--goal',
        'Submit signup form accessibly',
        '--route',
        '/',
        '--static-dir',
        '.',
        '--json',
      ],
      { engine },
    );
    expect(spec.exitCode).toBe(0);
    const specId = spec.data!.spec.specId;
    expect(specId).toMatch(/^spec-/);

    // 3. audit (baseline)
    const baseAudit = await execCliJson<{
      runId: string;
      epistemic: { isHumanUsabilityEvidence: boolean };
      humanUsabilityEvidence: { sessionCount: number };
    }>(['audit', '--project', projectRoot, '--spec', specId, '--json'], {
      engine,
    });
    expect(baseAudit.exitCode).toBe(0);
    expect(baseAudit.data?.epistemic.isHumanUsabilityEvidence).toBe(false);
    expect(baseAudit.data?.humanUsabilityEvidence.sessionCount).toBe(0);
    const baselineRunId = baseAudit.data!.runId;

    // 4. findings
    const findings = await execCliJson<{
      totalCount: number;
      findings: Array<{ ruleId: string; severity: string }>;
    }>(
      [
        'findings',
        '--project',
        projectRoot,
        '--run',
        baselineRunId,
        '--bucket',
        'accessibility_rule_violations',
        '--min-severity',
        'critical',
        '--json',
      ],
      { engine },
    );
    expect(findings.exitCode).toBe(0);
    expect(findings.data?.totalCount).toBe(1);
    expect(findings.data?.findings[0]?.ruleId).toBe('label');

    // 5. audit (candidate after fix) + compare
    fake.setFixed(true);
    const candAudit = await execCliJson<{ runId: string }>(
      ['audit', '--project', projectRoot, '--spec', specId, '--json'],
      { engine },
    );
    expect(candAudit.exitCode).toBe(0);
    const candidateRunId = candAudit.data!.runId;

    const compared = await execCliJson<{
      verdict: string;
      specMatch: boolean;
      resolvedFindings: unknown[];
      newFindings: unknown[];
    }>(
      [
        'compare',
        '--project',
        projectRoot,
        '--baseline',
        baselineRunId,
        '--candidate',
        candidateRunId,
        '--json',
      ],
      { engine },
    );
    expect(compared.exitCode).toBe(0);
    expect(compared.data?.specMatch).toBe(true);
    expect(compared.data?.verdict).toBe('IMPROVED');
    expect(compared.data?.resolvedFindings).toHaveLength(2);
    expect(compared.data?.newFindings).toHaveLength(0);

    // 6. export (json + markdown)
    const exportedJson = await execCliJson<{
      reportPath: string;
      format: string;
      dashboardImportCompatible: boolean;
    }>(
      [
        'export',
        '--project',
        projectRoot,
        '--run',
        candidateRunId,
        '--compare',
        baselineRunId,
        '--format',
        'json',
        '--out',
        '.prooflab/reports/example-f.json',
        '--json',
      ],
      { engine },
    );
    expect(exportedJson.exitCode).toBe(0);
    expect(exportedJson.data?.format).toBe('json');
    expect(exportedJson.data?.dashboardImportCompatible).toBe(true);
    const jsonContent = JSON.parse(
      await fs.readFile(exportedJson.data!.reportPath, 'utf8'),
    ) as { schemaVersion: string; comparison: { verdict: string } };
    expect(jsonContent.schemaVersion).toBe('2.0');
    expect(jsonContent.comparison.verdict).toBe('IMPROVED');
  });
});

describe('@prooflab/cli init-agent harnesses (macOS & Windows) + consent gates', () => {
  it('defaults to dry-run for all 9 harnesses across macOS and Windows without writing files', async () => {
    const projectRoot = await makeTempDir('prooflab-harness-dryrun-');

    const macRes = await execCliJson<InitAgentResult>([
      'init-agent',
      'all',
      '--scope',
      'user',
      '--os',
      'macos',
      '--project',
      projectRoot,
      '--json',
    ]);
    expect(macRes.exitCode).toBe(0);
    expect(macRes.data?.dryRun).toBe(true);
    expect(macRes.data?.wroteFiles).toEqual([]);
    expect(macRes.data?.plans).toHaveLength(9);

    const byHarnessMac = new Map(macRes.data!.plans.map((p) => [p.harness, p]));
    expect(byHarnessMac.get('codex')?.macosPath).toBe('~/.codex/config.toml');
    expect(byHarnessMac.get('codex')?.windowsPath).toBe('%USERPROFILE%\\.codex\\config.toml');
    expect(byHarnessMac.get('codex')?.mergedContent).toContain('[mcp_servers.prooflab]');
    expect(byHarnessMac.get('codex')?.mergedContent).toContain('tool_timeout_sec = 120');

    expect(byHarnessMac.get('claude')?.macosPath).toBe('~/.claude.json');
    expect(byHarnessMac.get('claude')?.cliAlternative).toContain('claude mcp add');

    expect(byHarnessMac.get('antigravity')?.macosPath).toBe(
      '~/.gemini/config/mcp_config.json',
    );
    expect(byHarnessMac.get('antigravity')?.windowsPath).toBe(
      '%USERPROFILE%\\.gemini\\config\\mcp_config.json',
    );

    expect(byHarnessMac.get('opencode')?.macosPath).toBe(
      '~/.config/opencode/opencode.json',
    );
    expect(byHarnessMac.get('opencode')?.windowsPath).toBe(
      '%USERPROFILE%\\.config\\opencode\\opencode.json',
    );

    // Windows preview check
    const winRes = await execCliJson<InitAgentResult>([
      'init-agent',
      'all',
      '--scope',
      'user',
      '--os',
      'windows',
      '--project',
      projectRoot,
      '--json',
    ]);
    expect(winRes.exitCode).toBe(0);
    expect(winRes.data?.dryRun).toBe(true);
    const byHarnessWin = new Map(winRes.data!.plans.map((p) => [p.harness, p]));
    expect(byHarnessWin.get('codex')?.configPath).toBe('%USERPROFILE%\\.codex\\config.toml');
    expect(byHarnessWin.get('claude')?.configPath).toBe('%USERPROFILE%\\.claude.json');
    expect(byHarnessWin.get('antigravity')?.configPath).toBe(
      '%USERPROFILE%\\.gemini\\config\\mcp_config.json',
    );
    expect(byHarnessWin.get('opencode')?.configPath).toBe(
      '%USERPROFILE%\\.config\\opencode\\opencode.json',
    );

    // Ensure nothing was written to projectRoot
    const entries = await fs.readdir(projectRoot);
    expect(entries).toEqual([]);
  });

  it('merges non-destructively into existing project configs without clobbering existing MCP servers', async () => {
    const projectRoot = await makeTempDir('prooflab-harness-merge-', {
      '.codex/config.toml': [
        'model = "gpt-5"',
        '',
        '[mcp_servers.existing_tool]',
        'command = "node"',
        'args = ["existing.js"]',
        '',
      ].join('\n'),
      '.mcp.json': JSON.stringify(
        {
          mcpServers: {
            existing_claude: { type: 'stdio', command: 'node', args: ['a.js'], env: {} },
          },
        },
        null,
        2,
      ),
      '.agents/mcp_config.json': JSON.stringify(
        {
          mcpServers: {
            existing_ag: { command: 'node', args: ['b.js'] },
          },
        },
        null,
        2,
      ),
      'opencode.json': JSON.stringify(
        {
          theme: 'dark',
          mcp: {
            existing_oc: {
              type: 'local',
              command: ['node', 'c.js'],
              enabled: true,
              environment: {},
            },
          },
        },
        null,
        2,
      ),
    });

    const writeRes = await execCliJson<InitAgentResult>([
      'init-agent',
      'all',
      '--scope',
      'project',
      '--write',
      '--project',
      projectRoot,
      '--json',
    ]);
    expect(writeRes.exitCode).toBe(0);
    expect(writeRes.data?.dryRun).toBe(false);
    expect(writeRes.data?.wroteFiles).toHaveLength(9);

    // Verify Codex TOML preserved existing server and model
    const codexToml = await fs.readFile(path.join(projectRoot, '.codex', 'config.toml'), 'utf8');
    expect(codexToml).toContain('model = "gpt-5"');
    expect(codexToml).toContain('[mcp_servers.existing_tool]');
    expect(codexToml).toContain('[mcp_servers.prooflab]');
    expect(codexToml).toContain('tool_timeout_sec = 120');

    // Verify Claude .mcp.json preserved existing_claude
    const claudeJson = JSON.parse(
      await fs.readFile(path.join(projectRoot, '.mcp.json'), 'utf8'),
    ) as { mcpServers: Record<string, { type: string; command: string; args: string[]; env: Record<string, string> }> };
    expect(claudeJson.mcpServers.existing_claude).toBeDefined();
    expect(claudeJson.mcpServers.prooflab.type).toBe('stdio');
    expect(claudeJson.mcpServers.prooflab.env).toEqual({});

    // Verify Antigravity .agents/mcp_config.json preserved existing_ag
    const agJson = JSON.parse(
      await fs.readFile(path.join(projectRoot, '.agents', 'mcp_config.json'), 'utf8'),
    ) as { mcpServers: Record<string, { command: string; args: string[] }> };
    expect(agJson.mcpServers.existing_ag).toBeDefined();
    expect(agJson.mcpServers.prooflab.command).toBe('npx');

    // Verify OpenCode opencode.json exact official format + preserved existing_oc & theme
    const ocJson = JSON.parse(
      await fs.readFile(path.join(projectRoot, 'opencode.json'), 'utf8'),
    ) as {
      $schema: string;
      theme: string;
      mcp: Record<
        string,
        { type: string; command: string[]; enabled: boolean; environment: Record<string, string> }
      >;
    };
    expect(ocJson.$schema).toBe(OPENCODE_SCHEMA_URL);
    expect(ocJson.theme).toBe('dark');
    expect(ocJson.mcp.existing_oc).toBeDefined();
    expect(ocJson.mcp.prooflab.type).toBe('local');
    expect(Array.isArray(ocJson.mcp.prooflab.command)).toBe(true);
    expect(ocJson.mcp.prooflab.command).toEqual(['npx', '-y', '@prooflab/mcp']);
    expect(ocJson.mcp.prooflab.enabled).toBe(true);
    expect(ocJson.mcp.prooflab.environment).toEqual({});

    // Verify Antigravity remote serverUrl mode
    const remoteRes = await execCliJson<InitAgentResult>([
      'init-agent',
      'antigravity',
      '--scope',
      'project',
      '--remote-url',
      'http://127.0.0.1:4179/mcp',
      '--project',
      projectRoot,
      '--json',
    ]);
    expect(remoteRes.exitCode).toBe(0);
    const remoteParsed = JSON.parse(remoteRes.data!.plans[0].snippet) as {
      mcpServers: { prooflab: { serverUrl: string } };
    };
    expect(remoteParsed.mcpServers.prooflab.serverUrl).toBe('http://127.0.0.1:4179/mcp');
  });

  it('REFUSES --scope user --write without --confirm-user-scope and writes safely when confirmed', async () => {
    const projectRoot = await makeTempDir('prooflab-user-scope-proj-');
    const fakeHome = await makeTempDir('prooflab-user-scope-home-');

    const refused = await execCliJson(
      ['init-agent', 'codex', '--scope', 'user', '--write', '--project', projectRoot, '--json'],
      { homeDir: fakeHome },
    );
    expect(refused.exitCode).toBe(1);
    const errBody = JSON.parse(refused.stderr) as { error: { code: string } };
    expect(errBody.error.code).toBe('TARGET_BLOCKED_BY_POLICY');
    await expect(
      fs.access(path.join(fakeHome, '.codex', 'config.toml')),
    ).rejects.toThrow();

    // Confirmed write into isolated fakeHome succeeds
    const confirmed = await execCliJson<InitAgentResult>(
      [
        'init-agent',
        'codex',
        '--scope',
        'user',
        '--write',
        '--confirm-user-scope',
        '--project',
        projectRoot,
        '--json',
      ],
      { homeDir: fakeHome },
    );
    expect(confirmed.exitCode).toBe(0);
    expect(confirmed.data?.dryRun).toBe(false);
    const written = await fs.readFile(path.join(fakeHome, '.codex', 'config.toml'), 'utf8');
    expect(written).toContain('[mcp_servers.prooflab]');
  });

  it('runs scripts/setup-agent.mjs in dry-run mode and blocks unconfirmed user-scope writes', () => {
    const scriptPath = path.resolve(process.cwd(), 'scripts', 'setup-agent.mjs');

    const dryRun = spawnSync(
      process.execPath,
      [scriptPath, 'opencode', '--scope', 'project', '--os', 'windows', '--json'],
      { encoding: 'utf8' },
    );
    expect(dryRun.status).toBe(0);
    const parsed = JSON.parse(dryRun.stdout) as InitAgentResult;
    expect(parsed.dryRun).toBe(true);
    expect(parsed.plans[0]?.harness).toBe('opencode');

    const refused = spawnSync(
      process.execPath,
      [scriptPath, 'codex', '--scope', 'user', '--write', '--json'],
      { encoding: 'utf8' },
    );
    expect(refused.status).toBe(1);
    const err = JSON.parse(refused.stderr) as { error: { code: string } };
    expect(err.error.code).toBe('TARGET_BLOCKED_BY_POLICY');
  });
});

describe('@prooflab/cli dashboardServer API, artifact path jail, and SPA fallback', () => {
  it('serves /api/prooflab/audits, path-jailed PNG artifacts, rejects traversal, and falls back to SPA index.html', async () => {
    const projectRoot = await makeTempDir('prooflab-dashboard-proj-', {
      'package.json': JSON.stringify({ name: 'dash-demo' }),
      'index.html': '<!doctype html><html><body><h1>Demo</h1></body></html>',
      'secret.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]),
    });
    const distDir = await makeTempDir('prooflab-dashboard-dist-', {
      'index.html': '<!doctype html><html><body><div id="root">ProofLab SPA</div></body></html>',
      'assets/app.js': 'console.log("ok");',
    });

    // Generate two runs under projectRoot/.prooflab/runs/
    const fake = createFakeCliAdapter();
    const engine = new ProofLabEngine([fake.adapter]);
    const spec = await engine.createTestSpec({
      projectRoot,
      specId: 'spec-dash',
      title: 'Dashboard Test',
      staticDir: '.',
      userGoals: ['Verify dashboard rendering'],
    });
    const run1 = await engine.runUxAudit({ projectRoot, specId: spec.spec.specId });
    await new Promise((r) => setTimeout(r, 15));
    fake.setFixed(true);
    const run2 = await engine.runUxAudit({ projectRoot, specId: spec.spec.specId });

    // Refuse non-loopback dashboard bind
    await expect(
      startDashboardServer({ projectRoot, distDir, host: '0.0.0.0', port: 0 }),
    ).rejects.toThrow();

    const server = await startDashboardServer({
      projectRoot,
      distDir,
      host: '127.0.0.1',
      port: 0,
    });

    try {
      // 1. /api/prooflab/audits
      const auditsRes = await fetch(`${server.url}/api/prooflab/audits`);
      expect(auditsRes.status).toBe(200);
      const payload = (await auditsRes.json()) as DashboardAuditsPayload;
      expect(payload.schemaVersion).toBe('2.0');
      expect(payload.projectName).toBe('dash-demo');
      expect(payload.runs).toHaveLength(2);
      expect(payload.runs[0]?.run.runId).toBe(run2.runId);
      expect(payload.runs[1]?.run.runId).toBe(run1.runId);
      expect(payload.latestComparison?.verdict).toBe('IMPROVED');

      // 2. Valid PNG artifact
      const pngRes = await fetch(
        `${server.url}/api/prooflab/artifacts/${run1.runId}/desktop-1440.png`,
      );
      expect(pngRes.status).toBe(200);
      expect(pngRes.headers.get('content-type')).toBe('image/png');
      const bytes = new Uint8Array(await pngRes.arrayBuffer());
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);

      // 3. Path traversal & non-PNG rejection
      const traversal1 = await fetch(
        `${server.url}/api/prooflab/artifacts/..%2F..%2F/secret.png`,
      );
      expect([400, 403]).toContain(traversal1.status);

      const traversal2 = await fetch(
        `${server.url}/api/prooflab/artifacts/${run1.runId}/..%2F..%2F..%2Fsecret.png`,
      );
      expect([400, 403]).toContain(traversal2.status);

      const nonPng = await fetch(
        `${server.url}/api/prooflab/artifacts/${run1.runId}/run.json`,
      );
      expect([400, 403]).toContain(nonPng.status);

      // 4. SPA fallback routes
      for (const spaPath of ['/', '/audits', '/results', '/presentation']) {
        const spaRes = await fetch(`${server.url}${spaPath}`);
        expect(spaRes.status).toBe(200);
        const html = await spaRes.text();
        expect(html).toContain('ProofLab SPA');
      }

      // 5. Static asset serving
      const jsRes = await fetch(`${server.url}/assets/app.js`);
      expect(jsRes.status).toBe(200);
      expect(await jsRes.text()).toContain('console.log("ok")');
    } finally {
      await server.close();
    }
  });
});
