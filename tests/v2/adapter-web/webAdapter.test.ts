import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEWPORTS,
  ProofLabEngine,
  ProofLabError,
  type TaskScenario,
} from '@prooflab/core';
import {
  createWebPlaywrightAdapter,
  startEphemeralStaticServer,
} from '@prooflab/adapter-web';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURES_ROOT = path.resolve(__dirname, '../../fixtures/apps');

const tempDirs: string[] = [];

async function copyFixtureToTemp(fixtureName: string): Promise<string> {
  const src = path.join(FIXTURES_ROOT, fixtureName);
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), `prooflab-web-${fixtureName}-`),
  );
  tempDirs.push(tmpDir);
  await fs.cp(src, tmpDir, { recursive: true });
  return tmpDir;
}

async function createInlineTempSite(
  files: Record<string, string>,
): Promise<string> {
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'prooflab-web-inline-'),
  );
  tempDirs.push(tmpDir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(tmpDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return tmpDir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('startEphemeralStaticServer', () => {
  it('binds strictly to 127.0.0.1, serves static MIME types, enforces read-only methods, and blocks traversal', async () => {
    const dir = await createInlineTempSite({
      'index.html': '<!doctype html><html><body><h1>Home</h1></body></html>',
      'app.js': 'export const ok = true;',
      'styles.css': 'body { color: #111; }',
      'data.json': '{"ok":true}',
      'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    });

    const server = await startEphemeralStaticServer(dir);
    try {
      expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

      const indexRes = await fetch(`${server.origin}/`);
      expect(indexRes.status).toBe(200);
      expect(indexRes.headers.get('content-type')).toContain('text/html');
      expect(await indexRes.text()).toContain('<h1>Home</h1>');

      const jsRes = await fetch(`${server.origin}/app.js`);
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers.get('content-type')).toContain('application/javascript');

      const cssRes = await fetch(`${server.origin}/styles.css`);
      expect(cssRes.status).toBe(200);
      expect(cssRes.headers.get('content-type')).toContain('text/css');

      const jsonRes = await fetch(`${server.origin}/data.json`);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.headers.get('content-type')).toContain('application/json');

      const svgRes = await fetch(`${server.origin}/icon.svg`);
      expect(svgRes.status).toBe(200);
      expect(svgRes.headers.get('content-type')).toContain('image/svg+xml');

      const headRes = await fetch(`${server.origin}/`, { method: 'HEAD' });
      expect(headRes.status).toBe(200);
      expect(await headRes.text()).toBe('');

      const postRes = await fetch(`${server.origin}/`, { method: 'POST' });
      expect(postRes.status).toBe(405);

      const rawHttpStatus = (origin: string, rawPath: string): Promise<number> =>
        new Promise((resolve, reject) => {
          const parsed = new URL(origin);
          const req = http.request(
            {
              hostname: parsed.hostname,
              port: Number(parsed.port),
              path: rawPath,
              method: 'GET',
            },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            },
          );
          req.on('error', reject);
          req.end();
        });

      expect(await rawHttpStatus(server.origin, '/../package.json')).toBe(403);
      expect(await rawHttpStatus(server.origin, '/%2e%2e/package.json')).toBe(403);

      const missingRes = await fetch(`${server.origin}/does-not-exist.html`);
      expect(missingRes.status).toBe(404);
    } finally {
      await server.close();
    }
  });
});

describe('@prooflab/adapter-web Playwright integration tests', () => {
  it('Example A (React working flow): passes task, 0 critical/serious axe violations, 0 overflow, honest epistemic disclosure & optional Lighthouse note', async () => {
    const projectRoot = await copyFixtureToTemp('react-working');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    const orderScenario: TaskScenario = {
      id: 'react-search-and-order',
      name: 'Search catalog and place order',
      userGoal: 'Find a notebook and confirm an order using keyboard activation',
      given: 'User is on the storefront catalog page',
      when: 'User searches for "Notebook" and places an order',
      then: 'Order confirmation banner becomes visible with item details',
      route: '/',
      viewport: 'desktop-1440',
      steps: [
        { action: 'fill', selector: '#order-search', value: 'Notebook' },
        { action: 'click', selector: '#search-btn' },
        { action: 'expectText', selector: '#catalog-results', contains: 'Field Grid Notebook' },
        {
          action: 'click',
          selector: '#place-order-btn',
          inputMethod: 'keyboard',
          description: 'Activate Place Order button via keyboard Enter',
        },
        { action: 'expectVisible', selector: '#order-confirmation' },
        {
          action: 'expectText',
          selector: '#order-confirmation',
          contains: 'Order confirmed: Field Grid Notebook',
        },
      ],
    };

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        includeLighthouse: true,
        inlineSpec: {
          title: 'Example A — React Working Catalog Flow',
          userGoals: ['Search catalog and place an order cleanly'],
          routes: ['/'],
          viewports: [
            DEFAULT_VIEWPORTS[0]!, // desktop-1440
            DEFAULT_VIEWPORTS[2]!, // mobile-375
            DEFAULT_VIEWPORTS[3]!, // mobile-320
          ],
          scenarios: [orderScenario],
          checks: {
            accessibility: true,
            responsive: true,
            keyboard: true,
            reducedMotion: true,
            performance: true,
            includeLighthouse: true,
            screenshots: true,
          },
        },
      });

      expect(run.adapterId).toBe('web-playwright');
      expect(run.target.frameworkDetected).toBe('react');
      expect(run.epistemic.isHumanUsabilityEvidence).toBe(false);
      expect(run.humanUsabilityEvidence.sessionCount).toBe(0);

      // Task passes cleanly
      expect(run.automatedTaskChecks).toHaveLength(1);
      expect(run.automatedTaskChecks[0]?.status).toBe('passed');
      expect(run.automatedTaskChecks[0]?.consoleErrors).toEqual([]);
      expect(run.automatedTaskChecks[0]?.networkErrors).toEqual([]);

      // Zero critical or serious axe violations
      const blockingAxe = run.accessibilityViolations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(blockingAxe).toEqual([]);

      // Zero horizontal overflow or heuristic defects
      const overflowFindings = run.heuristicObservations.filter(
        (h) => h.ruleId === 'horizontal_overflow',
      );
      expect(overflowFindings).toEqual([]);
      expect(
        run.heuristicObservations.filter(
          (h) =>
            h.ruleId === 'missing_accessible_name' ||
            h.ruleId === 'missing_focus_indicator' ||
            h.ruleId === 'small_tap_target' ||
            h.ruleId === 'reduced_motion_infinite_animation',
        ),
      ).toEqual([]);

      // Real lab performance sample captured with honest optional Lighthouse handling
      expect(run.performanceMeasurements).toHaveLength(3);
      for (const sample of run.performanceMeasurements) {
        expect(sample.kind).toBe('lab');
        expect(sample.externalRequestCount).toBe(0);
        expect(sample.domContentLoadedMs).not.toBeNull();
        expect(sample.lighthouse).toBeDefined();
        expect(sample.lighthouse?.performance).toBeNull();
        expect(sample.lighthouse?.note.toLowerCase()).toContain('lighthouse');
      }

      // Screenshots saved on disk
      expect(run.artifacts.length).toBeGreaterThanOrEqual(3);
      for (const artifact of run.artifacts) {
        const stat = await fs.stat(artifact.path);
        expect(stat.size).toBeGreaterThan(0);
      }
    } finally {
      await adapter.dispose();
    }
  });

  it('Example B (Static HTML unlabelled button): detects button-name axe violation, missing_accessible_name heuristic, and writes screenshot to disk', async () => {
    const projectRoot = await copyFixtureToTemp('static-unlabelled');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        inlineSpec: {
          title: 'Example B — Static HTML Unlabelled Icon Button',
          userGoals: ['Save a draft note'],
          routes: ['/'],
          viewports: [DEFAULT_VIEWPORTS[0]!],
          scenarios: [],
        },
      });

      expect(run.target.frameworkDetected).toBe('static-html');

      const buttonNameAxe = run.accessibilityViolations.find(
        (v) => v.ruleId === 'button-name',
      );
      expect(buttonNameAxe).toBeDefined();
      expect(buttonNameAxe?.selectors.some((s) => s.includes('#save-btn'))).toBe(
        true,
      );

      const missingNameHeuristic = run.heuristicObservations.find(
        (h) => h.ruleId === 'missing_accessible_name',
      );
      expect(missingNameHeuristic).toBeDefined();
      expect(missingNameHeuristic?.severity).toBe('critical');
      expect(missingNameHeuristic?.selector).toBe('#save-btn');
      expect(missingNameHeuristic?.screenshotPath).toBeDefined();

      const screenshotStat = await fs.stat(missingNameHeuristic!.screenshotPath!);
      expect(screenshotStat.size).toBeGreaterThan(0);
    } finally {
      await adapter.dispose();
    }
  });

  it('Example C (Vue responsive overflow): desktop 1440px passes with 0 overflow, mobile 375px and 320px detect horizontal_overflow with selector & overflowPx', async () => {
    const projectRoot = await copyFixtureToTemp('responsive-overflow');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        inlineSpec: {
          title: 'Example C — Vue Responsive Table Overflow',
          userGoals: ['Compare subscription plans on desktop and mobile'],
          routes: ['/'],
          viewports: [
            DEFAULT_VIEWPORTS[0]!, // desktop-1440
            DEFAULT_VIEWPORTS[2]!, // mobile-375
            DEFAULT_VIEWPORTS[3]!, // mobile-320
          ],
          scenarios: [],
        },
      });

      expect(run.target.frameworkDetected).toBe('vue');

      const overflowByViewport = new Map(
        run.heuristicObservations
          .filter((h) => h.ruleId === 'horizontal_overflow')
          .map((h) => [h.viewport, h]),
      );

      expect(overflowByViewport.has('desktop-1440')).toBe(false);

      const mobile375 = overflowByViewport.get('mobile-375');
      expect(mobile375).toBeDefined();
      expect(mobile375?.severity).toBe('serious');
      expect(mobile375?.selector).toBe('#pricing-table');
      expect(mobile375?.measuredValue).toMatch(/\d+px overflow/);

      const mobile320 = overflowByViewport.get('mobile-320');
      expect(mobile320).toBeDefined();
      expect(mobile320?.severity).toBe('serious');
      expect(mobile320?.selector).toBe('#pricing-table');
      expect(mobile320?.measuredValue).toMatch(/\d+px overflow/);

      const px375 = Number.parseInt(
        mobile375!.measuredValue!.match(/(\d+)px/)?.[1] ?? '0',
        10,
      );
      const px320 = Number.parseInt(
        mobile320!.measuredValue!.match(/(\d+)px/)?.[1] ?? '0',
        10,
      );
      expect(px375).toBeGreaterThan(100);
      expect(px320).toBeGreaterThan(px375);
    } finally {
      await adapter.dispose();
    }
  });

  it('Example D (Svelte broken multi-step form): fails at Step 2, captures console error, failure screenshot, and dead_interaction_no_feedback heuristic', async () => {
    const projectRoot = await copyFixtureToTemp('broken-multistep-form');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    const wizardScenario: TaskScenario = {
      id: 'svelte-onboarding-wizard',
      name: 'Complete 3-step workspace onboarding wizard',
      userGoal: 'Finish workspace setup across all 3 form steps',
      given: 'User opens the onboarding wizard on Step 1',
      when: 'User completes Step 1 and clicks Continue on Step 2',
      then: 'Step 3 confirmation panel appears',
      route: '/',
      viewport: 'desktop-1440',
      steps: [
        { action: 'fill', selector: '#full-name', value: 'Ada Lovelace' },
        { action: 'click', selector: '#step1-next' },
        { action: 'expectVisible', selector: '#step-2', timeoutMs: 2000 },
        { action: 'fill', selector: '#company-name', value: 'Analytical Labs' },
        {
          action: 'click',
          selector: '#step2-continue',
          description: 'Click Continue on Step 2',
        },
        {
          action: 'expectVisible',
          selector: '#step-3',
          timeoutMs: 1200,
          description: 'Expect Step 3 confirmation to become visible',
        },
      ],
    };

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        inlineSpec: {
          title: 'Example D — Svelte Broken Multi-Step Form',
          userGoals: ['Complete multi-step onboarding form'],
          routes: ['/'],
          viewports: [DEFAULT_VIEWPORTS[0]!],
          scenarios: [wizardScenario],
        },
      });

      expect(run.target.frameworkDetected).toBe('svelte');
      expect(run.automatedTaskChecks).toHaveLength(1);

      const task = run.automatedTaskChecks[0]!;
      expect(task.status).toBe('failed');
      expect(task.stepsCompleted).toBe(5);
      expect(task.failedStepIndex).toBe(5);
      expect(
        task.consoleErrors.some((msg) => msg.includes('validateStep2')),
      ).toBe(true);
      expect(task.screenshotPath).toBeDefined();

      const failureShotStat = await fs.stat(task.screenshotPath!);
      expect(failureShotStat.size).toBeGreaterThan(0);

      const deadClickFinding = run.heuristicObservations.find(
        (h) => h.ruleId === 'dead_interaction_no_feedback',
      );
      expect(deadClickFinding).toBeDefined();
      expect(deadClickFinding?.selector).toBe('#step2-continue');
      expect(deadClickFinding?.screenshotPath).toBe(task.screenshotPath);
    } finally {
      await adapter.dispose();
    }
  });

  it('Example E (Unstarted app at 127.0.0.1:59999): rejects fast with TARGET_UNREACHABLE and actionable hint without hanging', async () => {
    const projectRoot = await copyFixtureToTemp('unstarted-app');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    const startedAt = Date.now();
    try {
      let caughtError: unknown;
      try {
        await engine.runUxAudit({
          projectRoot,
          targetUrl: 'http://127.0.0.1:59999',
          inlineSpec: {
            title: 'Example E — Unstarted Dev Server',
            userGoals: ['Audit local app'],
            targetUrl: 'http://127.0.0.1:59999',
            routes: ['/'],
            viewports: [DEFAULT_VIEWPORTS[0]!],
            scenarios: [],
          },
        });
      } catch (err) {
        caughtError = err;
      }

      const elapsedMs = Date.now() - startedAt;
      expect(elapsedMs).toBeLessThan(5000);
      expect(caughtError).toBeInstanceOf(ProofLabError);
      const proofErr = caughtError as ProofLabError;
      expect(proofErr.code).toBe('TARGET_UNREACHABLE');
      expect(proofErr.hint).toBeTruthy();
      expect(proofErr.hint?.toLowerCase()).toContain('dev server');
    } finally {
      await adapter.dispose();
    }
  });

  it('Secret masking & redaction (secret-form): masks password inputs before screenshots and redacts Bearer token from task logs', async () => {
    const projectRoot = await copyFixtureToTemp('secret-form');
    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    const authScenario: TaskScenario = {
      id: 'secret-form-submit',
      name: 'Submit password session verification',
      userGoal: 'Verify credentials without leaking tokens in audit artifacts',
      given: 'User opens the credentials page',
      when: 'User clicks Verify Session',
      then: 'Status text confirms the check was recorded',
      route: '/',
      viewport: 'desktop-1440',
      steps: [
        { action: 'click', selector: '#submit-auth' },
        {
          action: 'expectText',
          selector: '#auth-status',
          contains: 'Session check recorded',
        },
      ],
    };

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        inlineSpec: {
          title: 'Secret Form Masking & Redaction Test',
          userGoals: ['Protect sensitive inputs and auth tokens in audit output'],
          routes: ['/'],
          viewports: [DEFAULT_VIEWPORTS[0]!],
          scenarios: [authScenario],
        },
      });

      expect(run.automatedTaskChecks).toHaveLength(1);
      const task = run.automatedTaskChecks[0]!;
      expect(task.status).toBe('passed');
      expect(task.consoleErrors.length).toBeGreaterThanOrEqual(1);
      expect(
        task.consoleErrors.some((msg) => msg.includes('Bearer [REDACTED]')),
      ).toBe(true);
      expect(
        task.consoleErrors.some((msg) => msg.includes('tok_1234567890')),
      ).toBe(false);

      expect(run.redactionSummary.maskedDomInputsCount).toBeGreaterThanOrEqual(1);
      expect(run.redactionSummary.redactedCount).toBeGreaterThanOrEqual(1);
      expect(run.redactionSummary.categories).toContain('masked_dom_input');
      expect(run.redactionSummary.categories).toContain('bearer_token');

      const serialized = JSON.stringify(run);
      expect(serialized).not.toContain('tok_1234567890');
      expect(serialized).not.toContain('SuperSecret123');
    } finally {
      await adapter.dispose();
    }
  });

  it('detects missing focus indicator, reduced-motion infinite animation, small mobile tap targets, and auto-dismisses dialogs', async () => {
    const projectRoot = await createInlineTempSite({
      'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Heuristics Edge Case Fixture</title>
    <style>
      body { margin: 0; padding: 16px; background: #fff; color: #111; font-family: sans-serif; }
      #no-focus-btn {
        width: 18px;
        height: 18px;
        padding: 0;
        border: 1px solid #111;
        background: #fff;
        color: #111;
        font-size: 10px;
      }
      #no-focus-btn:focus,
      #no-focus-btn:focus-visible {
        outline: none;
        box-shadow: none;
      }
      @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      #spinner {
        width: 24px;
        height: 24px;
        background: #1d4ed8;
        animation: spin 1s linear infinite;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Edge Case Checks</h1>
      <div id="spinner" aria-hidden="true"></div>
      <button id="no-focus-btn" type="button" aria-label="Compact action">X</button>
      <p id="dialog-result"></p>
    </main>
    <script>
      document.getElementById('no-focus-btn').addEventListener('click', () => {
        window.alert('Unexpected popup that must not hang the runner');
        document.getElementById('dialog-result').textContent = 'Dialog handled';
      });
    </script>
  </body>
</html>`,
    });

    const adapter = createWebPlaywrightAdapter();
    const engine = new ProofLabEngine([adapter]);

    try {
      const run = await engine.runUxAudit({
        projectRoot,
        staticDir: '.',
        inlineSpec: {
          title: 'Keyboard, Reduced Motion, Tap Target, and Dialog Probe',
          userGoals: ['Verify edge-case accessibility and safety probes'],
          routes: ['/'],
          viewports: [DEFAULT_VIEWPORTS[2]!], // mobile-375 (isMobile: true)
          scenarios: [
            {
              id: 'dialog-auto-dismiss',
              name: 'Click button that triggers alert dialog',
              userGoal: 'Ensure unexpected browser alerts never hang execution',
              given: 'Page is open',
              when: 'User clicks compact button',
              then: 'Alert is dismissed automatically and DOM updates',
              route: '/',
              viewport: 'mobile-375',
              steps: [
                { action: 'click', selector: '#no-focus-btn' },
                {
                  action: 'expectText',
                  selector: '#dialog-result',
                  contains: 'Dialog handled',
                },
              ],
            },
          ],
        },
      });

      expect(run.automatedTaskChecks[0]?.status).toBe('passed');

      const rules = new Set(run.heuristicObservations.map((h) => h.ruleId));
      expect(rules.has('missing_focus_indicator')).toBe(true);
      expect(rules.has('reduced_motion_infinite_animation')).toBe(true);
      expect(rules.has('small_tap_target')).toBe(true);

      const tapTarget = run.heuristicObservations.find(
        (h) => h.ruleId === 'small_tap_target',
      );
      expect(tapTarget?.severity).toBe('serious');
      expect(tapTarget?.selector).toBe('#no-focus-btn');
    } finally {
      await adapter.dispose();
    }
  });
});
