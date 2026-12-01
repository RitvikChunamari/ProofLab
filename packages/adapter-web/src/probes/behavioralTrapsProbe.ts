import type { Page } from 'playwright-core';
import type { HeuristicFinding, ViewportPreset } from '@prooflab/core';
import { sanitizeSlug } from '../masking.js';
import { measureSelectorsBoundingBoxPct } from './boundingBox.js';

export interface BehavioralTrapsProbeInput {
  page: Page;
  route: string;
  viewport: ViewportPreset;
  screenshotPath?: string;
  allowInteractiveTriggers: boolean;
}

/**
 * Probes an already-triggered modal/dialog (or clicks triggerSelector safely) for
 * real keyboard traps, focus escaping outside modal, broken Escape dismissal, and focus restoration.
 */
export async function probeOpenModalOnPage(
  page: Page,
  triggerSelector: string,
  route: string,
  viewport: ViewportPreset,
  screenshotPath?: string,
): Promise<HeuristicFinding[]> {
  const findings: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(route);
  const viewportSlug = sanitizeSlug(viewport.name);
  const triggerSlug = sanitizeSlug(triggerSelector);

  const locator = page.locator(triggerSelector).first();
  if ((await locator.count()) === 0) {
    return findings;
  }

  // Record bounding box BEFORE clicking so pin sits cleanly on the resting full-page screenshot
  const initialBoxes = await measureSelectorsBoundingBoxPct(page, [triggerSelector]);
  const triggerBox = initialBoxes[triggerSelector];

  try {
    await locator.focus({ timeout: 1500 }).catch(() => {});
    await locator.click({ timeout: 2500 });
    await page.waitForTimeout(120);
  } catch {
    return findings;
  }

  const dialogState = await page.evaluate(() => {
    const dialogs = Array.from(
      document.querySelectorAll(
        'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
      ),
    ).filter((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return (
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        Number.parseFloat(cs.opacity) > 0 &&
        r.width > 0 &&
        r.height > 0
      );
    });
    if (dialogs.length === 0) {
      return { isOpen: false as const };
    }
    const dialog = dialogs[dialogs.length - 1]!;
    const selector = dialog.id
      ? `#${CSS.escape(dialog.id)}`
      : dialog.getAttribute('role')
        ? `[role="${dialog.getAttribute('role')}"]`
        : 'dialog[open]';
    const focusables = dialog.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    return {
      isOpen: true as const,
      dialogSelector: selector,
      focusableCount: focusables.length,
    };
  });

  if (!dialogState.isOpen) {
    return findings;
  }

  // Test Tab containment inside open dialog
  const tabTargets: Array<{ inDialog: boolean; tag: string; id: string }> = [];
  const tabSteps = Math.max(4, Math.min(8, dialogState.focusableCount + 2));
  for (let i = 0; i < tabSteps; i += 1) {
    await page.keyboard.press('Tab');
    const stepInfo = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      const inDialog = Boolean(
        active?.closest(
          'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
        ),
      );
      return {
        inDialog,
        tag: active?.tagName.toLowerCase() ?? 'body',
        id: active?.id || active?.textContent?.trim().slice(0, 24) || '',
      };
    });
    tabTargets.push(stepInfo);
  }

  if (tabTargets.some((t) => !t.inDialog)) {
    findings.push({
      id: `trap-modal-escape-focus-${routeSlug}-${viewportSlug}-${triggerSlug}`,
      ruleId: 'modal_focus_escape',
      severity: 'serious',
      caughtBeyondStaticScanners: true,
      title: `Tab focus escapes open modal triggered by ${triggerSelector}`,
      route,
      viewport: viewport.name,
      selector: dialogState.dialogSelector,
      measuredValue: 'Keyboard Tab left dialog into background page',
      description: `After opening dialog via "${triggerSelector}" on ${route} (${viewport.name}), pressing Tab moved focus outside the modal to background elements.`,
      userImpact:
        'Keyboard and screen-reader users get lost behind the modal backdrop while the dialog blocks interaction.',
      suggestedFix:
        'Use native <dialog>.showModal() or trap Tab / Shift+Tab inside the open modal and mark background landmarks inert.',
      ...(triggerBox ? { boundingBox: triggerBox } : {}),
      ...(screenshotPath ? { screenshotPath } : {}),
    });
  } else if (
    dialogState.focusableCount >= 2 &&
    tabTargets.every((t) => t.id === tabTargets[0]?.id && t.id !== '')
  ) {
    findings.push({
      id: `trap-modal-stuck-${routeSlug}-${viewportSlug}-${triggerSlug}`,
      ruleId: 'modal_keyboard_trap',
      severity: 'critical',
      caughtBeyondStaticScanners: true,
      title: `Keyboard focus trapped inside dialog (${dialogState.dialogSelector})`,
      route,
      viewport: viewport.name,
      selector: dialogState.dialogSelector,
      measuredValue: `Focus locked on a single control across ${tabSteps} Tab presses`,
      description: `Dialog "${dialogState.dialogSelector}" on ${route} (${viewport.name}) has ${dialogState.focusableCount} focusable elements, yet Tab failed to advance focus.`,
      userImpact:
        'Keyboard-only users cannot reach the modal buttons or close the dialog.',
      suggestedFix:
        'Fix keydown Tab handlers so Tab cycles through all visible modal controls and Shift+Tab reverses order cleanly.',
      ...(triggerBox ? { boundingBox: triggerBox } : {}),
      ...(screenshotPath ? { screenshotPath } : {}),
    });
  }

  // Test Escape dismissal
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);

  const afterEscape = await page.evaluate((triggerSel) => {
    const stillOpen = Array.from(
      document.querySelectorAll(
        'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
      ),
    ).some((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return (
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        Number.parseFloat(cs.opacity) > 0 &&
        r.width > 0 &&
        r.height > 0
      );
    });
    const triggerEl = document.querySelector(triggerSel);
    const focusRestored =
      Boolean(triggerEl) &&
      (document.activeElement === triggerEl ||
        Boolean(triggerEl && document.activeElement && triggerEl.contains(document.activeElement)));
    return { stillOpen, focusRestored };
  }, triggerSelector);

  if (afterEscape.stillOpen) {
    findings.push({
      id: `trap-modal-no-escape-${routeSlug}-${viewportSlug}-${triggerSlug}`,
      ruleId: 'modal_escape_broken',
      severity: 'critical',
      caughtBeyondStaticScanners: true,
      title: `Modal cannot be dismissed with Escape (${dialogState.dialogSelector})`,
      route,
      viewport: viewport.name,
      selector: dialogState.dialogSelector,
      measuredValue: 'Escape key left modal open',
      description: `Pressing Escape inside "${dialogState.dialogSelector}" (opened from "${triggerSelector}") did not close the dialog on ${route} (${viewport.name}).`,
      userImpact:
        'Keyboard users are trapped inside the open overlay if they cannot locate or activate a mouse close button.',
      suggestedFix:
        'Close the modal on Escape keydown and restore focus back to the element that triggered it.',
      ...(triggerBox ? { boundingBox: triggerBox } : {}),
      ...(screenshotPath ? { screenshotPath } : {}),
    });

    // Cleanly close via any close button inside the dialog so subsequent checks run cleanly
    await page
      .evaluate(() => {
        const dialog = document.querySelector(
          'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
        );
        if (!dialog) return;
        const closeBtn = dialog.querySelector(
          '[data-close], [aria-label*="close" i], button[type="button"]',
        ) as HTMLElement | null;
        closeBtn?.click();
        if (dialog instanceof HTMLDialogElement && dialog.open) {
          dialog.close();
        }
      })
      .catch(() => {});
  } else if (!afterEscape.focusRestored) {
    findings.push({
      id: `trap-modal-focus-lost-${routeSlug}-${viewportSlug}-${triggerSlug}`,
      ruleId: 'modal_focus_not_restored',
      severity: 'moderate',
      caughtBeyondStaticScanners: true,
      title: `Closing modal lost keyboard focus instead of returning to ${triggerSelector}`,
      route,
      viewport: viewport.name,
      selector: triggerSelector,
      measuredValue: 'Focus dropped after Escape dismissal',
      description: `Dismissing the dialog via Escape did not return keyboard focus back to "${triggerSelector}" on ${route} (${viewport.name}).`,
      userImpact:
        'Keyboard users are thrown back to the top of the page and must Tab through the whole interface again.',
      suggestedFix:
        'Store the trigger element before opening the dialog and call trigger.focus() as soon as the dialog closes.',
      ...(triggerBox ? { boundingBox: triggerBox } : {}),
      ...(screenshotPath ? { screenshotPath } : {}),
    });
  }

  return findings;
}

/**
 * Interactive Behavioral Trap Probe ("Catches What Lighthouse 100 & Axe Miss"):
 * 1) Modal & drawer keyboard trap / Escape / focus-restore probe
 * 2) Unreachable / tabindex="-1" clickable controls & hidden focus traps
 * 3) Hover-only controls inaccessible on touch / keyboard
 * 4) Contradictory numeric promo claims & competing primary CTA overload
 */
export async function runBehavioralTrapsProbe(
  input: BehavioralTrapsProbeInput,
): Promise<HeuristicFinding[]> {
  const findings: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(input.route);
  const viewportSlug = sanitizeSlug(input.viewport.name);

  // Static-plus-computed DOM evaluation (unreachable controls, hover-only actions, contradictory copy, competing CTAs, modal triggers)
  const scan = await input.page.evaluate(() => {
    const buildSelector = (node: Element): string => {
      if (node.id) return `#${CSS.escape(node.id)}`;
      const tag = node.tagName.toLowerCase();
      const dtid = node.getAttribute('data-testid');
      if (dtid) return `${tag}[data-testid="${dtid.replace(/"/g, '\\"')}"]`;
      const nameAttr = node.getAttribute('name');
      if (nameAttr) return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
      const cls = Array.from(node.classList)
        .filter((c) => c.trim().length > 0)
        .slice(0, 2)
        .map((c) => `.${CSS.escape(c)}`)
        .join('');
      return cls ? `${tag}${cls}` : tag;
    };

    const isDisplayed = (el: Element): boolean => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    // 1. Discover modal / drawer triggers for safe interactive probing
    const modalTriggerSelectors: string[] = [];
    for (const el of Array.from(
      document.querySelectorAll(
        'button, a[href], [role="button"], [aria-haspopup="dialog"], [data-modal-trigger], [data-dialog-trigger]',
      ),
    )) {
      if (modalTriggerSelectors.length >= 3) break;
      if (!isDisplayed(el)) continue;
      const text = (el.textContent ?? '').trim();
      const ariaControls = el.getAttribute('aria-controls') ?? '';
      const hasExplicitAttr =
        el.getAttribute('aria-haspopup') === 'dialog' ||
        el.hasAttribute('data-modal-trigger') ||
        el.hasAttribute('data-dialog-trigger') ||
        /(modal|dialog|drawer)/i.test(ariaControls);
      const hasModalLabel =
        /^(open|show|edit|configure)\s+(modal|dialog|drawer|settings|filters|details)/i.test(
          text,
        );
      if (hasExplicitAttr || hasModalLabel) {
        modalTriggerSelectors.push(buildSelector(el));
      }
    }

    // 2. Keyboard unreachable clickable controls (tabindex="-1" on visible non-disabled control or clickable role without tabindex)
    const unreachableControls: Array<{ selector: string; reason: string }> = [];
    for (const el of Array.from(
      document.querySelectorAll(
        'button, a[href], [role="button"], [role="link"], [onclick], [data-action]',
      ),
    )) {
      if (unreachableControls.length >= 6) break;
      if (!isDisplayed(el)) continue;
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
        continue;
      }
      const tabIndexAttr = el.getAttribute('tabindex');
      const tag = el.tagName.toLowerCase();
      const nativeFocusable =
        tag === 'button' || (tag === 'a' && el.hasAttribute('href'));
      if (tabIndexAttr === '-1') {
        unreachableControls.push({
          selector: buildSelector(el),
          reason: 'tabindex="-1" removes this visible control from keyboard Tab order',
        });
      } else if (!nativeFocusable && tabIndexAttr === null) {
        unreachableControls.push({
          selector: buildSelector(el),
          reason: `<${tag}> acts as a clickable control without tabindex="0" or native <button>`,
        });
      }
    }

    // 3. Hover-only interactive controls (opacity: 0 or pointer-events: none or visibility: hidden inside visible parent)
    const hoverRulesExistInCss = (() => {
      const selectors: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of Array.from(rules)) {
          if ('selectorText' in rule && typeof rule.selectorText === 'string') {
            if (rule.selectorText.includes(':hover')) {
              selectors.push(rule.selectorText);
            }
          }
        }
      }
      return selectors.join(' ');
    })();

    const hoverOnlyControls: Array<{ selector: string; reason: string }> = [];
    for (const el of Array.from(
      document.querySelectorAll('button, a[href], [role="button"]'),
    )) {
      if (hoverOnlyControls.length >= 6) break;
      if (el.closest('[aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const parent = el.parentElement;
      if (!parent || !isDisplayed(parent)) continue;

      const hiddenByOpacity = Number.parseFloat(cs.opacity) === 0;
      const hiddenByVisibility = cs.visibility === 'hidden';
      const blockedPointer = cs.pointerEvents === 'none';

      // Skip intentional accessible skip-links (sr-only / clip patterns)
      const text = (el.textContent ?? '').toLowerCase();
      if (text.includes('skip to') || el.classList.contains('sr-only') || el.classList.contains('pl-sr-only')) {
        continue;
      }

      const mentionsHoverReveal =
        hoverRulesExistInCss.includes(':hover') &&
        (hiddenByOpacity || hiddenByVisibility || blockedPointer);

      if (
        (hiddenByOpacity || hiddenByVisibility) &&
        (mentionsHoverReveal ||
          el.className.toString().toLowerCase().includes('hover') ||
          parent.className.toString().toLowerCase().includes('card') ||
          parent.className.toString().toLowerCase().includes('row'))
      ) {
        hoverOnlyControls.push({
          selector: buildSelector(el),
          reason: hiddenByOpacity
            ? 'opacity: 0 until pointer :hover'
            : 'visibility: hidden until pointer :hover',
        });
      }
    }

    // 4. Contradictory numeric / discount claims on the same view (e.g. "Save 50%" vs "60% OFF")
    const claimMatches: Array<{ pct: number; phrase: string; selector: string }> = [];
    const seenPhrase = new Set<string>();
    const promoRe = /(?:save|get|up\s+to|enjoy)\s+(\d{1,2})%|(\d{1,2})%\s*(?:off|discount|savings)\b/gi;
    for (const el of Array.from(
      document.querySelectorAll('h1, h2, h3, p, span, div, button, a, strong, em, li'),
    )) {
      if (!isDisplayed(el)) continue;
      const directText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join(' ')
        .trim();
      const targetText = directText.length > 0 ? directText : (el.textContent ?? '').trim();
      if (!targetText || targetText.length > 140) continue;

      promoRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = promoRe.exec(targetText)) !== null) {
        const pct = Number.parseInt(match[1] ?? match[2] ?? '', 10);
        const phrase = match[0].trim();
        if (!Number.isFinite(pct) || seenPhrase.has(`${pct}::${phrase.toLowerCase()}`)) {
          continue;
        }
        seenPhrase.add(`${pct}::${phrase.toLowerCase()}`);
        claimMatches.push({
          pct,
          phrase,
          selector: buildSelector(el),
        });
      }
    }

    const distinctPctClaims = Array.from(
      new Map(claimMatches.map((c) => [c.pct, c])).values(),
    );

    // 5. Competing high-emphasis primary CTAs above the fold
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const aboveFoldCtas: Array<{ selector: string; label: string }> = [];
    const foldLimit = Math.max(window.innerHeight * 1.15, 760);
    for (const el of Array.from(
      document.querySelectorAll('button, a[href], input[type="submit"]'),
    )) {
      if (!isDisplayed(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.top > foldLimit || r.width < 88 || r.height < 32) continue;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      const isTransparent =
        !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' || bg === bodyBg;
      if (isTransparent) continue;
      const weight = Number.parseInt(cs.fontWeight, 10) || 400;
      const isActionableClass = /primary|cta|hero|submit|buy|checkout|start/i.test(
        `${el.className?.toString() ?? ''} ${el.textContent ?? ''}`,
      );
      if (weight >= 500 || isActionableClass) {
        aboveFoldCtas.push({
          selector: buildSelector(el),
          label: (el.textContent ?? '').trim().slice(0, 32),
        });
      }
    }

    return {
      modalTriggerSelectors,
      unreachableControls,
      hoverOnlyControls,
      distinctPctClaims,
      aboveFoldCtas,
    };
  });

  // Measure normalized % bounding boxes for all candidate selectors in one pass
  const selectorsToMeasure = [
    ...scan.unreachableControls.map((c) => c.selector),
    ...scan.hoverOnlyControls.map((c) => c.selector),
    ...scan.distinctPctClaims.map((c) => c.selector),
    ...scan.aboveFoldCtas.map((c) => c.selector),
  ];
  const boxes = await measureSelectorsBoundingBoxPct(input.page, selectorsToMeasure);

  // Record unreachable keyboard controls
  for (const item of scan.unreachableControls) {
    findings.push({
      id: `trap-unreachable-${routeSlug}-${viewportSlug}-${sanitizeSlug(item.selector)}`,
      ruleId: 'keyboard_unreachable_control',
      severity: 'serious',
      caughtBeyondStaticScanners: true,
      title: `Visible control cannot be reached by Tab key (${item.selector})`,
      route: input.route,
      viewport: input.viewport.name,
      selector: item.selector,
      measuredValue: item.reason,
      description: `Control "${item.selector}" is visible on ${input.route} (${input.viewport.name}), but ${item.reason}.`,
      userImpact:
        'Keyboard-only and switch-device visitors cannot focus or activate this control.',
      suggestedFix: `Use a native <button> or remove tabindex="-1" on "${item.selector}".`,
      ...(boxes[item.selector] ? { boundingBox: boxes[item.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  // Record hover-only controls
  for (const item of scan.hoverOnlyControls) {
    findings.push({
      id: `trap-hover-only-${routeSlug}-${viewportSlug}-${sanitizeSlug(item.selector)}`,
      ruleId: 'hover_only_control',
      severity: 'serious',
      caughtBeyondStaticScanners: true,
      title: `Action hidden behind :hover fails on touch & keyboard (${item.selector})`,
      route: input.route,
      viewport: input.viewport.name,
      selector: item.selector,
      measuredValue: item.reason,
      description: `Interactive control "${item.selector}" has ${item.reason} on ${input.route} (${input.viewport.name}), making it invisible or un-tappable without a mouse hover.`,
      userImpact:
        'Mobile touch users and keyboard visitors cannot discover or tap hover-gated controls.',
      suggestedFix: `Make "${item.selector}" visible at rest on touch devices (@media (hover: none)) and on :focus-within.`,
      ...(boxes[item.selector] ? { boundingBox: boxes[item.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  // Record contradictory numeric / discount claims
  if (scan.distinctPctClaims.length >= 2) {
    const first = scan.distinctPctClaims[0]!;
    const second = scan.distinctPctClaims[1]!;
    const claimsText = scan.distinctPctClaims
      .slice(0, 3)
      .map((c) => `"${c.phrase}"`)
      .join(' vs ');
    findings.push({
      id: `trap-contradictory-copy-${routeSlug}-${viewportSlug}`,
      ruleId: 'contradictory_copy_claim',
      severity: 'serious',
      caughtBeyondStaticScanners: true,
      title: `Conflicting discount claims on the same screen (${first.phrase} vs ${second.phrase})`,
      route: input.route,
      viewport: input.viewport.name,
      selector: second.selector,
      measuredValue: claimsText,
      description: `The page displays conflicting numeric offer claims (${claimsText}) on ${input.route} (${input.viewport.name}).`,
      userImpact:
        'Visitors hesitate or abandon checkout when headlines and badges disagree on the actual price or savings.',
      suggestedFix: `Align copy around one single verified value instead of showing ${claimsText}.`,
      ...(boxes[second.selector]
        ? { boundingBox: boxes[second.selector] }
        : boxes[first.selector]
          ? { boundingBox: boxes[first.selector] }
          : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  // Record competing primary CTAs (>= 3 high-emphasis buttons above the fold)
  if (scan.aboveFoldCtas.length >= 3) {
    const firstCta = scan.aboveFoldCtas[0]!;
    findings.push({
      id: `trap-competing-ctas-${routeSlug}-${viewportSlug}`,
      ruleId: 'competing_primary_ctas',
      severity: 'moderate',
      caughtBeyondStaticScanners: true,
      title: `${scan.aboveFoldCtas.length} high-emphasis primary buttons compete above the fold`,
      route: input.route,
      viewport: input.viewport.name,
      selector: firstCta.selector,
      measuredValue: scan.aboveFoldCtas
        .slice(0, 4)
        .map((c) => `"${c.label || c.selector}"`)
        .join(', '),
      description: `${scan.aboveFoldCtas.length} solid high-emphasis buttons appear above the fold on ${input.route} (${input.viewport.name}), splitting visual priority.`,
      userImpact:
        'Visitors take longer to decide what the primary next step is when multiple buttons shout equally loudly.',
      suggestedFix:
        'Keep one solid primary CTA per viewport goal and demote secondary choices to subtle bordered or text buttons.',
      ...(boxes[firstCta.selector] ? { boundingBox: boxes[firstCta.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  // Run safe modal/drawer focus-trap probe when authorized (loopback or allowMutations)
  if (input.allowInteractiveTriggers && scan.modalTriggerSelectors.length > 0) {
    for (const triggerSel of scan.modalTriggerSelectors.slice(0, 2)) {
      const modalFindings = await probeOpenModalOnPage(
        input.page,
        triggerSel,
        input.route,
        input.viewport,
        input.screenshotPath,
      );
      findings.push(...modalFindings);
    }
  }

  return findings;
}
