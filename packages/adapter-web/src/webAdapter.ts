import fs from 'node:fs/promises';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import {
  ProofLabError,
  sanitizeUrlForReport,
  validateTargetUrl,
  type A11yTreeSnapshot,
  type AccessibilityFinding,
  type AdapterAuditOutput,
  type AdapterAuditRequest,
  type FlowStep,
  type HeuristicFinding,
  type TargetPlatformAdapter,
  type TaskScenarioResult,
  type ViewportPerformanceSample,
  type ViewportPreset,
} from '@prooflab/core';
import { ScreenshotManager, sanitizeSlug } from './masking.js';
import { runAccessibilityProbe } from './probes/accessibilityProbe.js';
import { captureA11yTreeSnapshot } from './probes/a11yTreeProbe.js';
import {
  probeOpenModalOnPage,
  runBehavioralTrapsProbe,
} from './probes/behavioralTrapsProbe.js';
import { runHeuristicsProbe } from './probes/heuristicsProbe.js';
import {
  collectPerformanceSample,
  installPerformanceTracker,
} from './probes/performanceProbe.js';
import { executeTaskScenario } from './probes/taskExecutor.js';
import {
  startEphemeralStaticServer,
  type EphemeralStaticServer,
} from './staticServer.js';

async function assertTargetReachable(
  rawUrl: string,
  timeoutMs: number,
): Promise<void> {
  const controller = new AbortController();
  const effectiveTimeout = Math.max(500, Math.min(timeoutMs, 3500));
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  try {
    const response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
    });
    // Any HTTP status (even 404/401/500) proves the target server is reachable
    await response.body?.cancel().catch(() => {});
  } catch (err) {
    const cause =
      err instanceof Error
        ? err.name === 'AbortError'
          ? `timed out after ${effectiveTimeout}ms`
          : err.message
        : String(err);

    const safeUrl = sanitizeUrlForReport(rawUrl);
    throw new ProofLabError(
      'TARGET_UNREACHABLE',
      `Target URL "${safeUrl}" is unreachable (${cause}).`,
      {
        hint: 'Start your app dev server first (for example, npm run dev) and verify the URL/port matches, or pass staticDir to audit static HTML directly.',
        details: {
          targetUrl: safeUrl,
          reason: cause,
        },
      },
    );
  } finally {
    clearTimeout(timer);
  }
}

async function executeInlineFlowSteps(options: {
  page: import('playwright-core').Page;
  steps: FlowStep[];
  route: string;
  viewport: ViewportPreset;
  allowInteractiveTriggers: boolean;
  screenshotPath?: string;
}): Promise<{
  taskResult: TaskScenarioResult;
  modalFindings: HeuristicFinding[];
}> {
  const started = Date.now();
  const modalFindings: HeuristicFinding[] = [];
  let completed = 0;

  for (let i = 0; i < options.steps.length; i += 1) {
    const step = options.steps[i]!;
    const label =
      step.description?.trim() ||
      `${step.action}${step.selector ? ` ${step.selector}` : ''}${step.key ? ` ${step.key}` : ''}`;

    if (step.mutating && !options.allowInteractiveTriggers) {
      return {
        taskResult: {
          scenarioId: `flow-steps-${sanitizeSlug(options.route)}-${sanitizeSlug(options.viewport.name)}`,
          name: `Inline Flow (${options.steps.length} step${options.steps.length === 1 ? '' : 's'})`,
          userGoal: 'Execute interactive flow steps',
          route: options.route,
          viewport: options.viewport.name,
          status: 'blocked',
          durationMs: Math.max(1, Date.now() - started),
          stepsCompleted: completed,
          totalSteps: options.steps.length,
          failedStepIndex: i,
          failedStepDescription: label,
          failureReason:
            'Step marked mutating=true on a non-loopback origin without allowMutations=true.',
          consoleErrors: [],
          networkErrors: [],
          ...(options.screenshotPath ? { screenshotPath: options.screenshotPath } : {}),
        },
        modalFindings,
      };
    }

    try {
      switch (step.action) {
        case 'click': {
          if (!step.selector) throw new Error('flow click step requires selector');
          await options.page.locator(step.selector).first().click({ timeout: 5000 });
          break;
        }
        case 'fill': {
          if (!step.selector) throw new Error('flow fill step requires selector');
          await options.page.locator(step.selector).first().fill(step.value ?? '', { timeout: 5000 });
          break;
        }
        case 'press': {
          const key = step.key ?? 'Enter';
          if (step.selector) {
            await options.page.locator(step.selector).first().press(key, { timeout: 5000 });
          } else {
            await options.page.keyboard.press(key);
          }
          break;
        }
        case 'openModal': {
          const sel =
            step.selector ??
            '[aria-haspopup="dialog"], [data-modal-trigger], [data-dialog-trigger]';
          const trapFindings = await probeOpenModalOnPage(
            options.page,
            sel,
            options.route,
            options.viewport,
            options.screenshotPath,
          );
          modalFindings.push(...trapFindings);
          break;
        }
        case 'expectVisible': {
          if (!step.selector) throw new Error('flow expectVisible step requires selector');
          await options.page.locator(step.selector).first().waitFor({ state: 'visible', timeout: 5000 });
          break;
        }
      }
      completed += 1;
    } catch (err: unknown) {
      return {
        taskResult: {
          scenarioId: `flow-steps-${sanitizeSlug(options.route)}-${sanitizeSlug(options.viewport.name)}`,
          name: `Inline Flow (${options.steps.length} step${options.steps.length === 1 ? '' : 's'})`,
          userGoal: 'Execute interactive flow steps',
          route: options.route,
          viewport: options.viewport.name,
          status: 'failed',
          durationMs: Math.max(1, Date.now() - started),
          stepsCompleted: completed,
          totalSteps: options.steps.length,
          failedStepIndex: i,
          failedStepDescription: label,
          failureReason: err instanceof Error ? err.message : String(err),
          consoleErrors: [],
          networkErrors: [],
          ...(options.screenshotPath ? { screenshotPath: options.screenshotPath } : {}),
        },
        modalFindings,
      };
    }
  }

  return {
    taskResult: {
      scenarioId: `flow-steps-${sanitizeSlug(options.route)}-${sanitizeSlug(options.viewport.name)}`,
      name: `Inline Flow (${options.steps.length} step${options.steps.length === 1 ? '' : 's'})`,
      userGoal: 'Execute interactive flow steps',
      route: options.route,
      viewport: options.viewport.name,
      status: 'passed',
      durationMs: Math.max(1, Date.now() - started),
      stepsCompleted: completed,
      totalSteps: options.steps.length,
      consoleErrors: [],
      networkErrors: [],
      ...(options.screenshotPath ? { screenshotPath: options.screenshotPath } : {}),
    },
    modalFindings,
  };
}

export function createWebPlaywrightAdapter(): TargetPlatformAdapter {
  const activeBrowsers = new Set<Browser>();
  const activeServers = new Set<EphemeralStaticServer>();

  return {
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

    async executeAudit(
      request: AdapterAuditRequest,
    ): Promise<AdapterAuditOutput> {
      const deadlineMs = Date.now() + request.policy.maxRunDurationMs;
      const assertWithinDeadline = (phase: string): void => {
        if (Date.now() > deadlineMs) {
          throw new ProofLabError(
            'EXECUTION_TIMEOUT',
            `Web audit exceeded maxRunDurationMs (${request.policy.maxRunDurationMs}ms) during ${phase}.`,
            {
              hint: 'Reduce the number of routes, viewports, or scenarios, or increase maxRunDurationMs.',
            },
          );
        }
      };

      let staticServer: EphemeralStaticServer | undefined;
      let browser: Browser | undefined;
      let resolvedOrigin: string;

      // 1. Validate & check reachability BEFORE launching Playwright
      if (request.targetUrl) {
        const { url } = validateTargetUrl(
          request.targetUrl,
          request.policy.allowedOrigins,
        );
        await assertTargetReachable(
          url.toString(),
          Math.max(500, deadlineMs - Date.now()),
        );
        resolvedOrigin = url.origin;
      } else if (request.staticDir) {
        staticServer = await startEphemeralStaticServer(request.staticDir);
        activeServers.add(staticServer);
        resolvedOrigin = staticServer.origin;
      } else {
        throw new ProofLabError(
          'INVALID_INPUT',
          'Web adapter requires either targetUrl or staticDir.',
          {
            hint: 'Provide targetUrl for a running server or staticDir for static HTML files.',
          },
        );
      }

      const openContexts = new Set<BrowserContext>();

      try {
        await fs.mkdir(request.artifactDir, { recursive: true });
        assertWithinDeadline('browser startup');

        browser = await chromium.launch({
          headless: true,
          ...(request.browserExecutablePath
            ? { executablePath: request.browserExecutablePath }
            : {}),
        });
        activeBrowsers.add(browser);

        const browserVersion = browser.version();
        const screenshotManager = new ScreenshotManager(
          request.artifactDir,
          request.policy.maxScreenshots,
          request.redactor,
        );

        const routesToAudit = request.spec.routes.slice(
          0,
          request.policy.maxRoutes,
        );
        const routesAudited: string[] = [];
        const accessibilityViolations: AccessibilityFinding[] = [];
        const performanceMeasurements: ViewportPerformanceSample[] = [];
        const heuristicObservations: HeuristicFinding[] = [];
        const automatedTaskChecks: TaskScenarioResult[] = [];
        const a11yTreeSnapshots: A11yTreeSnapshot[] = [];

        const isOriginLoopback = (() => {
          try {
            const parsed = new URL(resolvedOrigin);
            const host = parsed.hostname.toLowerCase();
            return (
              host === '127.0.0.1' ||
              host === 'localhost' ||
              host === '::1' ||
              host === '[::1]' ||
              host.endsWith('.localhost')
            );
          } catch {
            return false;
          }
        })();
        const allowInteractiveTriggers =
          isOriginLoopback || request.policy.allowMutations;

        // 2. Audit every route x viewport
        for (const route of routesToAudit) {
          assertWithinDeadline(`route "${route}"`);

          const routeUrl = /^https?:\/\//i.test(route)
            ? validateTargetUrl(route, request.policy.allowedOrigins).url.toString()
            : new URL(route, resolvedOrigin).toString();

          for (const viewport of request.spec.viewports) {
            assertWithinDeadline(`route "${route}" at ${viewport.name}`);

            const context = await browser.newContext({
              viewport: {
                width: viewport.width,
                height: viewport.height,
              },
              isMobile: viewport.isMobile,
              hasTouch: viewport.isMobile,
            });
            openContexts.add(context);

            try {
              const page = await context.newPage();
              page.on('dialog', (dialog) => {
                void dialog.dismiss().catch(() => {});
              });

              const perfTracker = request.spec.checks.performance
                ? await installPerformanceTracker(page, resolvedOrigin)
                : null;

              const navTimeout = Math.max(
                1000,
                Math.min(20_000, deadlineMs - Date.now()),
              );

              await page.goto(routeUrl, {
                waitUntil: 'load',
                timeout: navTimeout,
              });

              // Allow module scripts and initial paint to settle
              await page.evaluate(
                () =>
                  new Promise<void>((resolve) =>
                    requestAnimationFrame(() => resolve()),
                  ),
              );

              if (perfTracker) {
                const sample = await collectPerformanceSample(page, {
                  route,
                  viewport,
                  includeLighthouse: request.spec.checks.includeLighthouse,
                  tracker: perfTracker,
                });
                performanceMeasurements.push(sample);
                perfTracker.detach();
              }

              let screenshotPath: string | undefined;
              if (request.spec.checks.screenshots) {
                screenshotPath = await screenshotManager.capture({
                  page,
                  route,
                  viewport: viewport.name,
                  label: `${route} (${viewport.name})`,
                  filename: `${sanitizeSlug(route)}-${sanitizeSlug(viewport.name)}.png`,
                  fullPage: true,
                });
              }

              if (request.spec.checks.a11yTree !== false) {
                const treeSnapshot = await captureA11yTreeSnapshot(
                  page,
                  route,
                  viewport.name,
                );
                a11yTreeSnapshots.push(treeSnapshot);
              }

              if (request.flowSteps && request.flowSteps.length > 0) {
                const flowOut = await executeInlineFlowSteps({
                  page,
                  steps: request.flowSteps,
                  route,
                  viewport,
                  allowInteractiveTriggers,
                  screenshotPath,
                });
                automatedTaskChecks.push(flowOut.taskResult);
                heuristicObservations.push(...flowOut.modalFindings);
              }

              const heuristics = await runHeuristicsProbe({
                page,
                route,
                viewport,
                checks: request.spec.checks,
                screenshotPath,
              });
              heuristicObservations.push(...heuristics);

              if (request.spec.checks.behavioralTraps !== false) {
                const behavioralTraps = await runBehavioralTrapsProbe({
                  page,
                  route,
                  viewport,
                  screenshotPath,
                  allowInteractiveTriggers,
                });
                heuristicObservations.push(...behavioralTraps);
              }

              const a11y = await runAccessibilityProbe({
                page,
                route,
                viewport,
                checks: request.spec.checks,
                screenshotPath,
                redactor: request.redactor,
              });
              accessibilityViolations.push(...a11y.accessibilityViolations);
              heuristicObservations.push(...a11y.heuristicObservations);
            } finally {
              openContexts.delete(context);
              await context.close().catch(() => {});
            }
          }

          if (!routesAudited.includes(route)) {
            routesAudited.push(route);
          }
        }

        // 3. Execute automated BDD task scenarios
        const defaultViewport = request.spec.viewports[0]!;
        for (const scenario of request.spec.scenarios) {
          assertWithinDeadline(`task scenario "${scenario.id}"`);

          const scenarioViewport =
            (scenario.viewport
              ? request.spec.viewports.find((v) => v.name === scenario.viewport)
              : undefined) ?? defaultViewport;

          const taskOut = await executeTaskScenario({
            browser,
            scenario,
            viewport: scenarioViewport,
            resolvedOrigin,
            policy: request.policy,
            redactor: request.redactor,
            screenshotManager,
            deadlineMs,
          });

          automatedTaskChecks.push(taskOut.result);
          heuristicObservations.push(...taskOut.heuristicObservations);
          if (!routesAudited.includes(scenario.route)) {
            routesAudited.push(scenario.route);
          }
        }

        return {
          resolvedOrigin,
          routesAudited,
          automatedTaskChecks,
          accessibilityViolations,
          performanceMeasurements,
          heuristicObservations,
          a11yTreeSnapshots,
          artifacts: screenshotManager.getArtifacts(),
          browserName: 'chromium',
          browserVersion,
        };
      } finally {
        for (const ctx of openContexts) {
          await ctx.close().catch(() => {});
        }
        openContexts.clear();

        if (browser) {
          activeBrowsers.delete(browser);
          await browser.close().catch(() => {});
        }
        if (staticServer) {
          activeServers.delete(staticServer);
          await staticServer.close().catch(() => {});
        }
      }
    },

    async dispose(): Promise<void> {
      const browsers = Array.from(activeBrowsers);
      activeBrowsers.clear();
      for (const b of browsers) {
        await b.close().catch(() => {});
      }

      const servers = Array.from(activeServers);
      activeServers.clear();
      for (const s of servers) {
        await s.close().catch(() => {});
      }
    },
  };
}
