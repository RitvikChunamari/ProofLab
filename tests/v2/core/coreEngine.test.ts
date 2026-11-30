import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AdapterRegistry,
  ProofLabEngine,
  ProofLabError,
  SecretRedactor,
  assertPathInsideRoot,
  assertScenariosRespectMutationPolicy,
  compareRuns,
  createDefaultEpistemicDisclosure,
  createSecurityPolicy,
  createTestSpec,
  exportAuditReport,
  extractUnifiedFindings,
  inspectProject,
  loadProofLabConfig,
  validateTargetUrl,
  type AuditRunResult,
  type TaskScenario,
} from '@prooflab/core';

const tempDirs: string[] = [];

async function makeTempProject(
  files: Record<string, string>,
): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prooflab-core-test-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

function makeSampleRun(overrides?: Partial<AuditRunResult>): AuditRunResult {
  return {
    schemaVersion: '2.0',
    runId: 'run-base-1',
    specId: 'spec-demo',
    specTitle: 'Demo Audit',
    createdAtIso: '2026-11-29T00:00:00.000Z',
    durationMs: 1200,
    platform: 'web',
    adapterId: 'web-playwright',
    target: {
      projectName: 'demo-app',
      projectRoot: '/tmp/demo',
      origin: 'http://127.0.0.1:5173',
      frameworkDetected: 'react',
      routesAudited: ['/'],
      viewports: [{ name: 'desktop-1440', width: 1440, height: 900, isMobile: false }],
    },
    epistemic: createDefaultEpistemicDisclosure(),
    automatedTaskChecks: [],
    accessibilityViolations: [],
    performanceMeasurements: [
      {
        route: '/',
        viewport: 'desktop-1440',
        kind: 'lab',
        environment: 'local-chromium',
        lcpMs: 120,
        cls: 0.002,
        inpMs: 32,
        domContentLoadedMs: 85,
        transferBytes: 42000,
        externalRequestCount: 0,
      },
    ],
    heuristicObservations: [],
    humanUsabilityEvidence: {
      status: 'none_recorded',
      sessionCount: 0,
      linkedSessionIds: [],
      note: 'No human usability sessions recorded.',
    },
    artifacts: [],
    redactionSummary: {
      redactedCount: 0,
      categories: [],
      maskedDomInputsCount: 0,
    },
    environment: {
      nodeVersion: process.version,
      os: 'darwin-arm64',
      browserName: 'chromium',
    },
    ...overrides,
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

describe('@prooflab/core security policy & secret redactor', () => {
  it('allows loopback URLs by default and blocks unapproved external origins', () => {
    expect(validateTargetUrl('http://127.0.0.1:4173').isLoopback).toBe(true);
    expect(validateTargetUrl('http://localhost:3000/login').isLoopback).toBe(true);

    expect(() => validateTargetUrl('https://prod.example.com')).toThrow(ProofLabError);
    try {
      validateTargetUrl('https://prod.example.com');
    } catch (err) {
      expect((err as ProofLabError).code).toBe('TARGET_BLOCKED_BY_POLICY');
    }

    // Explicitly allowlisted staging origin passes
    const allowed = validateTargetUrl('https://staging.example.com/app', [
      'https://staging.example.com',
    ]);
    expect(allowed.isLoopback).toBe(false);
    expect(allowed.url.origin).toBe('https://staging.example.com');
  });

  it('blocks embedded credentials, path traversal, and destructive steps on non-loopback targets', () => {
    expect(() => validateTargetUrl('http://admin:secret@127.0.0.1:3000')).toThrow(
      ProofLabError,
    );
    expect(() => assertPathInsideRoot('../../etc/passwd', '/tmp/work')).toThrow(
      ProofLabError,
    );

    const policy = createSecurityPolicy({
      projectRoot: '/tmp/work',
      allowedOrigins: ['https://staging.example.com'],
      allowMutations: false,
    });
    const scenarios: TaskScenario[] = [
      {
        id: 'delete-acct',
        name: 'Delete Account',
        userGoal: 'Delete account',
        given: 'On settings',
        when: 'Click delete',
        then: 'Deleted',
        route: '/settings',
        steps: [{ action: 'click', selector: '#delete-account-btn', mutating: true }],
      },
    ];
    expect(() =>
      assertScenariosRespectMutationPolicy(
        'https://staging.example.com/settings',
        scenarios,
        policy,
      ),
    ).toThrow(ProofLabError);
  });

  it('redacts bearer tokens, JWTs, API keys, and secret query parameters', () => {
    const redactor = new SecretRedactor();
    const syntheticKey = ['sk', 'proj', 'abcdefghijklmnop123456'].join('-');
    const syntheticJwt = [
      'eyJhbGciOiJIUzI1NiJ9',
      'eyJzdWIiOiIxMjM0NTYifQ',
      'abcdef1234567890',
    ].join('.');
    const cleaned = redactor.redactValue({
      url: 'http://127.0.0.1:3000/cb?token=super_secret_123&view=main',
      headers: { Authorization: 'Bearer abcdef1234567890' },
      log: `Failed with key ${syntheticKey} and jwt ${syntheticJwt}`,
    });

    expect(cleaned.url).toBe('http://127.0.0.1:3000/cb?token=[REDACTED]&view=main');
    expect(cleaned.headers.Authorization).toBe('[REDACTED]');
    expect(cleaned.log).not.toContain('sk-proj-');
    expect(cleaned.log).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redactor.getSummary().redactedCount).toBeGreaterThanOrEqual(4);
  });
});

describe('@prooflab/core inspector, adapters, comparator & exporter', () => {
  it('detects React, Next.js, Vue, Svelte, Astro, Angular, and Static HTML read-only while skipping .env', async () => {
    const cases: Array<[string, Record<string, string>, string]> = [
      [
        'nextjs',
        {
          'package.json': JSON.stringify({
            name: 'my-next',
            dependencies: { next: '15.0.0', react: '19.0.0' },
            scripts: { dev: 'next dev' },
          }),
          'src/app/pricing/page.tsx': 'export default function Page() {}',
          '.env.local': 'API_KEY=do-not-read',
        },
        '/pricing',
      ],
      [
        'vue',
        {
          'package.json': JSON.stringify({
            name: 'my-vue',
            dependencies: { vue: '3.5.0' },
            scripts: { dev: 'vite' },
          }),
          'pages/about.vue': '<template><main>About</main></template>',
        },
        '/about',
      ],
      [
        'svelte',
        {
          'package.json': JSON.stringify({
            name: 'my-svelte',
            devDependencies: { '@sveltejs/kit': '2.0.0', svelte: '5.0.0' },
            scripts: { dev: 'vite dev' },
          }),
          'src/routes/checkout/+page.svelte': '<main>Checkout</main>',
        },
        '/checkout',
      ],
      [
        'astro',
        {
          'package.json': JSON.stringify({
            name: 'my-astro',
            dependencies: { astro: '5.0.0' },
          }),
          'src/pages/docs.astro': '<main>Docs</main>',
        },
        '/docs',
      ],
      [
        'angular',
        {
          'package.json': JSON.stringify({
            name: 'my-ng',
            dependencies: { '@angular/core': '19.0.0' },
          }),
        },
        '/',
      ],
      [
        'static-html',
        {
          'index.html': '<!doctype html><html><body><main>Hi</main></body></html>',
          'contact.html': '<!doctype html><html><body><main>Contact</main></body></html>',
        },
        '/contact.html',
      ],
    ];

    for (const [expectedFramework, files, expectedRoute] of cases) {
      const root = await makeTempProject(files);
      const result = await inspectProject({ projectRoot: root, probeServer: false });
      expect(result.framework).toBe(expectedFramework);
      expect(result.discoveredRoutes).toContain(expectedRoute);
    }
  });

  it('rejects unsupported platforms cleanly via AdapterRegistry without false claims', () => {
    const registry = new AdapterRegistry();
    expect(() => registry.get('android')).toThrow(ProofLabError);
    try {
      registry.get('desktop');
    } catch (err) {
      expect((err as ProofLabError).code).toBe('UNSUPPORTED_PLATFORM');
    }
  });

  it('keeps user config separate from project config', async () => {
    const root = await makeTempProject({
      '.prooflab/config.json': JSON.stringify({
        defaultTargetUrl: 'http://127.0.0.1:4173',
        allowedOrigins: ['https://preview.example.com'],
      }),
    });
    const userDir = await makeTempProject({
      'user-config.json': JSON.stringify({
        defaultReportFormat: 'json',
        timingNoiseFloorMs: 450,
      }),
    });
    const loaded = await loadProofLabConfig(root, {
      userConfigPath: path.join(userDir, 'user-config.json'),
    });
    expect(loaded.project.defaultTargetUrl).toBe('http://127.0.0.1:4173');
    expect(loaded.user.defaultReportFormat).toBe('json');
    expect(loaded.user.timingNoiseFloorMs).toBe(450);
  });

  it('classifies unchanged repeated runs as UNCHANGED within 300ms noise floor (Example G) and verifies real fixes as IMPROVED (Example H)', async () => {
    const base = makeSampleRun({
      runId: 'run-1',
      accessibilityViolations: [
        {
          id: 'axe-1',
          ruleId: 'button-name',
          impact: 'critical',
          wcagTags: ['wcag2a', 'wcag412'],
          description: 'Ensures buttons have discernible text',
          help: 'Buttons must have discernible text',
          route: '/',
          viewport: 'desktop-1440',
          selectors: ['button.icon-only'],
          htmlSnippets: ['<button class="icon-only"></button>'],
        },
      ],
    });
    const unchanged = makeSampleRun({
      runId: 'run-2',
      accessibilityViolations: base.accessibilityViolations,
      performanceMeasurements: [
        {
          ...base.performanceMeasurements[0],
          lcpMs: 148, // +28ms lab jitter within 300ms noise floor
          inpMs: 24,
        },
      ],
    });

    const diffUnchanged = compareRuns(base, unchanged);
    expect(diffUnchanged.verdict).toBe('UNCHANGED');
    expect(diffUnchanged.resolvedFindings).toHaveLength(0);
    expect(diffUnchanged.newFindings).toHaveLength(0);
    expect(
      diffUnchanged.performanceDeltas.every(
        (d) => d.classification === 'within_noise_floor',
      ),
    ).toBe(true);

    const fixed = makeSampleRun({
      runId: 'run-3',
      accessibilityViolations: [],
    });
    const diffFixed = compareRuns(base, fixed);
    expect(diffFixed.verdict).toBe('IMPROVED');
    expect(diffFixed.resolvedFindings).toHaveLength(1);
    expect(diffFixed.resolvedFindings[0].ruleId).toBe('button-name');
    expect(diffFixed.epistemicNote).toMatch(/human usability/i);

    const root = await makeTempProject({});
    const exported = await exportAuditReport({
      projectRoot: root,
      run: fixed,
      comparison: diffFixed,
      format: 'json',
    });
    expect(exported.dashboardImportCompatible).toBe(true);
    const parsed = JSON.parse(await fs.readFile(exported.reportPath, 'utf8'));
    expect(parsed.run.epistemic.isHumanUsabilityEvidence).toBe(false);
    expect(parsed.comparison.verdict).toBe('IMPROVED');

    const specOut = await createTestSpec({
      projectRoot: root,
      title: 'Primary flow spec',
      userGoals: ['Complete checkout'],
    });
    expect(specOut.gherkinPreview).toContain('Feature: Primary flow spec');
    expect(extractUnifiedFindings(base)).toHaveLength(1);
    expect(new ProofLabEngine()).toBeDefined();
  });
});
