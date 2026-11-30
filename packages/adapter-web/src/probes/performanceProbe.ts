import type { Page } from 'playwright-core';
import type {
  LighthouseSummary,
  ViewportPerformanceSample,
  ViewportPreset,
} from '@prooflab/core';

export interface PerformanceTracker {
  getExternalRequestCount: () => number;
  getTrackedResponseBytes: () => number;
  detach: () => void;
}

interface InPagePerfState {
  lcpMs: number | null;
  cls: number;
  clsObserved: boolean;
  inpMs: number | null;
}

declare global {
  interface Window {
    __prooflabPerf?: InPagePerfState;
  }
}

export async function installPerformanceTracker(
  page: Page,
  resolvedOrigin: string,
): Promise<PerformanceTracker> {
  const targetOrigin = new URL(resolvedOrigin).origin;
  let externalRequestCount = 0;
  let trackedResponseBytes = 0;

  await page.addInitScript(() => {
    const state: InPagePerfState = {
      lcpMs: null,
      cls: 0,
      clsObserved: false,
      inpMs: null,
    };
    window.__prooflabPerf = state;

    if (typeof PerformanceObserver === 'undefined') {
      return;
    }

    try {
      const lcpObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          state.lcpMs = last.startTime;
        }
      });
      lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      // Unsupported entry type
    }

    try {
      const clsObserver = new PerformanceObserver((list) => {
        state.clsObserved = true;
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value?: number;
            hadRecentInput?: boolean;
          };
          if (!shift.hadRecentInput && typeof shift.value === 'number') {
            state.cls += shift.value;
          }
        }
      });
      clsObserver.observe({ type: 'layout-shift', buffered: true });
      state.clsObserved = true;
    } catch {
      // Unsupported entry type
    }

    try {
      const inpObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const evt = entry as PerformanceEntry & { interactionId?: number };
          if (typeof evt.interactionId === 'number' && evt.interactionId > 0) {
            state.inpMs =
              state.inpMs === null
                ? evt.duration
                : Math.max(state.inpMs, evt.duration);
          }
        }
      });
      inpObserver.observe({
        type: 'event',
        buffered: true,
        durationThreshold: 16,
      } as PerformanceObserverInit);
    } catch {
      // Unsupported entry type
    }
  });

  const onRequest = (req: { url: () => string }) => {
    try {
      const parsed = new URL(req.url());
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.origin !== targetOrigin
      ) {
        externalRequestCount += 1;
      }
    } catch {
      // Ignore non-standard URLs (data:, blob:, about:)
    }
  };

  const onResponse = (res: { headers: () => Record<string, string> }) => {
    const contentLength = res.headers()['content-length'];
    if (contentLength) {
      const parsed = Number.parseInt(contentLength, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        trackedResponseBytes += parsed;
      }
    }
  };

  page.on('request', onRequest);
  page.on('response', onResponse);

  return {
    getExternalRequestCount: () => externalRequestCount,
    getTrackedResponseBytes: () => trackedResponseBytes,
    detach: () => {
      page.off('request', onRequest);
      page.off('response', onResponse);
    },
  };
}

async function resolveOptionalLighthouse(): Promise<LighthouseSummary> {
  const pkgName = 'lighthouse';
  try {
    const mod = (await import(pkgName)) as Record<string, unknown>;
    if (!mod || (!('default' in mod) && typeof mod !== 'function')) {
      return {
        accessibility: null,
        bestPractices: null,
        seo: null,
        performance: null,
        note: 'Optional "lighthouse" package could not be initialized cleanly; no Lighthouse scores were fabricated.',
      };
    }
    return {
      accessibility: null,
      bestPractices: null,
      seo: null,
      performance: null,
      note: 'Optional "lighthouse" package is installed, but isolated Playwright runs do not expose a public CDP debugging port by default; no Lighthouse scores were fabricated.',
    };
  } catch {
    return {
      accessibility: null,
      bestPractices: null,
      seo: null,
      performance: null,
      note: 'Optional "lighthouse" package is not installed in this environment. Install "lighthouse" to enable Lighthouse lab category audits; no scores were fabricated.',
    };
  }
}

export async function collectPerformanceSample(
  page: Page,
  options: {
    route: string;
    viewport: ViewportPreset;
    includeLighthouse: boolean;
    tracker: PerformanceTracker;
  },
): Promise<ViewportPerformanceSample> {
  // Let initial paint & buffered PerformanceObserver callbacks settle
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          setTimeout(resolve, 60);
        });
      }),
  );

  const metrics = await page.evaluate(() => {
    const state = window.__prooflabPerf;
    const navEntries = performance.getEntriesByType(
      'navigation',
    ) as PerformanceNavigationTiming[];
    const nav = navEntries[0];
    const domContentLoadedMs =
      nav && Number.isFinite(nav.domContentLoadedEventEnd) && nav.domContentLoadedEventEnd >= 0
        ? Math.max(0, nav.domContentLoadedEventEnd - nav.startTime)
        : null;

    let transferBytes = 0;
    if (nav) {
      transferBytes += nav.transferSize > 0 ? nav.transferSize : nav.encodedBodySize || 0;
    }
    const resourceEntries = performance.getEntriesByType(
      'resource',
    ) as PerformanceResourceTiming[];
    for (const res of resourceEntries) {
      transferBytes += res.transferSize > 0 ? res.transferSize : res.encodedBodySize || 0;
    }

    return {
      lcpMs:
        state && typeof state.lcpMs === 'number' && Number.isFinite(state.lcpMs)
          ? Math.max(0, Math.round(state.lcpMs * 100) / 100)
          : null,
      cls:
        state && state.clsObserved && Number.isFinite(state.cls)
          ? Math.max(0, Math.round(state.cls * 10_000) / 10_000)
          : null,
      inpMs:
        state && typeof state.inpMs === 'number' && Number.isFinite(state.inpMs)
          ? Math.max(0, Math.round(state.inpMs * 100) / 100)
          : null,
      domContentLoadedMs:
        domContentLoadedMs !== null
          ? Math.round(domContentLoadedMs * 100) / 100
          : null,
      transferBytes: Math.max(0, Math.round(transferBytes)),
    };
  });

  const trackedBytes = options.tracker.getTrackedResponseBytes();
  const effectiveTransferBytes =
    metrics.transferBytes > 0
      ? metrics.transferBytes
      : trackedBytes > 0
        ? trackedBytes
        : 0;

  let lighthouse: LighthouseSummary | undefined;
  if (options.includeLighthouse) {
    lighthouse = await resolveOptionalLighthouse();
  }

  return {
    route: options.route,
    viewport: options.viewport.name,
    kind: 'lab',
    environment: `local-chromium-${options.viewport.name}`,
    lcpMs: metrics.lcpMs,
    cls: metrics.cls,
    inpMs: metrics.inpMs,
    domContentLoadedMs: metrics.domContentLoadedMs,
    transferBytes: effectiveTransferBytes,
    externalRequestCount: options.tracker.getExternalRequestCount(),
    ...(lighthouse ? { lighthouse } : {}),
  };
}
