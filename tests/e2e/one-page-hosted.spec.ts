import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('hosted one-page audit accepts a dropped URL, shows honest scope, handles failure, and stays accessible', async ({ page }) => {
  // Network fixtures exercise the UI contract; deployment Worker tests exercise the actual HTML engine separately.
  let shouldFail = false;
  await page.route('**/api/prooflab/audit-page', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { mode: 'edge-html' } }); return;
    }
    expect(route.request().postDataJSON()).toEqual({ url: 'https://example.org/contact' });
    await route.fulfill(shouldFail ? { status: 502, json: { error: 'The page could not be fetched. Try another public page.' } } : { json: {
      mode: 'edge-html', page: 'https://example.org/contact', screenshots: [],
      checks: ['Page title and language attributes'], limitations: ['JavaScript was not run. This is not a full browser audit.'],
      findings: [{ id: 'missing-title', severity: 'serious', title: 'Page title is missing', userImpact: 'People cannot identify this browser tab.', suggestedFix: 'Add a clear page title.' }],
    } });
  });
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/audits');
    await expect(page.getByRole('tab', { name: /Audit one page/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'No extension needed' })).toBeVisible();
    const input = page.getByLabel('Page URL', { exact: true });
    await input.dispatchEvent('drop', { dataTransfer: await page.evaluateHandle(() => {
      const dt = new DataTransfer(); dt.setData('text/uri-list', 'https://example.org/contact'); return dt;
    }) });
    await expect(input).toHaveValue('https://example.org/contact');
    await page.getByRole('button', { name: 'Run page audit', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Page audit results' })).toBeVisible();
    await expect(page.getByText('Hosted HTML check · Automated evidence', { exact: true })).toBeVisible();
    await expect(page.getByText(/JavaScript was not run/)).toBeVisible();
    expect(await page.locator('input[type="file"]').count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations).toEqual([]);
  }
  shouldFail = true;
  await page.getByRole('button', { name: 'Run page audit', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not be fetched');
  await expect(page.getByRole('heading', { name: 'Page audit results' })).toHaveCount(0);
  await expect(page.getByLabel('Page URL', { exact: true })).toHaveValue('https://example.org/contact');
  await page.getByRole('button', { name: 'Connect an AI assistant', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Connect AI Assistant/ })).toHaveAttribute('aria-selected', 'true');
});
