import {
  ProofLabEngine,
  type TargetPlatformAdapter,
} from '@prooflab/core';
import { createWebPlaywrightAdapter } from '@prooflab/adapter-web';

/**
 * Creates a ProofLabEngine pre-registered with the web Playwright adapter.
 * Falls back to a lazy delegate if `@prooflab/adapter-web` defers initialization.
 */
export function createDefaultEngine(): ProofLabEngine {
  const engine = new ProofLabEngine();
  try {
    engine.registerAdapter(createWebPlaywrightAdapter());
  } catch {
    let cached: TargetPlatformAdapter | null = null;
    const resolveAdapter = (): TargetPlatformAdapter => {
      if (!cached) {
        cached = createWebPlaywrightAdapter();
      }
      return cached;
    };
    engine.registerAdapter({
      id: 'web-playwright',
      platform: 'web',
      supportStatus: 'supported',
      capabilities: {
        automatedTasks: true,
        accessibilityTree: true,
        axeRules: true,
        responsiveViewports: true,
        webVitals: true,
        lighthouse: true,
        screenshots: true,
      },
      async executeAudit(request) {
        return resolveAdapter().executeAudit(request);
      },
      async dispose() {
        if (cached) {
          await cached.dispose();
        }
      },
    });
  }
  return engine;
}
