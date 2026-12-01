import type { Page } from 'playwright-core';
import type { BoundingBoxPct } from '@prooflab/core';

/**
 * Measures normalized full-page percentage bounding boxes (0-100) for a list of
 * CSS/Playwright selectors on the current document so UI pins align with fullPage PNG screenshots.
 */
export async function measureSelectorsBoundingBoxPct(
  page: Page,
  selectors: readonly string[],
): Promise<Record<string, BoundingBoxPct>> {
  const cleanSelectors = Array.from(
    new Set(selectors.map((s) => s.trim()).filter((s) => s.length > 0)),
  ).slice(0, 60);

  if (cleanSelectors.length === 0) {
    return {};
  }

  return page.evaluate((inputSelectors) => {
    const docWidth = Math.max(
      document.documentElement.scrollWidth,
      document.body ? document.body.scrollWidth : 0,
      window.innerWidth,
      1,
    );
    const docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
      window.innerHeight,
      1,
    );
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;

    const clamp = (val: number, min: number, max: number) =>
      Math.max(min, Math.min(max, Math.round(val * 100) / 100));

    const out: Record<
      string,
      { xPct: number; yPct: number; wPct: number; hPct: number }
    > = {};

    for (const sel of inputSelectors) {
      let el: Element | null = null;
      try {
        el = document.querySelector(sel);
      } catch {
        // Ignore non-CSS pseudo selectors cleanly
        continue;
      }
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const absLeft = rect.left + scrollX;
      const absTop = rect.top + scrollY;
      out[sel] = {
        xPct: clamp((absLeft / docWidth) * 100, 0, 99),
        yPct: clamp((absTop / docHeight) * 100, 0, 99),
        wPct: clamp((rect.width / docWidth) * 100, 1, 100),
        hPct: clamp((rect.height / docHeight) * 100, 1, 100),
      };
    }

    return out;
  }, cleanSelectors);
}
