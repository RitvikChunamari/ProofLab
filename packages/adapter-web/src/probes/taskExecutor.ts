import type { Browser, Page } from 'playwright-core';
import {
  ProofLabError,
  validateTargetUrl,
  type HeuristicFinding,
  type ResolvedSecurityPolicy,
  type ScenarioStep,
  type SecretRedactor,
  type TaskScenario,
  type TaskScenarioResult,
  type ViewportPreset,
} from '@prooflab/core';
import { sanitizeSlug, type ScreenshotManager } from '../masking.js';

export interface ExecuteTaskScenarioInput {
  browser: Browser;
  scenario: TaskScenario;
  viewport: ViewportPreset;
  resolvedOrigin: string;
  policy: ResolvedSecurityPolicy;
  redactor: SecretRedactor;
  screenshotManager: ScreenshotManager;
  deadlineMs: number;
}

export interface ExecuteTaskScenarioOutput {
  result: TaskScenarioResult;
  heuristicObservations: HeuristicFinding[];
}

interface ClickSnapshot {
  selector: string;
  stepIndex: number;
  beforeUrl: string;
  beforeDomSignature: string;
}

function describeStep(step: ScenarioStep): string {
  if (step.description && step.description.trim().length > 0) {
    return step.description.trim();
  }
  switch (step.action) {
    case 'goto':
      return `goto ${step.url}`;
    case 'click':
      return `click ${step.selector}${step.inputMethod === 'keyboard' ? ' (keyboard)' : ''}`;
    case 'fill':
      return `fill ${step.selector}`;
    case 'select':
      return `select ${step.selector}`;
    case 'press':
      return `press ${step.key}${step.selector ? ` on ${step.selector}` : ''}`;
    case 'expectVisible':
      return `expectVisible ${step.selector}`;
    case 'expectText':
      return `expectText "${step.contains}" in ${step.selector}`;
    case 'expectUrl':
      return `expectUrl contains "${step.contains}"`;
  }
}

async function captureDomSignature(page: Page): Promise<string> {
  return page.evaluate(() => {
    const body = document.body;
    if (!body) return '';
    const alerts = Array.from(
      document.querySelectorAll('[role="alert"], [aria-live]'),
    )
      .map((el) => el.textContent?.trim() ?? '')
      .join('|');
    return `${body.innerHTML.length}::${body.innerText}::${alerts}::${body.innerHTML}`;
  });
}

function resolveStepUrl(
  rawUrl: string,
  resolvedOrigin: string,
  policy: ResolvedSecurityPolicy,
): string {
  const fullUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : new URL(rawUrl, resolvedOrigin).toString();
  validateTargetUrl(fullUrl, policy.allowedOrigins);
  return fullUrl;
}

async function waitForExpectedText(
  page: Page,
  selector: string,
  contains: string,
  timeoutMs: number,
): Promise<void> {
  const started = Date.now();
  const locator = page.locator(selector).first();
  let lastObservedText = '';

  while (Date.now() - started < timeoutMs) {
    try {
      const count = await locator.count();
      if (count > 0) {
        const text = (await locator.textContent({ timeout: 250 })) ?? '';
        lastObservedText = text.trim();
        if (text.includes(contains)) {
          return;
        }
      }
    } catch {
      // keep polling until timeout
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }

  throw new Error(
    `Expected element "${selector}" to contain text "${contains}" within ${timeoutMs}ms (observed: "${lastObservedText.slice(0, 120)}").`,
  );
}

async function waitForExpectedUrl(
  page: Page,
  contains: string,
  timeoutMs: number,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (page.url().includes(contains)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error(
    `Expected URL to contain "${contains}" within ${timeoutMs}ms (current URL: "${page.url()}").`,
  );
}

export async function executeTaskScenario(
  input: ExecuteTaskScenarioInput,
): Promise<ExecuteTaskScenarioOutput> {
  const startedAt = Date.now();
  const steps = input.scenario.steps.slice(0, input.policy.maxStepsPerScenario);
  const consoleErrors: string[] = [];
  const networkErrors: string[] = [];
  const dialogNotes: string[] = [];
  const heuristicObservations: HeuristicFinding[] = [];

  const context = await input.browser.newContext({
    viewport: {
      width: input.viewport.width,
      height: input.viewport.height,
    },
    isMobile: input.viewport.isMobile,
    hasTouch: input.viewport.isMobile,
  });

  try {
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(input.redactor.redactString(msg.text()));
      }
    });

    page.on('pageerror', (err) => {
      consoleErrors.push(
        input.redactor.redactString(err.message || String(err)),
      );
    });

    page.on('response', (res) => {
      if (res.status() >= 400) {
        networkErrors.push(
          input.redactor.redactString(
            `${res.status()} ${res.request().method()} ${res.url()}`,
          ),
        );
      }
    });

    page.on('requestfailed', (req) => {
      networkErrors.push(
        input.redactor.redactString(
          `REQUEST_FAILED ${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'network error'})`,
        ),
      );
    });

    page.on('dialog', (dialog) => {
      dialogNotes.push(
        input.redactor.redactString(
          `Auto-dismissed ${dialog.type()} dialog: ${dialog.message()}`,
        ),
      );
      void dialog.dismiss().catch(() => {});
    });

    const getStepTimeout = (requested?: number): number => {
      const remaining = input.deadlineMs - Date.now();
      if (remaining <= 0) {
        throw new ProofLabError(
          'EXECUTION_TIMEOUT',
          `Audit run exceeded maxRunDurationMs (${input.policy.maxRunDurationMs}ms) during task "${input.scenario.id}".`,
        );
      }
      return Math.max(250, Math.min(requested ?? 3500, remaining));
    };

    // Navigate to scenario route initially unless step 0 is already a goto
    if (steps[0]?.action !== 'goto') {
      const initialUrl = resolveStepUrl(
        input.scenario.route,
        input.resolvedOrigin,
        input.policy,
      );
      await page.goto(initialUrl, {
        waitUntil: 'load',
        timeout: getStepTimeout(15_000),
      });
    }

    let stepsCompleted = 0;
    let lastClick: ClickSnapshot | null = null;

    for (let idx = 0; idx < steps.length; idx += 1) {
      const step = steps[idx]!;
      const stepDesc = describeStep(step);

      try {
        switch (step.action) {
          case 'goto': {
            const targetUrl = resolveStepUrl(
              step.url,
              input.resolvedOrigin,
              input.policy,
            );
            await page.goto(targetUrl, {
              waitUntil: 'load',
              timeout: getStepTimeout(15_000),
            });
            lastClick = null;
            break;
          }
          case 'click': {
            const timeout = getStepTimeout(5000);
            const beforeUrl = page.url();
            const beforeDomSignature = await captureDomSignature(page);
            const locator = page.locator(step.selector).first();
            if (step.inputMethod === 'keyboard') {
              await locator.waitFor({ state: 'visible', timeout });
              await locator.focus({ timeout });
              await page.keyboard.press('Enter');
            } else {
              await locator.click({ timeout });
            }
            await page.evaluate(
              () =>
                new Promise<void>((resolve) =>
                  requestAnimationFrame(() => setTimeout(resolve, 40)),
                ),
            );
            lastClick = {
              selector: step.selector,
              stepIndex: idx,
              beforeUrl,
              beforeDomSignature,
            };
            break;
          }
          case 'fill': {
            const timeout = getStepTimeout(5000);
            await page.locator(step.selector).first().fill(step.value, {
              timeout,
            });
            lastClick = null;
            break;
          }
          case 'select': {
            const timeout = getStepTimeout(5000);
            await page
              .locator(step.selector)
              .first()
              .selectOption(step.value, { timeout });
            lastClick = null;
            break;
          }
          case 'press': {
            const timeout = getStepTimeout(5000);
            if (step.selector) {
              await page.locator(step.selector).first().press(step.key, {
                timeout,
              });
            } else {
              await page.keyboard.press(step.key);
            }
            lastClick = null;
            break;
          }
          case 'expectVisible': {
            const timeout = getStepTimeout(step.timeoutMs ?? 3000);
            await page
              .locator(step.selector)
              .first()
              .waitFor({ state: 'visible', timeout });
            lastClick = null;
            break;
          }
          case 'expectText': {
            const timeout = getStepTimeout(step.timeoutMs ?? 3000);
            await waitForExpectedText(
              page,
              step.selector,
              step.contains,
              timeout,
            );
            lastClick = null;
            break;
          }
          case 'expectUrl': {
            const timeout = getStepTimeout(step.timeoutMs ?? 3000);
            await waitForExpectedUrl(page, step.contains, timeout);
            lastClick = null;
            break;
          }
        }

        stepsCompleted += 1;
      } catch (err) {
        if (err instanceof ProofLabError && err.code === 'EXECUTION_TIMEOUT') {
          throw err;
        }

        const failureReason = input.redactor.redactString(
          err instanceof Error ? err.message : String(err),
        );

        const isAssertionStep =
          step.action === 'expectVisible' ||
          step.action === 'expectText' ||
          step.action === 'expectUrl';

        const preScreenshotUrl = page.url();
        const preScreenshotDomSignature =
          lastClick !== null && isAssertionStep
            ? await captureDomSignature(page).catch(() => '')
            : '';

        const failureScreenshotPath = await input.screenshotManager
          .capture({
            page,
            route: input.scenario.route,
            viewport: input.viewport.name,
            label: `failure: ${input.scenario.id} step ${idx + 1}`,
            filename: `failure-${sanitizeSlug(input.scenario.id)}-${sanitizeSlug(input.viewport.name)}.png`,
            fullPage: true,
          })
          .catch(() => undefined);

        if (lastClick !== null && isAssertionStep) {
          if (
            preScreenshotUrl === lastClick.beforeUrl &&
            preScreenshotDomSignature === lastClick.beforeDomSignature
          ) {
            heuristicObservations.push({
              id: `heuristic-dead-click-${sanitizeSlug(input.scenario.id)}-${sanitizeSlug(lastClick.selector)}-${sanitizeSlug(input.viewport.name)}`,
              ruleId: 'dead_interaction_no_feedback',
              severity: 'critical',
              title: `Dead interaction: clicking "${lastClick.selector}" produced no visible UI feedback`,
              route: input.scenario.route,
              viewport: input.viewport.name,
              selector: lastClick.selector,
              measuredValue:
                consoleErrors.length > 0
                  ? `0 DOM/URL changes (${consoleErrors.length} runtime error(s) in console)`
                  : '0 DOM, URL, or visible error changes after click',
              description: `In task "${input.scenario.name}", clicking "${lastClick.selector}" completed without updating the DOM, changing the URL, or displaying any visible error feedback before "${stepDesc}" failed.`,
              userImpact: `Users attempting to "${input.scenario.userGoal}" see an unresponsive control with no indication of what went wrong.`,
              suggestedFix: `Ensure clicking "${lastClick.selector}" completes the intended state transition or renders clear inline error/validation feedback (for example inside a role="alert" region).`,
              ...(failureScreenshotPath
                ? { screenshotPath: failureScreenshotPath }
                : {}),
            });
          }
        }

        return {
          result: {
            scenarioId: input.scenario.id,
            name: input.scenario.name,
            userGoal: input.scenario.userGoal,
            route: input.scenario.route,
            viewport: input.viewport.name,
            status: 'failed',
            durationMs: Math.max(1, Date.now() - startedAt),
            stepsCompleted,
            totalSteps: steps.length,
            failedStepIndex: idx,
            failedStepDescription: input.redactor.redactString(stepDesc),
            failureReason:
              dialogNotes.length > 0
                ? `${failureReason} (${dialogNotes.join('; ')})`
                : failureReason,
            consoleErrors,
            networkErrors,
            ...(failureScreenshotPath
              ? { screenshotPath: failureScreenshotPath }
              : {}),
          },
          heuristicObservations,
        };
      }
    }

    return {
      result: {
        scenarioId: input.scenario.id,
        name: input.scenario.name,
        userGoal: input.scenario.userGoal,
        route: input.scenario.route,
        viewport: input.viewport.name,
        status: 'passed',
        durationMs: Math.max(1, Date.now() - startedAt),
        stepsCompleted,
        totalSteps: steps.length,
        consoleErrors,
        networkErrors,
      },
      heuristicObservations,
    };
  } finally {
    await context.close().catch(() => {});
  }
}
