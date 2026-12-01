import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.PROOFLAB_E2E_SCREENSHOT_DIR ?? 'test-results/screenshots';

const SHARED_TASK_PROMPT =
  'You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order.';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function screenshotPath(fileName: string): string {
  return `${SCREENSHOT_DIR}/${fileName}`;
}

async function readStreamText(stream: AsyncIterable<Uint8Array | string>): Promise<string> {
  const decoder = new TextDecoder();
  let result = '';
  for await (const chunk of stream) {
    result += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
  }
  result += decoder.decode();
  return result;
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    dims.scrollWidth,
    `${contextLabel}: scrollWidth (${dims.scrollWidth}) exceeded innerWidth (${dims.innerWidth}) + 1`
  ).toBeLessThanOrEqual(dims.innerWidth + 1);
}

async function assertMinTouchTarget(locator: Locator, label: string): Promise<void> {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  expect(box!.width, `${label} width (${box!.width}px) must be >= 44px`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `${label} height (${box!.height}px) must be >= 44px`).toBeGreaterThanOrEqual(
    44
  );
}

async function waitForAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(
      document.getAnimations().map((animation) =>
        animation.finished.catch(() => undefined),
      ),
    );
  });
}

async function runAxeAudit(page: Page, screenName: string): Promise<void> {
  await waitForAnimations(page);
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(
    results.violations,
    `WCAG 2.2 AA violations on ${screenName}: ${JSON.stringify(results.violations, null, 2)}`
  ).toEqual([]);
}

async function tabToLocator(page: Page, target: Locator, maxTabs = 60): Promise<void> {
  await expect(target).toBeVisible();
  for (let step = 0; step < maxTabs; step += 1) {
    const isFocused = await target.evaluate((el) => document.activeElement === el);
    if (isFocused) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  const finalFocused = await target.evaluate((el) => document.activeElement === el);
  expect(finalFocused, 'Target element should receive keyboard focus via Tab').toBe(true);
}

async function tabAndActivate(page: Page, target: Locator, maxTabs = 60): Promise<void> {
  await tabToLocator(page, target, maxTabs);
  await page.keyboard.press('Enter');
}

async function assertBlindedStageHud(page: Page, stageLabel: 'Interface 01' | 'Interface 02'): Promise<void> {
  const hud = page.locator('.pl-runner-hud');
  await expect(hud).toBeVisible();
  await expect(hud).toContainText(stageLabel);
  await expect(hud).not.toContainText('Aura Brew');
  await expect(hud).not.toContainText('Vespera Index');

  const banner = page.locator('header.pl-lab-header');
  await expect(banner).not.toContainText('Aura Brew');
  await expect(banner).not.toContainText('Vespera Index');
}

test.describe('ProofLab E2E BDD Journeys, Accessibility & Resilience', () => {
  test('1. Desktop Happy Path + Diagnostic Attribution + Reload Persistence + Downloadable JSON + Zero External Requests', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const requestUrls: string[] = [];
    page.on('request', (request) => {
      requestUrls.push(request.url());
    });

    await page.goto('/?order=AB');

    // Overview landing page assertions (including above-the-fold hero & calibration ledger at 1280x800)
    const overviewHeading = page.getByRole('heading', { level: 1 });
    await expect(overviewHeading).toBeVisible();
    await expect(page.getByText(/real completion time|see if a website actually works/i).first()).toBeVisible();
    await expect(page.getByText(/stays in (this|your) browser/i).first()).toBeVisible();
    const startBtn = page.getByRole('button', { name: 'Try the 2-minute test' });
    await expect(startBtn).toBeVisible();
    const calibrationLedger = page.getByTestId('calibration-ledger');
    await expect(calibrationLedger).toBeVisible();
    await expect(calibrationLedger).toContainText('Order AB');

    for (const [label, loc] of [
      ['Overview H1', overviewHeading],
      ['Start CTA', startBtn],
      ['Calibration Ledger', calibrationLedger]
    ] as const) {
      const box = await loc.boundingBox();
      expect(box, `${label} bounding box must exist`).not.toBeNull();
      expect(
        box!.y + box!.height,
        `${label} must fit cleanly above the 800px fold`
      ).toBeLessThanOrEqual(800);
    }

    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('overview-desktop.png'),
      fullPage: true
    });

    // Interactive A/B Preview Compare Slider check (keyboard + touch target + blinding purity)
    const compareSlider = page.getByRole('slider', {
      name: /Compare Flashy Design and Clear Design/i
    });
    await assertMinTouchTarget(compareSlider, 'Desktop Overview Compare Handle');
    await expect(compareSlider).toHaveAttribute('aria-valuenow', '52');
    await compareSlider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(compareSlider).toHaveAttribute('aria-valuenow', '57');
    await page.keyboard.press('Home');
    await expect(compareSlider).toHaveAttribute('aria-valuenow', '0');
    await page.keyboard.press('End');
    await expect(compareSlider).toHaveAttribute('aria-valuenow', '100');
    await expect(page.locator('body')).not.toContainText('Aura Brew');
    await expect(page.locator('body')).not.toContainText('Vespera Index');

    // Briefing stage
    await startBtn.click();
    await expect(page.getByText(SHARED_TASK_PROMPT)).toBeVisible();
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('briefing-desktop.png'),
      fullPage: true
    });
    const continueStage1Btn = page.getByRole('button', { name: 'Continue to Interface 01' });
    await expect(continueStage1Btn).toBeVisible();
    await continueStage1Btn.click();

    // Stage 1 pre-begin blinding check
    await assertBlindedStageHud(page, 'Interface 01');
    await expect(page.locator('body')).not.toContainText('Aura Brew');
    await expect(page.locator('body')).not.toContainText('Vespera Index');
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('stage1-ready-desktop.png'),
      fullPage: true
    });

    const beginStage1Btn = page.getByRole('button', { name: 'Start Interface 01' });
    await expect(beginStage1Btn).toBeVisible();
    await beginStage1Btn.click();

    await assertBlindedStageHud(page, 'Interface 01');
    await expect(page.getByText(SHARED_TASK_PROMPT)).toBeVisible();

    await page.screenshot({
      path: screenshotPath('stage1-aura-brew-desktop.png'),
      fullPage: true
    });

    // Click decoy and dead-surface elements on Variant A
    await page.getByRole('button', { name: /Initiate Ritual/i }).click();
    await page.getByText('Roast Level 02', { exact: true }).click();

    // Verify experiment continues and complete Variant A
    const variantAGoalBtn = page.getByRole('button', { name: 'Order Single 250g Bag ($22)' });
    await expect(variantAGoalBtn).toBeVisible();
    await variantAGoalBtn.click();

    // Intermission screen
    await expect(page.getByText(SHARED_TASK_PROMPT)).toBeVisible();
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('intermission-desktop.png'),
      fullPage: true
    });
    const continueStage2Btn = page.getByRole('button', { name: 'Continue to Interface 02' });
    await expect(continueStage2Btn).toBeVisible();
    await continueStage2Btn.click();

    // Stage 2 pre-begin blinding check
    await assertBlindedStageHud(page, 'Interface 02');
    await expect(page.locator('body')).not.toContainText('Aura Brew');
    await expect(page.locator('body')).not.toContainText('Vespera Index');

    const beginStage2Btn = page.getByRole('button', { name: 'Start Interface 02' });
    await expect(beginStage2Btn).toBeVisible();
    await beginStage2Btn.click();

    await assertBlindedStageHud(page, 'Interface 02');
    await expect(page.getByText(SHARED_TASK_PROMPT)).toBeVisible();

    await page.screenshot({
      path: screenshotPath('stage2-vespera-index-desktop.png'),
      fullPage: true
    });

    // Complete Variant B
    const variantBGoalBtn = page.getByRole('button', { name: 'Order 1× 250g Bag — $22' });
    await expect(variantBGoalBtn).toBeVisible();
    await variantBGoalBtn.click();

    // Results page assertions
    await expect(page).toHaveURL(/\/results/);
    await expect(
      page.getByRole('heading', { name: 'Aura Brew (AI Spectacle Variant)', level: 3 })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Vespera Index (Swiss-Editorial Utility Variant)', level: 3 })
    ).toBeVisible();
    await expect(page.getByText(/Tested first: Version A/i).first()).toBeVisible();
    await expect(page.getByText('Initiate Ritual').first()).toBeVisible();
    await expect(page.getByText('Roast Level 02').first()).toBeVisible();

    // Signature Interaction: Comparative Attribution Lens + Error Attribution Breakdown
    const errorBreakdown = page.getByTestId('error-breakdown-bars');
    await expect(errorBreakdown).toBeVisible();
    await expect(errorBreakdown).toContainText(/1 Decoy · 1 Dead Surface/i);
    await expect(errorBreakdown).toContainText(/0 Errors/i);

    const inspectABtn = page.getByRole('button', { name: 'Focus Version A' });
    await inspectABtn.click();
    await expect(inspectABtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pl-results-grid')).toHaveAttribute(
      'data-inspected-variant',
      'A',
    );
    await expect(page.getByTestId('lens-attribution-summary')).toContainText(
      /Version A.*2 wrong clicks.*1 distracting button · 1 unclickable spot/i,
    );
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('results-lens-inspected-desktop.png'),
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Show Both' }).click();
    await expect(page.locator('.pl-results-grid')).toHaveAttribute(
      'data-inspected-variant',
      'both',
    );

    // Exercise Results View Tabs (Wrong Clicks -> All Results)
    const diagnosticsTab = page.getByRole('tab', { name: /Wrong Clicks/i });
    await expect(diagnosticsTab).toBeVisible();
    await diagnosticsTab.click();
    await expect(diagnosticsTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('diagnostics-A')).toBeVisible();
    await page.getByRole('tab', { name: 'All Results' }).click();
    await expect(page.getByTestId('cohort-summary')).toBeVisible();

    // Save optional subjective participant opinion (separated from objective metrics)
    const opinionPanel = page.getByTestId('participant-opinion-panel');
    await expect(opinionPanel).toBeVisible();
    await opinionPanel
      .getByLabel(/Which interface felt easier/i)
      .selectOption('Interface 02');
    await opinionPanel
      .getByLabel(/Short reflection/i)
      .fill('Interface 02 order action was unmistakable.');
    await opinionPanel.getByRole('button', { name: 'Save Opinion' }).click();
    await expect(opinionPanel.getByText('Opinion Saved')).toBeVisible();

    const evidenceGrid = page.getByTestId('evidence-distinction-grid');
    await expect(evidenceGrid).toBeVisible();
    await expect(
      evidenceGrid.getByRole('heading', { name: 'What We Measured' })
    ).toBeVisible();
    await expect(
      evidenceGrid.getByRole('heading', { name: 'What You Thought' })
    ).toBeVisible();
    await expect(
      evidenceGrid.getByRole('heading', { name: 'Keep Sample Size in Mind' })
    ).toBeVisible();
    await expect(
      evidenceGrid.getByRole('heading', { name: 'Built-In Fairness Checks' })
    ).toBeVisible();

    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('results-desktop.png'),
      fullPage: true
    });

    // Reload persistence check (objective metrics + subjective opinion + ?order=AB preserved)
    await page.reload();
    await expect(page).toHaveURL(/\/results\?order=AB/);
    await expect(
      page.getByRole('heading', { name: 'Aura Brew (AI Spectacle Variant)', level: 3 })
    ).toBeVisible();
    await expect(
      page.getByText('Interface 02 order action was unmistakable.')
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Vespera Index (Swiss-Editorial Utility Variant)', level: 3 })
    ).toBeVisible();
    await expect(page.getByText('Initiate Ritual').first()).toBeVisible();
    await expect(page.getByText('Roast Level 02').first()).toBeVisible();

    // Downloadable JSON export check
    const exportBtn = page.getByRole('button', { name: 'Export JSON' });
    await expect(exportBtn).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await exportBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('prooflab-results-v1.json');

    const downloadStream = await download.createReadStream();
    expect(downloadStream).not.toBeNull();
    const rawJson = await readStreamText(downloadStream as unknown as AsyncIterable<Uint8Array | string>);
    const exportedJson = JSON.parse(rawJson) as {
      sessions?: Array<{
        presentationOrder?: string;
        variantA?: { incorrectClicks?: Array<{ label: string }> };
      }>;
    };
    expect(Array.isArray(exportedJson.sessions)).toBe(true);
    expect(exportedJson.sessions!.length).toBeGreaterThanOrEqual(1);
    expect(exportedJson.sessions![0].presentationOrder).toBe('AB');
    const exportedLabels =
      exportedJson.sessions![0].variantA?.incorrectClicks?.map((c) => c.label) ?? [];
    expect(exportedLabels).toContain('Initiate Ritual');
    expect(exportedLabels).toContain('Roast Level 02');

    // Clear All Results & confirm permanent deletion
    await page.getByRole('button', { name: 'Clear All Results' }).click();
    await page.getByRole('button', { name: 'Delete Local Results' }).click();
    await expect(page.getByText('No test results recorded yet')).toBeVisible();
    const afterClear = await page.evaluate(() => localStorage.getItem('prooflab.sessions.v1'));
    expect(afterClear).toBeNull();

    // Zero external network requests check
    const expectedOrigin = new URL(page.url()).origin;
    expect(requestUrls.length).toBeGreaterThan(0);
    for (const url of requestUrls) {
      expect(
        url.startsWith(expectedOrigin) ||
          url.startsWith('data:') ||
          url.startsWith('blob:'),
        `Unexpected external request: ${url}`,
      ).toBe(true);
    }
  });

  test('2. Counterbalanced Presentation Ordering (AB then BA)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Session 1 without ?order= -> AB
    await page.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await page.getByRole('button', { name: 'Start Interface 01' }).click();
    await page.getByRole('button', { name: 'Order Single 250g Bag ($22)' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await page.getByRole('button', { name: 'Start Interface 02' }).click();
    await page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();

    await expect(page).toHaveURL(/\/results/);
    await expect(page.getByText(/Tested first: Version A/i).first()).toBeVisible();

    // Session 2 without ?order= -> BA
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await page.getByRole('button', { name: 'Start Interface 01' }).click();
    await page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await page.getByRole('button', { name: 'Start Interface 02' }).click();
    await page.getByRole('button', { name: 'Order Single 250g Bag ($22)' }).click();

    await expect(page).toHaveURL(/\/results/);
    await expect(page.getByText(/Tested first: Version B/i).first()).toBeVisible();
  });

  test('3. Honest Empty State, Task Abandonment + Escape Focus Return, & Incomplete Comparison', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/results');

    // Honest empty state
    await expect(page.getByText('No test results recorded yet')).toBeVisible();
    await expect(page.getByText('0 completed tests')).toBeVisible();
    await expect(page.locator('.pl-speed-bar-fill')).toHaveCount(0);
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('results-empty-desktop.png'),
      fullPage: true
    });

    // Start experiment with ?order=AB and abandon Stage 1 after Escape cancellation check
    await page.goto('/?order=AB');
    await page.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await page.getByRole('button', { name: 'Start Interface 01' }).click();

    // Click a decoy first
    await page.getByRole('button', { name: /Initiate Ritual/i }).click();

    // Open Skip this website modal and test Escape focus return
    const abandonBtn = page.getByRole('button', { name: 'Skip this website' });
    await abandonBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const focusInsideDialog = await page.evaluate(
      () => document.activeElement?.closest('[role="dialog"]') !== null
    );
    expect(focusInsideDialog).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(abandonBtn).toBeFocused();

    // Skip this website and confirm
    await abandonBtn.click();
    await expect(dialog).toBeVisible();
    await page.getByRole('button', { name: 'Yes, skip it' }).click();

    // Complete Stage 2
    await page.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await page.getByRole('button', { name: 'Start Interface 02' }).click();
    await page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();

    await expect(page).toHaveURL(/\/results/);
    await expect(page.getByText('Incomplete (Abandoned)')).toBeVisible();
    await expect(
      page.getByText('N/A (Version A incomplete — speed cannot be compared)')
    ).toBeVisible();
    await expect(page.getByText('Initiate Ritual')).toBeVisible();
  });

  test('4. Keyboard-Only Flow & Reduced Motion', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    await page.goto('/?order=AB');

    // Verify reduced-motion collapses CSS transition duration
    const transitionMs = await page.evaluate(() => {
      const btn = document.querySelector('button');
      if (!btn) return 0;
      const raw = getComputedStyle(btn).transitionDuration;
      return Math.max(
        ...raw.split(',').map((part) => {
          const trimmed = part.trim();
          if (trimmed.endsWith('ms')) return parseFloat(trimmed);
          if (trimmed.endsWith('s')) return parseFloat(trimmed) * 1000;
          return 0;
        })
      );
    });
    expect(transitionMs).toBe(0);

    // Keyboard-only flow from Overview -> Briefing -> Stage 1 -> Intermission -> Stage 2 -> Results
    await tabAndActivate(page, page.getByRole('button', { name: 'Try the 2-minute test' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Continue to Interface 01' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Start Interface 01' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Order Single 250g Bag ($22)' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Continue to Interface 02' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Start Interface 02' }));
    await tabAndActivate(page, page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }));

    await expect(page).toHaveURL(/\/results/);
    await expect(page.locator('.pl-speed-bar-fill').first()).toBeVisible();

    // Verify both runs recorded completionInputMethod: "keyboard"
    const stored = await page.evaluate(() => localStorage.getItem('prooflab.sessions.v1'));
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored!) as Array<{
      variantA: { status: string; completionInputMethod: string };
      variantB: { status: string; completionInputMethod: string };
    }>;
    expect(Array.isArray(parsed)).toBe(true);
    const latest = parsed[parsed.length - 1];
    expect(latest.variantA.status).toBe('completed');
    expect(latest.variantA.completionInputMethod).toBe('keyboard');
    expect(latest.variantB.status).toBe('completed');
    expect(latest.variantB.completionInputMethod).toBe('keyboard');

    // Verify keyboard focus landed visibly on Results heading or primary summary action
    const focusValidOnResults = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body) return false;
      const inMainHeadingOrAction =
        Boolean(active.closest('main')) && active.matches('h1, h2, button, a');
      const style = getComputedStyle(active);
      const hasVisibleOutline =
        style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      return inMainHeadingOrAction && hasVisibleOutline;
    });
    expect(focusValidOnResults).toBe(true);
  });

  test('5. Storage Resilience (corrupted_recovered & QuotaExceededError memory fallback)', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5a: Corrupted localStorage payload recovery
    await page.addInitScript(() => {
      localStorage.setItem('prooflab.sessions.v1', '{corrupted-json');
    });
    await page.goto('/results');
    await expect(page.getByText('No test results recorded yet')).toBeVisible();
    await expect(page.getByText(/unreadable|corrupted|quarantined/i).first()).toBeVisible();

    // 5b: QuotaExceededError memory fallback in a fresh context page
    const context = await page.context().browser()!.newContext();
    const fallbackPage = await context.newPage();
    await fallbackPage.setViewportSize({ width: 1280, height: 800 });

    await fallbackPage.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (this === window.localStorage) {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
    });

    await fallbackPage.goto('/?order=AB');
    await fallbackPage.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await fallbackPage.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await fallbackPage.getByRole('button', { name: 'Start Interface 01' }).click();
    await fallbackPage.getByRole('button', { name: 'Order Single 250g Bag ($22)' }).click();
    await fallbackPage.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await fallbackPage.getByRole('button', { name: 'Start Interface 02' }).click();
    await fallbackPage.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();

    await expect(fallbackPage).toHaveURL(/\/results/);
    await expect(
      fallbackPage.getByRole('heading', { name: 'Aura Brew (AI Spectacle Variant)', level: 3 })
    ).toBeVisible();
    await expect(
      fallbackPage.getByText(/stored in memory|when you close this tab|will not persist/i).first()
    ).toBeVisible();

    await context.close();
  });

  test('6. Mobile Viewport (375x812) & WCAG 2.2 AA Accessibility Audit', async ({ page }) => {
    // 6a: Mobile layout & 44x44 touch target check across all 6 screens
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?order=AB');

    // Overview (mobile)
    await assertNoHorizontalOverflow(page, 'Mobile Overview');
    const mobileStartBtn = page.getByRole('button', { name: 'Try the 2-minute test' });
    await assertMinTouchTarget(mobileStartBtn, 'Mobile Overview Start CTA');
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('overview-mobile.png'),
      fullPage: true
    });
    await mobileStartBtn.click();

    // Briefing (mobile)
    await assertNoHorizontalOverflow(page, 'Mobile Briefing');
    const mobileContinue1Btn = page.getByRole('button', { name: 'Continue to Interface 01' });
    await assertMinTouchTarget(mobileContinue1Btn, 'Mobile Briefing Continue CTA');
    await mobileContinue1Btn.click();

    // Stage 1 pre-begin & active (mobile)
    await assertNoHorizontalOverflow(page, 'Mobile Stage 1 Ready');
    const mobileBegin1Btn = page.getByRole('button', { name: 'Start Interface 01' });
    await assertMinTouchTarget(mobileBegin1Btn, 'Mobile Stage 1 Begin CTA');
    await mobileBegin1Btn.click();

    await assertNoHorizontalOverflow(page, 'Mobile Stage 1 Active');
    await assertMinTouchTarget(
      page.getByRole('button', { name: 'Skip this website' }),
      'Mobile Stage 1 Skip this website'
    );
    const mobileGoalA = page.getByRole('button', { name: 'Order Single 250g Bag ($22)' });
    await assertMinTouchTarget(mobileGoalA, 'Mobile Variant A Goal CTA');
    await mobileGoalA.click();

    // Intermission (mobile)
    await assertNoHorizontalOverflow(page, 'Mobile Intermission');
    const mobileContinue2Btn = page.getByRole('button', { name: 'Continue to Interface 02' });
    await assertMinTouchTarget(mobileContinue2Btn, 'Mobile Intermission Continue CTA');
    await mobileContinue2Btn.click();

    // Stage 2 pre-begin & active (mobile)
    await assertNoHorizontalOverflow(page, 'Mobile Stage 2 Ready');
    const mobileBegin2Btn = page.getByRole('button', { name: 'Start Interface 02' });
    await assertMinTouchTarget(mobileBegin2Btn, 'Mobile Stage 2 Begin CTA');
    await mobileBegin2Btn.click();

    await assertNoHorizontalOverflow(page, 'Mobile Stage 2 Active');
    await assertMinTouchTarget(
      page.getByRole('button', { name: 'Skip this website' }),
      'Mobile Stage 2 Skip this website'
    );
    const mobileGoalB = page.getByRole('button', { name: 'Order 1× 250g Bag — $22' });
    await assertMinTouchTarget(mobileGoalB, 'Mobile Variant B Goal CTA');
    await mobileGoalB.click();

    // Results (mobile)
    await expect(page).toHaveURL(/\/results/);
    await assertNoHorizontalOverflow(page, 'Mobile Results');
    await assertMinTouchTarget(
      page.getByRole('button', { name: 'Focus Version A' }),
      'Mobile Results Comparative Lens Button'
    );
    await assertMinTouchTarget(
      page.getByRole('button', { name: 'Export JSON' }),
      'Mobile Results Export JSON'
    );
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('results-mobile.png'),
      fullPage: true
    });

    // 6b: Desktop WCAG 2.2 AA AxeBuilder audits across Overview, Presentation, Briefing, Stage 1, Abandon Dialog, Stage 2, and Results
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?order=AB');
    await runAxeAudit(page, 'Overview');

    await page.getByRole('button', { name: 'How It Works' }).click();
    await expect(page).toHaveURL(/\/presentation\?order=AB/);
    await expect(
      page.getByRole('heading', {
        name: 'Why Pretty Websites Still Confuse People',
        level: 1
      })
    ).toBeVisible();
    await runAxeAudit(page, 'Presentation');
    await page.screenshot({
      path: screenshotPath('presentation-desktop.png'),
      fullPage: true
    });
    await page.getByRole('button', { name: 'Back to Home' }).click();
    await expect(page).toHaveURL(/\/\?order=AB/);

    await page.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await runAxeAudit(page, 'Briefing');

    await page.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await page.getByRole('button', { name: 'Start Interface 01' }).click();
    await runAxeAudit(page, 'Stage 1 (Variant A)');

    // Abandon Dialog open
    await page.getByRole('button', { name: 'Skip this website' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await runAxeAudit(page, 'Abandon Dialog');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Complete Stage 1 -> Stage 2
    await page.getByRole('button', { name: 'Order Single 250g Bag ($22)' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await page.getByRole('button', { name: 'Start Interface 02' }).click();
    await runAxeAudit(page, 'Stage 2 (Variant B)');

    // Complete Stage 2 -> Results
    await page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();
    await expect(page).toHaveURL(/\/results/);
    await runAxeAudit(page, 'Results');

    await page.getByRole('button', { name: 'Focus Version A' }).click();
    await runAxeAudit(page, 'Results Focused Version A');
  });

  test('7. Multi-Viewport Matrix (1440px, 768px Tablet, 390px, 320px), 200% Text Scaling & Color Scheme Check', async ({
    page
  }) => {
    // Seed one session cleanly via ?order=AB then inspect every viewport width + 200% text resize
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?order=AB');
    await assertNoHorizontalOverflow(page, 'Desktop 1440 Overview');
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('overview-desktop-1440.png'),
      fullPage: true
    });
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page, 'Tablet 768 Overview');
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('overview-tablet-768.png'),
      fullPage: true
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Try the 2-minute test' }).click();
    await expect(page.getByRole('button', { name: 'How It Works' })).toBeDisabled();
    await page.getByRole('button', { name: 'Continue to Interface 01' }).click();
    await expect(page.getByRole('button', { name: 'How It Works' })).toBeDisabled();
    await page.getByRole('button', { name: 'Start Interface 01' }).click();
    await page.getByRole('button', { name: 'Order Single 250g Bag ($22)' }).click();
    await page.getByRole('button', { name: 'Continue to Interface 02' }).click();
    await page.getByRole('button', { name: 'Start Interface 02' }).click();
    await page.getByRole('button', { name: 'Order 1× 250g Bag — $22' }).click();

    await expect(page).toHaveURL(/\/results/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const widths = [
      { width: 1440, height: 900, name: 'Desktop 1440' },
      { width: 768, height: 1024, name: 'Tablet 768' },
      { width: 390, height: 844, name: 'Mobile 390' },
      { width: 320, height: 568, name: 'Mobile 320' }
    ];

    for (const vp of widths) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `${vp.name} Results`);
      await assertMinTouchTarget(
        page.getByRole('button', { name: 'Focus Version A' }),
        `${vp.name} Focus Version A Lens`,
      );
      if (vp.width === 1440) {
        await waitForAnimations(page);
        await page.screenshot({
          path: screenshotPath('results-desktop-1440.png'),
          fullPage: true
        });
      }
      if (vp.width === 768) {
        await waitForAnimations(page);
        await page.screenshot({
          path: screenshotPath('results-tablet-768.png'),
          fullPage: true
        });
      }
      if (vp.width === 320) {
        await waitForAnimations(page);
        await page.screenshot({
          path: screenshotPath('results-mobile-320.png'),
          fullPage: true
        });
      }
    }

    // Overview at 320px + 200% root font scaling + OS dark color-scheme preference
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await assertNoHorizontalOverflow(page, 'Mobile 320 Overview');
    await assertMinTouchTarget(
      page.getByRole('button', { name: 'Try the 2-minute test' }),
      'Mobile 320 Overview Start CTA'
    );
    await waitForAnimations(page);
    await page.screenshot({
      path: screenshotPath('overview-mobile-320.png'),
      fullPage: true
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await assertNoHorizontalOverflow(page, 'Desktop 200% Text Scaling Overview');
    await page.emulateMedia({ colorScheme: 'dark' });
    await runAxeAudit(page, 'OS Dark Preference Light-Surface Overview');
  });

  test('8. ProofLab 3.0 Site Audits (3 Tabs, Click Test & /click-test) Desktop + Mobile 375/320 + WCAG 2.2 AA', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // Simulate Cloudflare Pages Edge /api/prooflab/audits response during static vite preview
    await page.route('**/api/prooflab/audits', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ schemaVersion: '2.0', mode: 'public-edge', runs: [] }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/audits');
    await expect(page.getByRole('heading', { level: 1, name: /Compare Any Two Websites/i })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Desktop 1280 /audits');
    await runAxeAudit(page, 'Desktop 1280 /audits');

    // Verify 3rd tab ("Ask Real People (Click Test)") and run full blinded demo flow
    const clickTestTab = page.getByRole('tab', { name: /Ask Real People/i });
    await expect(clickTestTab).toBeVisible();
    await clickTestTab.click();
    await runAxeAudit(page, 'Desktop /audits Click Test tab');

    await page.getByRole('button', { name: 'Try Demo Mockups' }).click();
    await page.getByRole('button', { name: 'Run Blinded Click Test Now' }).click();
    await page.getByTestId('click-stage-surface-stage_1').click();
    await page.getByTestId('click-stage-surface-stage_2').click();
    await expect(page.getByTestId('human-click-results')).toBeVisible();
    await runAxeAudit(page, 'Desktop /audits Human Click Results');

    // Mobile 375px and 320px checks on /audits 3-tab layout & /click-test route
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page, 'Mobile 375 /audits Click Test Results');
    await runAxeAudit(page, 'Mobile 375 /audits');

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/click-test');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile 320 /click-test');
    await runAxeAudit(page, 'Mobile 320 /click-test');

    expect(consoleErrors).toEqual([]);
  });
});
