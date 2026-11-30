import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SAMPLE_V2_REPORT = {
  schemaVersion: '2.0',
  exportedAtIso: '2026-11-29T07:00:00.000Z',
  run: {
    schemaVersion: '2.0',
    runId: 'run-after-e2e',
    specId: 'spec-static-a11y',
    specTitle: 'Static Accessibility & Responsive Audit',
    createdAtIso: '2026-11-29T07:00:00.000Z',
    durationMs: 1420,
    platform: 'web',
    adapterId: 'web-playwright',
    target: {
      projectName: 'static-unlabelled-demo',
      projectRoot: '/tmp/static-unlabelled-demo',
      origin: 'http://127.0.0.1:51234',
      frameworkDetected: 'static-html',
      routesAudited: ['/'],
      viewports: [
        { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
        { name: 'mobile-375', width: 375, height: 812, isMobile: true },
      ],
    },
    epistemic: {
      isHumanUsabilityEvidence: false,
      actor: 'automated_browser_agent',
      limitations: [
        'Automated browser execution does not count as human usability participant evidence.',
      ],
    },
    automatedTaskChecks: [
      {
        scenarioId: 'primary-save',
        name: 'Activate primary save button',
        userGoal: 'Save item',
        route: '/',
        viewport: 'desktop-1440',
        status: 'passed',
        durationMs: 180,
        stepsCompleted: 2,
        totalSteps: 2,
        consoleErrors: [],
        networkErrors: [],
      },
    ],
    accessibilityViolations: [],
    performanceMeasurements: [
      {
        route: '/',
        viewport: 'desktop-1440',
        kind: 'lab',
        environment: 'local-chromium',
        lcpMs: 84,
        cls: 0.0,
        inpMs: 24,
        domContentLoadedMs: 42,
        transferBytes: 4200,
        externalRequestCount: 0,
      },
    ],
    heuristicObservations: [],
    humanUsabilityEvidence: {
      status: 'none_recorded',
      sessionCount: 0,
      linkedSessionIds: [],
      note: 'No human usability sessions are attached to this automated audit run.',
    },
    artifacts: [],
    redactionSummary: {
      redactedCount: 0,
      categories: [],
      maskedDomInputsCount: 0,
    },
    environment: {
      nodeVersion: 'v26.13.1',
      os: 'darwin-arm64',
      browserName: 'chromium',
    },
  },
  findings: [],
  comparison: {
    schemaVersion: '2.0',
    baselineRunId: 'run-before-e2e',
    candidateRunId: 'run-after-e2e',
    comparedAtIso: '2026-11-29T07:00:00.000Z',
    specMatch: true,
    verdict: 'IMPROVED',
    timingNoiseFloorMs: 300,
    resolvedFindings: [
      {
        id: 'axe-button-name',
        fingerprint: 'accessibility_rule_violations::button-name::/::desktop-1440::#save-btn',
        bucket: 'accessibility_rule_violations',
        ruleId: 'button-name',
        severity: 'critical',
        title: 'Accessibility (button-name): Buttons must have discernible text',
        plainLanguageSummary: 'Icon-only save button lacked visible text or aria-label.',
        userImpact: 'Screen-reader users could not tell what the button does.',
        suggestedFix: 'Add an aria-label="Save bookmark" attribute to #save-btn.',
        evidence: { route: '/', viewport: 'desktop-1440', selector: '#save-btn' },
      },
    ],
    newFindings: [],
    persistingFindings: [],
    taskDeltas: [
      {
        scenarioId: 'primary-save',
        name: 'Activate primary save button',
        baselineStatus: 'failed',
        candidateStatus: 'passed',
        change: 'fixed',
      },
    ],
    performanceDeltas: [],
    screenshotPairs: [],
    summary: 'Automated checks verified improvement: 1 finding resolved, 1 task fixed, 0 regressions.',
    epistemicNote:
      'Comparison reflects automated checks only and does not substitute for human usability participant testing.',
  },
};

test.describe('ProofLab 2.0 Engineering Audits Dashboard (/audits)', () => {
  test('renders honest empty state, imports v2 report, switches tabs, passes WCAG 2.2 AA Axe and 320px/375px/1440px responsive checks', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/audits');
    await expect(
      page.getByRole('heading', { level: 1, name: /Automatic Website Checks/i }),
    ).toBeVisible();

    const emptyAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(emptyAxe.violations).toEqual([]);

    // Import valid v2 report JSON
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'prooflab-audit-after.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(SAMPLE_V2_REPORT), 'utf8'),
    });

    await expect(
      page.getByRole('heading', { name: 'static-unlabelled-demo' }),
    ).toBeVisible();
    await expect(page.getByText(/IMPROVED/i).first()).toBeVisible();

    // Switch through Compare tab and wait for finite settle animation before Axe color-contrast audit
    await page.getByRole('tab', { name: /Compare/i }).click();
    await expect(
      page.getByText(/Buttons must have discernible text/i),
    ).toBeVisible();
    await page.evaluate(async () => {
      await Promise.all(
        document.getAnimations().map((anim) => anim.finished.catch(() => undefined)),
      );
    });

    const populatedAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(populatedAxe.violations).toEqual([]);

    // Check 768px, 375px and 320px zero horizontal overflow
    for (const width of [768, 375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Overflow at ${width}px on /audits`).toBeLessThanOrEqual(1);
    }
  });
});
