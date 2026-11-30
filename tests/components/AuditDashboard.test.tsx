import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AuditDashboard,
  type ExportedAuditReport,
} from '../../src/components/AuditDashboard';
import { App } from '../../src/App';
import { PROOFLAB_STORAGE_KEY } from '../../src/storage/sessionStore';

function buildFixtureReport(
  overrides?: Partial<ExportedAuditReport>,
): ExportedAuditReport {
  const base: ExportedAuditReport = {
    schemaVersion: '2.0',
    exportedAtIso: '2026-11-29T07:00:00.000Z',
    run: {
      schemaVersion: '2.0',
      runId: 'run-20261129-candidate',
      specId: 'spec-checkout-flow',
      specTitle: 'Storefront Core Checkout & Accessibility Audit',
      createdAtIso: '2026-11-29T06:58:00.000Z',
      durationMs: 14820,
      platform: 'web',
      adapterId: 'playwright-web',
      target: {
        projectName: 'Meridian Storefront',
        projectRoot: '/workspace/meridian-storefront',
        origin: 'http://127.0.0.1:3000',
        frameworkDetected: 'nextjs',
        routesAudited: ['/', '/pricing', '/checkout'],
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
          'Lab performance metrics reflect local test conditions, not real-user field p75 Core Web Vitals.',
        ],
      },
      automatedTaskChecks: [
        {
          scenarioId: 'task-checkout-cta',
          name: 'Complete primary plan selection',
          userGoal: 'Select the Starter plan and reach the order summary',
          route: '/pricing',
          viewport: 'desktop-1440',
          status: 'passed',
          durationMs: 1420,
          stepsCompleted: 4,
          totalSteps: 4,
          consoleErrors: [],
          networkErrors: [],
        },
        {
          scenarioId: 'task-mobile-checkout',
          name: 'Submit mobile checkout form',
          userGoal: 'Submit shipping details on a 375px screen',
          route: '/checkout',
          viewport: 'mobile-375',
          status: 'failed',
          durationMs: 3240,
          stepsCompleted: 2,
          totalSteps: 4,
          failedStepIndex: 2,
          failedStepDescription: 'Click Place Order button',
          failureReason: 'Submit button obscured by sticky footer banner',
          consoleErrors: ['TypeError: Cannot read properties of null (reading "focus")'],
          networkErrors: ['POST /api/checkout -> 500 Internal Server Error'],
          screenshotPath: '.prooflab/artifacts/run-20261129-candidate/checkout-fail.png',
        },
      ],
      accessibilityViolations: [
        {
          id: 'a11y-1',
          ruleId: 'color-contrast',
          impact: 'serious',
          wcagTags: ['wcag2aa', 'wcag143'],
          description: 'Ensures the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds',
          help: 'Elements must meet minimum color contrast ratio thresholds',
          helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
          route: '/pricing',
          viewport: 'desktop-1440',
          selectors: ['.pricing-footnote', 'button.secondary-link'],
          htmlSnippets: ['<p class="pricing-footnote">Billed annually</p>'],
        },
      ],
      performanceMeasurements: [
        {
          route: '/',
          viewport: 'desktop-1440',
          kind: 'lab',
          environment: 'chromium-headless-local',
          lcpMs: 1180,
          cls: 0.024,
          inpMs: 64,
          domContentLoadedMs: 410,
          transferBytes: 428600,
          externalRequestCount: 3,
          lighthouse: {
            performance: 92,
            accessibility: 96,
            bestPractices: 100,
            seo: 94,
            note: 'Local Chromium lab Lighthouse run; not field CrUX p75 data.',
          },
        },
        {
          route: '/checkout',
          viewport: 'mobile-375',
          kind: 'lab',
          environment: 'chromium-headless-local',
          lcpMs: 2450,
          cls: 0.145,
          inpMs: 185,
          domContentLoadedMs: 820,
          transferBytes: 612000,
          externalRequestCount: 5,
        },
      ],
      heuristicObservations: [
        {
          id: 'heur-1',
          ruleId: 'tap-target-size',
          severity: 'moderate',
          title: 'Compact mobile icon button below 44px touch target',
          route: '/checkout',
          viewport: 'mobile-375',
          selector: 'button.promo-toggle',
          measuredValue: '28px x 28px',
          description: 'Promo toggle control measures 28px by 28px on mobile.',
          userImpact: 'Mobile users frequently mis-tap the promo toggle when editing cart items.',
          suggestedFix: 'Increase button min-width and min-height to at least 44px with centered icon padding.',
        },
      ],
      humanUsabilityEvidence: {
        status: 'none_recorded',
        sessionCount: 0,
        linkedSessionIds: [],
        note: 'No human study sessions are linked to this automated audit.',
      },
      artifacts: [
        {
          id: 'art-1',
          kind: 'screenshot',
          label: 'Pricing Desktop',
          route: '/pricing',
          viewport: 'desktop-1440',
          path: '/api/prooflab/artifacts/run-20261129-candidate/pricing-desktop.png',
          createdAtIso: '2026-11-29T06:58:05.000Z',
        },
      ],
      redactionSummary: {
        redactedCount: 3,
        categories: ['bearer_token', 'email_address'],
        maskedDomInputsCount: 2,
      },
      environment: {
        nodeVersion: 'v22.14.0',
        os: 'darwin',
        browserName: 'chromium',
        browserVersion: '136.0',
      },
    },
    findings: [
      {
        id: 'uf-1',
        fingerprint: 'fp-contrast-pricing',
        bucket: 'accessibility_rule_violations',
        ruleId: 'color-contrast',
        severity: 'serious',
        title: 'Low text contrast on pricing footnote',
        plainLanguageSummary: 'The annual billing note is too faint against the light card surface.',
        userImpact: 'Readers with low vision or glare on mobile screens struggle to verify billing terms.',
        suggestedFix: 'Darken .pricing-footnote ink token to at least 4.5:1 contrast ratio.',
        evidence: {
          route: '/pricing',
          viewport: 'desktop-1440',
          selector: '.pricing-footnote',
          measuredValue: '3.1:1',
          helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
        },
      },
      {
        id: 'uf-2',
        fingerprint: 'fp-tap-target-checkout',
        bucket: 'heuristic_ux_observations',
        ruleId: 'tap-target-size',
        severity: 'moderate',
        title: 'Compact mobile icon button below 44px touch target',
        plainLanguageSummary: 'The promo code button on mobile checkout is smaller than a reliable touch target.',
        userImpact: 'Mobile users frequently mis-tap the promo toggle when editing cart items.',
        suggestedFix: 'Increase button min-width and min-height to at least 44px with centered icon padding.',
        evidence: {
          route: '/checkout',
          viewport: 'mobile-375',
          selector: 'button.promo-toggle',
          measuredValue: '28px x 28px',
        },
      },
    ],
    comparison: {
      schemaVersion: '2.0',
      baselineRunId: 'run-20261128-baseline',
      candidateRunId: 'run-20261129-candidate',
      comparedAtIso: '2026-11-29T07:00:00.000Z',
      specMatch: true,
      verdict: 'IMPROVED',
      timingNoiseFloorMs: 150,
      resolvedFindings: [
        {
          id: 'uf-resolved-1',
          fingerprint: 'fp-missing-label',
          bucket: 'accessibility_rule_violations',
          ruleId: 'label',
          severity: 'critical',
          title: 'Missing form label on email input',
          plainLanguageSummary: 'Checkout email field had no programmatic label.',
          userImpact: 'Screen reader users could not identify the required field.',
          suggestedFix: 'Associate a visible <label htmlFor="checkout-email"> element.',
          evidence: {
            route: '/checkout',
            viewport: 'desktop-1440',
            selector: 'input[name="email"]',
          },
        },
      ],
      newFindings: [],
      persistingFindings: [
        {
          id: 'uf-1',
          fingerprint: 'fp-contrast-pricing',
          bucket: 'accessibility_rule_violations',
          ruleId: 'color-contrast',
          severity: 'serious',
          title: 'Low text contrast on pricing footnote',
          plainLanguageSummary: 'The annual billing note is too faint against the light card surface.',
          userImpact: 'Readers with low vision or glare on mobile screens struggle to verify billing terms.',
          suggestedFix: 'Darken .pricing-footnote ink token to at least 4.5:1 contrast ratio.',
          evidence: {
            route: '/pricing',
            viewport: 'desktop-1440',
            selector: '.pricing-footnote',
          },
        },
      ],
      taskDeltas: [
        {
          scenarioId: 'task-checkout-cta',
          name: 'Complete primary plan selection',
          baselineStatus: 'failed',
          candidateStatus: 'passed',
          change: 'fixed',
        },
      ],
      performanceDeltas: [
        {
          route: '/',
          viewport: 'desktop-1440',
          metric: 'lcpMs',
          baseline: 1680,
          candidate: 1180,
          delta: -500,
          classification: 'improved',
        },
        {
          route: '/',
          viewport: 'desktop-1440',
          metric: 'inpMs',
          baseline: 80,
          candidate: 64,
          delta: -16,
          classification: 'within_noise_floor',
        },
      ],
      screenshotPairs: [
        {
          route: '/pricing',
          viewport: 'desktop-1440',
          label: 'Pricing Hero & Comparison Grid',
          baselinePath: '/api/prooflab/artifacts/run-20261128-baseline/pricing-desktop.png',
          candidatePath: '/api/prooflab/artifacts/run-20261129-candidate/pricing-desktop.png',
        },
        {
          route: '/checkout',
          viewport: 'mobile-375',
          label: 'Mobile Checkout Form',
          baselinePath: '.prooflab/artifacts/run-20261128-baseline/checkout-mobile.png',
          candidatePath: '.prooflab/artifacts/run-20261129-candidate/checkout-mobile.png',
        },
      ],
      summary: '1 critical accessibility violation resolved and desktop LCP improved by 500ms; 1 serious contrast issue persists.',
      epistemicNote: 'Automated diff reflects local Chromium runs only and does not prove human usability improvement.',
    },
  };

  return {
    ...base,
    ...overrides,
  };
}

describe('AuditDashboard (ProofLab 2.0 Engineering Audits)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders honest empty state with zero fabricated numbers, clear epistemic isolation, and silent bridge degradation', async () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    render(<AuditDashboard />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Automatic Website Checks/i }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getAllByText(/isHumanUsabilityEvidence:\s*false/i).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(/separate from human test results/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/prooflab audit --url http:\/\/127\.0\.0\.1:5173/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText(/UX Score/i)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('imports a valid v2 ExportedAuditReport JSON, renders all sections accurately, and switches tabs via SlidingSegmentedControl', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(<AuditDashboard />);

    const fixture = buildFixtureReport();
    const fileInput = screen.getByLabelText(
      /Import ProofLab 2\.0 audit report JSON/i,
    ) as HTMLInputElement;
    const jsonFile = new File(
      [JSON.stringify(fixture)],
      'prooflab-audit-meridian.json',
      { type: 'application/json' },
    );

    fireEvent.change(fileInput, { target: { files: [jsonFile] } });

    // Project Header & Summary KPIs (Overview tab)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Meridian Storefront/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Next.js')).toBeInTheDocument();
    expect(screen.getByText('http://127.0.0.1:3000')).toBeInTheDocument();
    expect(screen.getAllByText(/3 secrets redacted/i).length).toBeGreaterThan(0);
    expect(screen.getByText('1/2 passed')).toBeInTheDocument();
    expect(screen.getAllByText('IMPROVED').length).toBeGreaterThan(0);

    // Switch to Tasks tab via SlidingSegmentedControl
    const tablist = screen.getByRole('tablist', {
      name: /Audit evidence sections/i,
    });
    await user.click(within(tablist).getByRole('tab', { name: /Tasks/i }));
    expect(
      screen.getByText(/Complete primary plan selection/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Submit mobile checkout form/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Submit button obscured by sticky footer banner/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/POST \/api\/checkout -> 500 Internal Server Error/i),
    ).toBeInTheDocument();

    // Switch to Accessibility & Heuristic Findings tab
    await user.click(
      within(tablist).getByRole('tab', { name: /Accessibility/i }),
    );
    expect(
      screen.getByText(/Low text contrast on pricing footnote/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Darken \.pricing-footnote ink token/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Compact mobile icon button below 44px touch target/i),
    ).toBeInTheDocument();

    // Filter findings to Serious only
    await user.selectOptions(
      screen.getByLabelText(/Filter by severity/i),
      'serious',
    );
    expect(
      screen.getByText(/Low text contrast on pricing footnote/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Compact mobile icon button below 44px touch target/i),
    ).not.toBeInTheDocument();

    // Switch to Performance tab
    await user.click(within(tablist).getByRole('tab', { name: /Performance/i }));
    expect(
      screen.getByText(/Local Lab Telemetry Only/i),
    ).toBeInTheDocument();
    expect(screen.getByText('1180 ms')).toBeInTheDocument();
    expect(screen.getByText('0.024')).toBeInTheDocument();
    expect(screen.getByText('2450 ms')).toBeInTheDocument();
    expect(screen.getByText(/Lighthouse Lab Scores/i)).toBeInTheDocument();
    expect(screen.getByText('92')).toBeInTheDocument();

    // Switch to Compare tab
    await user.click(within(tablist).getByRole('tab', { name: /Compare/i }));
    expect(
      screen.getByText(/run-20261128-baseline\s*->\s*run-20261129-candidate/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1 critical accessibility violation resolved/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Missing form label on email input/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/within noise floor/i)).toBeInTheDocument();

    // Served artifact URLs render <img> while offline local paths display verified path text
    const servedBeforeImg = screen.getByRole('img', {
      name: /Before screenshot: Pricing Hero & Comparison Grid/i,
    });
    expect(servedBeforeImg).toHaveAttribute(
      'src',
      '/api/prooflab/artifacts/run-20261128-baseline/pricing-desktop.png',
    );
    expect(
      screen.getByText(
        '.prooflab/artifacts/run-20261128-baseline/checkout-mobile.png',
      ),
    ).toBeInTheDocument();
  });

  it('loads multiple reports from local bridge GET /api/prooflab/audits and allows switching runs', async () => {
    const user = userEvent.setup();
    const first = buildFixtureReport();
    const second = buildFixtureReport({
      exportedAtIso: '2026-11-29T08:15:00.000Z',
      run: {
        ...first.run,
        runId: 'run-20261129-atlas',
        target: {
          ...first.run.target,
          projectName: 'Atlas Analytics App',
          frameworkDetected: 'react',
        },
      },
      comparison: undefined,
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ reports: [first, second] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<AuditDashboard />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Atlas Analytics App/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/Connected to Local App/i)).toBeInTheDocument();
    expect(screen.getByText('React')).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Active Audit Run/i),
      'run-20261129-candidate',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: /Meridian Storefront/i }),
    ).toBeInTheDocument();
  });

  it('rejects malformed JSON and incompatible v1 human session exports with clear accessible error alerts', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(<AuditDashboard />);

    const fileInput = screen.getByLabelText(
      /Import ProofLab 2\.0 audit report JSON/i,
    ) as HTMLInputElement;

    const brokenFile = new File(['{broken json'], 'broken.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [brokenFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /could not be parsed as valid JSON/i,
      );
    });

    const v1File = new File(
      [JSON.stringify({ schemaVersion: 1, sessions: [] })],
      'prooflab-results-v1.json',
      { type: 'application/json' },
    );
    fireEvent.change(fileInput, { target: { files: [v1File] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /human A\/B experiment export|schemaVersion: "2\.0"/i,
      );
    });
  });

  it('navigates via LabHeader Audits button to /audits, disables Audits during timed trials, and preserves prooflab.sessions.v1', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    const sentinelPayload = JSON.stringify([]);
    window.localStorage.setItem(PROOFLAB_STORAGE_KEY, sentinelPayload);

    render(<App />);

    const banner = screen.getByRole('banner');
    const auditsNavBtn = within(banner).getByRole('button', {
      name: /^Site Audits$/i,
    });
    await user.click(auditsNavBtn);

    expect(window.location.pathname).toBe('/audits');
    expect(auditsNavBtn).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('heading', { level: 1, name: /Automatic Website Checks/i }),
    ).toBeInTheDocument();

    // Import an audit JSON inside /audits and verify prooflab.sessions.v1 stays completely untouched
    const fixture = buildFixtureReport();
    const fileInput = screen.getByLabelText(
      /Import ProofLab 2\.0 audit report JSON/i,
    ) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([JSON.stringify(fixture)], 'prooflab-audit-meridian.json', {
            type: 'application/json',
          }),
        ],
      },
    });
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Meridian Storefront/i }),
      ).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBe(
      sentinelPayload,
    );

    // Return to Overview cleanly via LabHeader ProofLab button
    await user.click(
      within(banner).getByRole('button', { name: /^ProofLab$/i }),
    );
    expect(window.location.pathname).toBe('/');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Pretty isn't always easy to use\. ProofLab — See if a website actually works for real people/i,
      }),
    ).toBeInTheDocument();

    // Navigate to Results cleanly without mutating prooflab.sessions.v1
    await user.click(
      within(banner).getByRole('button', { name: /Results \(0\)/i }),
    );
    expect(window.location.pathname).toBe('/results');
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBe(
      sentinelPayload,
    );

    // Start a timed human trial and verify Site Audits button is disabled during active running stage
    await user.click(
      screen.getByRole('button', { name: /Try the 2-minute test/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /Continue to Interface 01/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /Start Interface 01/i }),
    );
    expect(
      within(banner).getByRole('button', {
        name: /^Site Audits$/i,
      }),
    ).toBeDisabled();
  });
});
