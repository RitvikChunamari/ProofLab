import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SAMPLE_AB_AUDIT_RESPONSE = {
  schemaVersion: '2.0',
  auditMode: 'edge-html',
  auditModeLabel: 'Live Page Audit (HTML, Accessibility & Speed)',
  comparedAtIso: '2026-11-30T17:30:00.000Z',
  userGoal: 'Understand the offer and click the main button',
  verdict: 'B_FEWER_ISSUES',
  verdictHeadline: 'Version B has fewer issues (0 vs. 2)',
  verdictSummary:
    'Version B had 0 automated issues while Version A had 2 issues (1 accessibility, 1 clarity).',
  epistemicNote:
    'Automated checks spot real issues but never replace real human usability testing.',
  siteA: {
    label: 'Version A',
    url: 'https://example.com/',
    statusCode: 200,
    responseMs: 210,
    pageBytes: 42100,
    accessibilityIssueCount: 1,
    uxIssueCount: 1,
    totalIssueCount: 2,
    highlights: ['HTTP 200 OK', '1 accessibility issue', '1 clarity issue'],
    findings: [
      {
        id: 'e2e-a1',
        severity: 'serious',
        category: 'accessibility',
        title: 'Image missing alt text',
        whyItMatters: 'Screen readers cannot describe this image to visitors.',
        howToFix: 'Add concise alt text to every informative image.',
      },
      {
        id: 'e2e-a2',
        severity: 'moderate',
        category: 'clarity',
        title: 'Vague button text ("Click here")',
        whyItMatters: 'Visitors cannot tell what the button does before clicking.',
        howToFix: 'Use a direct label describing the action.',
      },
    ],
  },
  siteB: {
    label: 'Version B',
    url: 'https://prooflab.pages.dev/',
    statusCode: 200,
    responseMs: 92,
    pageBytes: 18400,
    accessibilityIssueCount: 0,
    uxIssueCount: 0,
    totalIssueCount: 0,
    highlights: ['HTTP 200 OK', '0 accessibility issues', 'Mobile viewport configured'],
    findings: [],
  },
};

test.describe('ProofLab Site Audits (/audits — Paste Two URLs & Connect MCP)', () => {
  test('renders AMOLED dark high-contrast Paste Two URLs & MCP tabs, compares two URLs without JSON upload, passes WCAG 2.2 AA Axe and 320px/375px/768px/1440px responsive checks', async ({
    page,
  }) => {
    await page.route('**/api/prooflab/audit-ab', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SAMPLE_AB_AUDIT_RESPONSE),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/audits');

    await expect(
      page.getByRole('heading', { level: 1, name: /Website audits/i }),
    ).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);

    // Wait for animations then run Axe WCAG 2.2 AA contrast & accessibility check on AMOLED dark mode
    await page.evaluate(async () => {
      await Promise.all(
        document.getAnimations().map((anim) => anim.finished.catch(() => undefined)),
      );
    });
    const initialAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(initialAxe.violations).toEqual([]);

    await expect(page.getByRole('tab', { name: /Audit one page/i })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: /Paste Two URLs/i }).click();
    // Fill example URLs and run two-URL A/B comparison
    await page.getByRole('button', { name: /Try Example Links/i }).click();
    await page.getByRole('button', { name: /Compare Version A vs\. B/i }).click();

    await expect(page.getByTestId('ab-url-results')).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: /Version B has fewer issues \(0 vs\. 2\)/i,
      }),
    ).toBeVisible();
    await expect(page.getByText(/Image missing alt text/i)).toBeVisible();

    await page.evaluate(async () => {
      await Promise.all(
        document.getAnimations().map((anim) => anim.finished.catch(() => undefined)),
      );
    });
    const resultsAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(resultsAxe.violations).toEqual([]);

    // Switch to Connect AI Assistant (MCP) tab and verify 1-click agent selector + Axe WCAG 2.2 AA
    await page.getByRole('tab', { name: /Connect AI Assistant \(MCP\)/i }).click();
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: /Connect ProofLab MCP to Your AI Builder/i,
      }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Cursor' }).click();
    await expect(page.getByText(/init-agent cursor/i)).toBeVisible();

    const mcpAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(mcpAxe.violations).toEqual([]);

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
