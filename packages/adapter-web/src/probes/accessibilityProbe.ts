import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from 'playwright-core';
import type {
  AccessibilityFinding,
  AuditChecksConfig,
  HeuristicFinding,
  SecretRedactor,
  Severity,
  ViewportPreset,
} from '@prooflab/core';
import { sanitizeSlug } from '../masking.js';
import { measureSelectorsBoundingBoxPct } from './boundingBox.js';

export interface AccessibilityProbeInput {
  page: Page;
  route: string;
  viewport: ViewportPreset;
  checks: AuditChecksConfig;
  screenshotPath?: string;
  redactor: SecretRedactor;
}

export interface AccessibilityProbeResult {
  accessibilityViolations: AccessibilityFinding[];
  heuristicObservations: HeuristicFinding[];
}

const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function mapAxeImpact(impact?: string | null): Severity {
  switch (impact) {
    case 'critical':
      return 'critical';
    case 'serious':
      return 'serious';
    case 'moderate':
      return 'moderate';
    case 'minor':
      return 'minor';
    default:
      return 'moderate';
  }
}

function sanitizeHtmlSnippet(html: string, redactor: SecretRedactor): string {
  const withoutPasswordValues = html.replace(
    /(<input\b[^>]*type=["']?password["']?[^>]*\bvalue=["'])([^"']*)(["'])/gi,
    '$1[REDACTED]$3',
  );
  return redactor.redactString(withoutPasswordValues);
}

async function runKeyboardFocusProbe(
  page: Page,
  route: string,
  viewport: ViewportPreset,
  screenshotPath?: string,
): Promise<HeuristicFinding[]> {
  const findings: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(route);
  const viewportSlug = sanitizeSlug(viewport.name);

  const visibleInteractiveCount = await page.evaluate(() => {
    const candidates = Array.from(
      document.querySelectorAll(
        'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"], [role="link"]',
      ),
    );
    let count = 0;
    for (const el of candidates) {
      const htmlEl = el as HTMLElement;
      if (htmlEl.hasAttribute('disabled') || htmlEl.getAttribute('aria-disabled') === 'true') {
        continue;
      }
      const cs = getComputedStyle(htmlEl);
      const rect = htmlEl.getBoundingClientRect();
      if (
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      ) {
        count += 1;
      }
    }
    return count;
  });

  if (visibleInteractiveCount === 0) {
    return findings;
  }

  await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') {
      active.blur();
    }
    if (document.body && typeof document.body.focus === 'function') {
      const prevTabIndex = document.body.getAttribute('tabindex');
      document.body.setAttribute('tabindex', '-1');
      document.body.focus();
      if (prevTabIndex === null) {
        document.body.removeAttribute('tabindex');
      } else {
        document.body.setAttribute('tabindex', prevTabIndex);
      }
    }
  });

  const maxTabs = Math.min(25, Math.max(visibleInteractiveCount + 2, 8));
  const seenSelectors = new Set<string>();
  const flaggedSelectors = new Set<string>();
  let firstSelector: string | null = null;
  let lastSelector: string | null = null;
  let consecutiveSame = 0;

  for (let i = 0; i < maxTabs; i += 1) {
    await page.keyboard.press('Tab');
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) {
        return null;
      }

      const buildSelector = (node: Element): string => {
        if (node.id) {
          return `#${CSS.escape(node.id)}`;
        }
        const tag = node.tagName.toLowerCase();
        const nameAttr = node.getAttribute('name');
        if (nameAttr) {
          return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
        }
        const classes = Array.from(node.classList)
          .filter((c) => c.trim().length > 0)
          .slice(0, 2)
          .map((c) => `.${CSS.escape(c)}`)
          .join('');
        if (classes) {
          return `${tag}${classes}`;
        }
        const parent = node.parentElement;
        if (!parent) return tag;
        const siblings = Array.from(parent.children).filter(
          (child) => child.tagName === node.tagName,
        );
        const index = siblings.indexOf(node) + 1;
        return siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag;
      };

      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const isInteractive = el.matches(
        'button, a[href], input, select, textarea, [tabindex], [role="button"], [role="link"]',
      );
      const isIntentionalSkipLink =
        (el.textContent ?? '').toLowerCase().includes('skip to') ||
        el.classList.contains('sr-only') ||
        el.classList.contains('pl-sr-only');
      const isHiddenOrZeroSize =
        !isIntentionalSkipLink &&
        (cs.visibility === 'hidden' ||
          Number.parseFloat(cs.opacity) === 0 ||
          rect.width <= 1 ||
          rect.height <= 1);

      return {
        selector: buildSelector(el),
        tagName: el.tagName.toLowerCase(),
        isInteractive,
        isHiddenOrZeroSize,
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        boxShadow: cs.boxShadow,
      };
    });

    if (!focusInfo) {
      if (seenSelectors.size > 0) {
        break;
      }
      continue;
    }

    if (firstSelector === null) {
      firstSelector = focusInfo.selector;
    } else if (focusInfo.selector === firstSelector && seenSelectors.size >= 2) {
      break;
    }

    if (focusInfo.selector === lastSelector) {
      consecutiveSame += 1;
      if (consecutiveSame >= 2 && visibleInteractiveCount >= 2) {
        const boxes = await measureSelectorsBoundingBoxPct(page, [focusInfo.selector]);
        findings.push({
          id: `heuristic-focus-trap-${routeSlug}-${viewportSlug}-${sanitizeSlug(focusInfo.selector)}`,
          ruleId: 'keyboard_focus_trap',
          severity: 'critical',
          caughtBeyondStaticScanners: true,
          title: `Keyboard focus trapped on ${focusInfo.selector}`,
          route,
          viewport: viewport.name,
          selector: focusInfo.selector,
          measuredValue: 'Tab focus remained stuck on the same element',
          description: `Pressing Tab repeatedly on ${route} (${viewport.name}) could not move focus away from "${focusInfo.selector}".`,
          userImpact:
            'Keyboard-only users cannot reach subsequent controls on the page without reloading or leaving the site.',
          suggestedFix:
            'Remove keydown handlers that swallow Tab navigation or ensure modal focus traps provide an Escape/close exit.',
          ...(boxes[focusInfo.selector] ? { boundingBox: boxes[focusInfo.selector] } : {}),
          ...(screenshotPath ? { screenshotPath } : {}),
        });
        break;
      }
    } else {
      consecutiveSame = 0;
    }
    lastSelector = focusInfo.selector;
    seenSelectors.add(focusInfo.selector);

    if (focusInfo.isHiddenOrZeroSize && !flaggedSelectors.has(`hidden::${focusInfo.selector}`)) {
      flaggedSelectors.add(`hidden::${focusInfo.selector}`);
      findings.push({
        id: `trap-hidden-focus-${routeSlug}-${viewportSlug}-${sanitizeSlug(focusInfo.selector)}`,
        ruleId: 'hidden_focus_trap',
        severity: 'serious',
        caughtBeyondStaticScanners: true,
        title: `Keyboard Tab landed on invisible or zero-size element (${focusInfo.selector})`,
        route,
        viewport: viewport.name,
        selector: focusInfo.selector,
        measuredValue: 'Tab focus invisibly trapped on hidden/0px element',
        description: `Pressing Tab on ${route} (${viewport.name}) moved focus onto "${focusInfo.selector}", which renders hidden or <= 1px wide/tall.`,
        userImpact:
          'Keyboard users lose focus altogether because pressing Tab activates an invisible element instead of visible UI.',
        suggestedFix:
          'Add hidden or display: none / inert on collapsed or off-screen containers so inactive controls leave the Tab order.',
        ...(screenshotPath ? { screenshotPath } : {}),
      });
    }

    const outlineWidthPx = Number.parseFloat(focusInfo.outlineWidth) || 0;
    const missingOutline =
      focusInfo.outlineStyle === 'none' || outlineWidthPx === 0;
    const missingBoxShadow =
      !focusInfo.boxShadow || focusInfo.boxShadow === 'none';

    if (
      focusInfo.isInteractive &&
      missingOutline &&
      missingBoxShadow &&
      !flaggedSelectors.has(focusInfo.selector)
    ) {
      flaggedSelectors.add(focusInfo.selector);
      const boxes = await measureSelectorsBoundingBoxPct(page, [focusInfo.selector]);
      findings.push({
        id: `heuristic-missing-focus-${routeSlug}-${viewportSlug}-${sanitizeSlug(focusInfo.selector)}`,
        ruleId: 'missing_focus_indicator',
        severity: 'serious',
        caughtBeyondStaticScanners: true,
        title: `Interactive element lacks a visible keyboard focus ring (${focusInfo.selector})`,
        route,
        viewport: viewport.name,
        selector: focusInfo.selector,
        measuredValue: `outline-style: ${focusInfo.outlineStyle}; outline-width: ${focusInfo.outlineWidth}; box-shadow: ${focusInfo.boxShadow}`,
        description: `When focused via keyboard Tab on ${route} (${viewport.name}), "${focusInfo.selector}" rendered with no outline and no box-shadow focus indicator.`,
        userImpact:
          'Keyboard users lose track of which control is currently focused while tabbing through the interface.',
        suggestedFix:
          'Restore a high-contrast :focus-visible outline (at least 2px solid with >= 3:1 contrast) or visible box-shadow ring instead of setting outline: none.',
        ...(boxes[focusInfo.selector] ? { boundingBox: boxes[focusInfo.selector] } : {}),
        ...(screenshotPath ? { screenshotPath } : {}),
      });
    }
  }

  await page
    .evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      if (active && typeof active.blur === 'function') {
        active.blur();
      }
    })
    .catch(() => {});

  return findings;
}

async function runReducedMotionProbe(
  page: Page,
  route: string,
  viewport: ViewportPreset,
  screenshotPath?: string,
): Promise<HeuristicFinding[]> {
  const findings: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(route);
  const viewportSlug = sanitizeSlug(viewport.name);

  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );

    const reducedMotionResult = await page.evaluate(() => {
      const buildSelector = (node: Element): string => {
        if (node.id) return `#${CSS.escape(node.id)}`;
        const tag = node.tagName.toLowerCase();
        const classes = Array.from(node.classList)
          .slice(0, 2)
          .map((c) => `.${CSS.escape(c)}`)
          .join('');
        return classes ? `${tag}${classes}` : tag;
      };

      const primary = (document.querySelector('main') ?? document.body) as HTMLElement | null;
      let primaryHidden = false;
      let primaryReason = '';
      if (primary) {
        const cs = getComputedStyle(primary);
        const rect = primary.getBoundingClientRect();
        if (
          cs.display === 'none' ||
          cs.visibility === 'hidden' ||
          Number.parseFloat(cs.opacity) === 0 ||
          rect.width === 0 ||
          rect.height === 0
        ) {
          primaryHidden = true;
          primaryReason = `display=${cs.display}, visibility=${cs.visibility}, opacity=${cs.opacity}, size=${Math.round(rect.width)}x${Math.round(rect.height)}`;
        }
      }

      const infiniteAnimatedSelectors = new Set<string>();

      if (typeof document.getAnimations === 'function') {
        for (const anim of document.getAnimations()) {
          if (anim.playState !== 'running') continue;
          const effect = anim.effect as KeyframeEffect | null;
          if (!effect) continue;
          const timing = effect.getTiming();
          if (timing.iterations !== Infinity) continue;
          const target = effect.target;
          if (!(target instanceof Element)) continue;
          const cs = getComputedStyle(target);
          const rect = target.getBoundingClientRect();
          if (
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            rect.width > 0 &&
            rect.height > 0
          ) {
            infiniteAnimatedSelectors.add(buildSelector(target));
          }
        }
      }

      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const cs = getComputedStyle(el);
        if (
          cs.display === 'none' ||
          cs.visibility === 'hidden' ||
          cs.animationName === 'none' ||
          cs.animationPlayState !== 'running'
        ) {
          continue;
        }
        const iterations = cs.animationIterationCount.split(',').map((s) => s.trim());
        const durations = cs.animationDuration
          .split(',')
          .map((s) => Number.parseFloat(s) || 0);
        const hasRunningInfinite = iterations.some(
          (iter, idx) => iter === 'infinite' && (durations[idx] ?? 0) > 0,
        );
        if (hasRunningInfinite) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            infiniteAnimatedSelectors.add(buildSelector(el));
          }
        }
      }

      return {
        primaryHidden,
        primaryReason,
        infiniteAnimatedSelectors: Array.from(infiniteAnimatedSelectors).slice(0, 5),
      };
    });

    if (reducedMotionResult.primaryHidden) {
      findings.push({
        id: `heuristic-reduced-motion-hidden-${routeSlug}-${viewportSlug}`,
        ruleId: 'reduced_motion_hides_content',
        severity: 'serious',
        title: 'Primary page content becomes invisible under prefers-reduced-motion: reduce',
        route,
        viewport: viewport.name,
        selector: 'main',
        measuredValue: reducedMotionResult.primaryReason,
        description: `With prefers-reduced-motion: reduce emulated on ${route} (${viewport.name}), primary content rendered hidden (${reducedMotionResult.primaryReason}).`,
        userImpact:
          'Users with motion sensitivity preferences enabled cannot view or interact with the page.',
        suggestedFix:
          'Ensure reduced-motion CSS keeps content at opacity: 1 and display/visibility intact instead of skipping entrance animations that leave elements hidden.',
        ...(screenshotPath ? { screenshotPath } : {}),
      });
    }

    for (const selector of reducedMotionResult.infiniteAnimatedSelectors) {
      findings.push({
        id: `heuristic-reduced-motion-anim-${routeSlug}-${viewportSlug}-${sanitizeSlug(selector)}`,
        ruleId: 'reduced_motion_infinite_animation',
        severity: 'moderate',
        title: `Infinite animation persists under prefers-reduced-motion: reduce (${selector})`,
        route,
        viewport: viewport.name,
        selector,
        measuredValue: 'animation-iteration-count: infinite (running)',
        description: `Element "${selector}" on ${route} (${viewport.name}) continued running an infinite animation even when prefers-reduced-motion: reduce was active.`,
        userImpact:
          'Continuous motion can cause vestibular discomfort or distraction for users who explicitly requested reduced motion.',
        suggestedFix:
          'Pause or disable infinite animations inside @media (prefers-reduced-motion: reduce) { animation: none; transition: none; }.',
        ...(screenshotPath ? { screenshotPath } : {}),
      });
    }
  } finally {
    await page.emulateMedia({ reducedMotion: 'no-preference' }).catch(() => {});
  }

  return findings;
}

export async function runAccessibilityProbe(
  input: AccessibilityProbeInput,
): Promise<AccessibilityProbeResult> {
  const accessibilityViolations: AccessibilityFinding[] = [];
  const heuristicObservations: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(input.route);
  const viewportSlug = sanitizeSlug(input.viewport.name);

  if (input.checks.accessibility) {
    const axeResults = await new AxeBuilder({ page: input.page })
      .withTags(AXE_WCAG_TAGS)
      .analyze();

    const primarySelectors = axeResults.violations
      .map((v) => v.nodes[0]?.target.map((part) => String(part)).join(' ') ?? '')
      .filter((s) => s.length > 0);
    const axeBoxes = await measureSelectorsBoundingBoxPct(
      input.page,
      primarySelectors,
    );

    for (const violation of axeResults.violations) {
      const selectors = violation.nodes
        .map((node) => node.target.map((part) => String(part)).join(' '))
        .filter((s) => s.length > 0);
      const htmlSnippets = violation.nodes
        .map((node) => sanitizeHtmlSnippet(node.html, input.redactor))
        .slice(0, 10);
      const firstSel = selectors[0];

      accessibilityViolations.push({
        id: `axe-${violation.id}-${routeSlug}-${viewportSlug}`,
        ruleId: violation.id,
        impact: mapAxeImpact(violation.impact),
        wcagTags: violation.tags,
        description: violation.description,
        help: violation.help,
        ...(violation.helpUrl ? { helpUrl: violation.helpUrl } : {}),
        route: input.route,
        viewport: input.viewport.name,
        selectors,
        htmlSnippets,
        ...(firstSel && axeBoxes[firstSel] ? { boundingBox: axeBoxes[firstSel] } : {}),
        ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
      });
    }
  }

  if (input.checks.keyboard) {
    const keyboardFindings = await runKeyboardFocusProbe(
      input.page,
      input.route,
      input.viewport,
      input.screenshotPath,
    );
    heuristicObservations.push(...keyboardFindings);
  }

  if (input.checks.reducedMotion) {
    const reducedMotionFindings = await runReducedMotionProbe(
      input.page,
      input.route,
      input.viewport,
      input.screenshotPath,
    );
    heuristicObservations.push(...reducedMotionFindings);
  }

  return {
    accessibilityViolations,
    heuristicObservations,
  };
}
