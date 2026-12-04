import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

function buildSampleAbResponse() {
  return {
    schemaVersion: '2.0' as const,
    auditMode: 'edge-html' as const,
    auditModeLabel: 'Live Page Audit (HTML, Accessibility & Speed)',
    comparedAtIso: '2026-11-30T17:30:00.000Z',
    userGoal: 'Understand the offer and click the main button',
    verdict: 'B_FEWER_ISSUES' as const,
    verdictHeadline: 'Version B has fewer issues (0 vs. 2)',
    verdictSummary:
      'Version B passed all automated clarity and accessibility checks while Version A had 2 issues.',
    epistemicNote:
      'Automated checks spot real issues but never replace real human usability testing.',
    siteA: {
      label: 'Version A',
      url: 'https://version-a.example.com/',
      statusCode: 200,
      responseMs: 240,
      pageBytes: 48200,
      accessibilityIssueCount: 1,
      uxIssueCount: 1,
      totalIssueCount: 2,
      highlights: ['HTTP 200 OK', '1 accessibility issue', '1 clarity issue'],
      findings: [
        {
          id: 'a-1',
          severity: 'serious' as const,
          category: 'accessibility' as const,
          title: '2 images are missing alt descriptions',
          whyItMatters:
            'Visitors using screen readers or slow connections cannot tell what those images show.',
          howToFix: 'Add concise alt="..." text to every meaningful <img> tag.',
          detail: '2 of 3 images',
        },
        {
          id: 'a-2',
          severity: 'moderate' as const,
          category: 'clarity' as const,
          title: 'Vague button or link labels ("Click here")',
          whyItMatters:
            'Generic labels force visitors to guess what will happen before clicking.',
          howToFix: 'Name each button after the exact action it performs.',
        },
      ],
    },
    siteB: {
      label: 'Version B',
      url: 'https://version-b.example.com/',
      statusCode: 200,
      responseMs: 115,
      pageBytes: 18400,
      accessibilityIssueCount: 0,
      uxIssueCount: 0,
      totalIssueCount: 0,
      highlights: ['HTTP 200 OK', '0 accessibility issues', 'Mobile viewport configured'],
      findings: [],
    },
  };
}

describe('AuditDashboard (ProofLab A/B Site Auditor — Paste 2 URLs + MCP)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens one-page mode by default and preserves two-URL mode with zero JSON upload wall and clear epistemic isolation', async () => {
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
        screen.getByRole('heading', { level: 1, name: /Website audits/i }),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: 'Audit one page' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.setup().click(screen.getByRole('tab', { name: /Paste Two URLs/i }));
    expect(screen.getByLabelText(/Version A URL/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Version B URL/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Compare Version A vs\. B/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Upload Audit Report \(JSON\)/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/separate from human test results/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/UX Score/i)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('validates empty URLs, runs a live two-URL A/B audit via POST /api/prooflab/audit-ab, and filters findings cleanly', async () => {
    const user = userEvent.setup();
    const abPayload = buildSampleAbResponse();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/prooflab/audit-ab')) {
        return new Response(JSON.stringify(abPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error('offline');
    });

    render(<AuditDashboard />);
    await user.click(screen.getByRole('tab', { name: /Paste Two URLs/i }));

    // Submitting empty form shows friendly plain-English alert
    await user.click(
      screen.getByRole('button', { name: /Compare Version A vs\. B/i }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /paste both website links/i,
    );

    // Fill via Try Example Links and submit
    await user.click(screen.getByRole('button', { name: /Try Example Links/i }));
    await user.click(
      screen.getByRole('button', { name: /Compare Version A vs\. B/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('ab-url-results')).toBeInTheDocument();
    });

    expect(
      screen.getByRole('heading', {
        name: /Version B has fewer issues \(0 vs\. 2\)/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('ab-site-card-A')).toHaveTextContent(
      'https://version-a.example.com/',
    );
    expect(screen.getByTestId('ab-site-card-B')).toHaveTextContent(
      'https://version-b.example.com/',
    );
    expect(
      screen.getByText(/2 images are missing alt descriptions/i),
    ).toBeInTheDocument();

    // Filter to Version B only -> shows clean 0-issue state
    await user.click(screen.getByRole('button', { name: /Version B \(0\)/i }));
    expect(
      screen.getByText(/0 automated issues detected for this view/i),
    ).toBeInTheDocument();
  });

  it('lets users switch to Connect AI Assistant (MCP) and pick any of the 9 AI tools for 1-click setup', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(<AuditDashboard />);

    await user.click(
      screen.getByRole('tab', { name: /Connect AI Assistant \(MCP\)/i }),
    );

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Connect ProofLab MCP to Your AI Builder/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/compare_ab_urls/i).length,
    ).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Cursor' }));
    expect(
      screen.getByText(/npx prooflab init-agent cursor --install-skill --install-rules --write/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Claude Code' }));
    expect(
      screen.getByText(/npx prooflab init-agent claude --install-skill --install-rules --write/i),
    ).toBeInTheDocument();
  });

  it('auto-loads local MCP runs from GET /api/prooflab/audits, renders all 5 evidence tabs, filters findings, and switches runs without JSON upload', async () => {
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

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const payload = String(input).endsWith('/audit-page')
        ? { mode: 'local-playwright' }
        : { reports: [first, second] };
      return Response.json(payload);
    });

    render(<AuditDashboard />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Atlas Analytics App/i }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Connected to Local Browser Engine/i),
    ).toBeInTheDocument();
    expect(screen.getByText('React')).toBeInTheDocument();

    // Switch active run to Meridian Storefront
    await user.selectOptions(
      screen.getByLabelText(/Active Audit Run/i),
      'run-20261129-candidate',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: /Meridian Storefront/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Next.js')).toBeInTheDocument();
    expect(screen.getByText('1/2 passed')).toBeInTheDocument();

    // Switch through evidence tabs (Tasks, Accessibility, Performance, Compare)
    const tablist = screen.getByRole('tablist', {
      name: /Audit evidence sections/i,
    });
    await user.click(within(tablist).getByRole('tab', { name: /Tasks/i }));
    expect(
      screen.getByText(/Submit button obscured by sticky footer banner/i),
    ).toBeInTheDocument();

    await user.click(
      within(tablist).getByRole('tab', { name: /Accessibility/i }),
    );
    expect(
      screen.getByText(/Low text contrast on pricing footnote/i),
    ).toBeInTheDocument();
    await user.selectOptions(
      screen.getByLabelText(/Filter by severity/i),
      'serious',
    );
    expect(
      screen.queryByText(/Compact mobile icon button below 44px touch target/i),
    ).not.toBeInTheDocument();

    await user.click(within(tablist).getByRole('tab', { name: /Performance/i }));
    expect(screen.getByText('1180 ms')).toBeInTheDocument();
    expect(screen.getByText(/Lighthouse Lab Scores/i)).toBeInTheDocument();

    await user.click(within(tablist).getByRole('tab', { name: /Compare/i }));
    expect(
      screen.getByText(/Missing form label on email input/i),
    ).toBeInTheDocument();
    const servedBeforeImg = screen.getByRole('img', {
      name: /Before screenshot: Pricing Hero & Comparison Grid/i,
    });
    expect(servedBeforeImg).toHaveAttribute(
      'src',
      '/api/prooflab/artifacts/run-20261128-baseline/pricing-desktop.png',
    );
  });

  it('navigates via LabHeader Site Audits button to /audits, disables Site Audits during timed trials, and preserves prooflab.sessions.v1', async () => {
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
      screen.getByRole('heading', { level: 1, name: /Website audits/i }),
    ).toBeInTheDocument();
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
        name: /Find what makes a page hard to use/i,
      }),
    ).toBeInTheDocument();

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

  it('renders ProofLab 3.0 clickable screenshot pins, Proof Card / Markdown PR copy, and isolated Human Click Test tab', async () => {
    const user = userEvent.setup();
    const sentinelV1 = JSON.stringify([]);
    window.localStorage.setItem(PROOFLAB_STORAGE_KEY, sentinelV1);

    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/prooflab/audits') {
        return new Response(
          JSON.stringify({ schemaVersion: '2.0', mode: 'public-edge', runs: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/prooflab/audit-ab') {
        return new Response(
          JSON.stringify({
            schemaVersion: '2.0',
            auditMode: 'local-playwright',
            auditModeLabel: 'Full Real-Browser Audit (Playwright + Axe WCAG 2.2 AA)',
            comparedAtIso: '2026-12-01T01:00:00Z',
            verdict: 'B_FEWER_ISSUES',
            verdictHeadline: 'Version B has fewer issues (0 vs. 1)',
            verdictSummary: 'Version B resolved the modal keyboard trap.',
            epistemicNote: 'Automated browser checks only.',
            a11yTreeDiff: {
              added: [],
              removed: [],
              newlyUnlabeled: [],
              fixedLabels: [{ role: 'button', name: 'Close', viewport: 'desktop-1440' }],
              summary: 'A11y tree diff: +0 added, -0 removed, 1 fixed.',
            },
            siteA: {
              label: 'Version A',
              url: 'http://127.0.0.1:3000',
              screenshotUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22/%3E',
              responseMs: 120,
              pageBytes: 12000,
              accessibilityIssueCount: 0,
              uxIssueCount: 1,
              caughtBeyondStaticScannersCount: 1,
              totalIssueCount: 1,
              highlights: ['1 modal trap caught beyond Axe'],
              findings: [
                {
                  id: 'trap-1',
                  ruleId: 'modal_escape_broken',
                  severity: 'critical',
                  category: 'clarity',
                  title: 'Modal cannot be dismissed with Escape',
                  whyItMatters: 'Keyboard users are trapped inside the dialog.',
                  howToFix: 'Close the modal when Escape is pressed.',
                  caughtBeyondStaticScanners: true,
                  boundingBox: { xPct: 30, yPct: 40, wPct: 20, hPct: 10 },
                  sourceLocation: {
                    filePath: 'src/Modal.tsx',
                    line: 42,
                    matchReason: 'id selector match',
                  },
                  wcagCriterion: {
                    id: '2.1.2',
                    title: 'No Keyboard Trap',
                    level: 'A',
                    url: 'https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html',
                  },
                  codeFix: 'window.addEventListener("keydown", closeOnEscape);',
                },
              ],
            },
            siteB: {
              label: 'Version B',
              url: 'http://127.0.0.1:3001',
              screenshotUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22/%3E',
              responseMs: 110,
              pageBytes: 11800,
              accessibilityIssueCount: 0,
              uxIssueCount: 0,
              caughtBeyondStaticScannersCount: 0,
              totalIssueCount: 0,
              highlights: ['0 automated issues detected'],
              findings: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch ${url}`);
    });

    render(<AuditDashboard />);

    await user.click(screen.getByRole('tab', { name: /Paste Two URLs/i }));
    await user.click(screen.getByRole('button', { name: /Try Example Links/i }));
    await user.click(screen.getByRole('button', { name: /Compare Version A vs\. B/i }));

    expect(
      await screen.findByRole('heading', { name: /Version B has fewer issues/i }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('ab-pinned-screenshots')).toBeInTheDocument();
    expect(screen.getByText(/Caught Beyond Lighthouse\/Axe/i)).toBeInTheDocument();
    expect(screen.getByText(/src\/Modal\.tsx:42/i)).toBeInTheDocument();
    expect(screen.getByText(/WCAG 2\.2 · 2\.1\.2/i)).toBeInTheDocument();

    // Click screenshot Pin #1 and verify matching card highlights
    const pin1 = screen.getByTestId('screenshot-pin-1');
    await user.click(pin1);
    expect(pin1).toHaveAttribute('aria-pressed', 'true');

    // Copy Markdown PR Summary
    await user.click(
      screen.getByRole('button', { name: /Copy Markdown PR Summary/i }),
    );
    expect(writeTextSpy).toHaveBeenCalledTimes(1);
    expect(String(writeTextSpy.mock.calls[0]?.[0])).toContain('Caught Beyond Lighthouse/Axe');
    expect(String(writeTextSpy.mock.calls[0]?.[0])).toContain('src/Modal.tsx:42');

    // Switch to 3rd tab ("Ask Real People (Click Test)") and run demo click test
    await user.click(
      screen.getByRole('tab', { name: /Ask Real People \(Click Test\)/i }),
    );
    await user.click(screen.getByRole('button', { name: /Try Demo Mockups/i }));
    await user.click(
      screen.getByRole('button', { name: /Run Blinded Click Test Now/i }),
    );

    await user.click(screen.getByTestId('click-stage-surface-stage_1'));
    await user.click(screen.getByTestId('click-stage-surface-stage_2'));

    expect(await screen.findByTestId('human-click-results')).toBeInTheDocument();
    expect(screen.getByText(/Real Human Evidence \(N=1\)/i)).toBeInTheDocument();
    // Sacred v1 store stayed 100% untouched!
    expect(window.localStorage.getItem(PROOFLAB_STORAGE_KEY)).toBe(sentinelV1);
  });
});
