import type { WcagCriterion } from '../types/audit.js';

export interface WcagAndFixInfo {
  wcagCriterion: WcagCriterion;
  codeFix: string;
}

interface RuleCatalogEntry {
  criterion: WcagCriterion;
  buildFix: (selector?: string, context?: { measuredValue?: string }) => string;
}

const WCAG_CRITERIA = {
  '1.1.1': {
    id: '1.1.1',
    title: 'Non-text Content',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html',
  },
  '1.3.1': {
    id: '1.3.1',
    title: 'Info and Relationships',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html',
  },
  '1.4.3': {
    id: '1.4.3',
    title: 'Contrast (Minimum)',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html',
  },
  '1.4.4': {
    id: '1.4.4',
    title: 'Resize Text',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html',
  },
  '1.4.10': {
    id: '1.4.10',
    title: 'Reflow',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/reflow.html',
  },
  '1.4.11': {
    id: '1.4.11',
    title: 'Non-text Contrast',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html',
  },
  '2.1.1': {
    id: '2.1.1',
    title: 'Keyboard',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html',
  },
  '2.1.2': {
    id: '2.1.2',
    title: 'No Keyboard Trap',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html',
  },
  '2.3.3': {
    id: '2.3.3',
    title: 'Animation from Interactions',
    level: 'AAA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html',
  },
  '2.4.1': {
    id: '2.4.1',
    title: 'Bypass Blocks',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html',
  },
  '2.4.2': {
    id: '2.4.2',
    title: 'Page Titled',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html',
  },
  '2.4.3': {
    id: '2.4.3',
    title: 'Focus Order',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html',
  },
  '2.4.4': {
    id: '2.4.4',
    title: 'Link Purpose (In Context)',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html',
  },
  '2.4.7': {
    id: '2.4.7',
    title: 'Focus Visible',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html',
  },
  '2.5.8': {
    id: '2.5.8',
    title: 'Target Size (Minimum)',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html',
  },
  '3.1.1': {
    id: '3.1.1',
    title: 'Language of Page',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html',
  },
  '3.2.4': {
    id: '3.2.4',
    title: 'Consistent Identification',
    level: 'AA' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html',
  },
  '4.1.2': {
    id: '4.1.2',
    title: 'Name, Role, Value',
    level: 'A' as const,
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html',
  },
  'best-practice': {
    id: 'Best Practice',
    title: 'Usability & Semantics Hygiene',
    level: 'Best Practice' as const,
    url: 'https://www.w3.org/WAI/WCAG22/quickref/',
  },
};

function safeSel(selector?: string, fallback = '.target-element'): string {
  const s = selector?.trim();
  return s && s.length > 0 ? s : fallback;
}

const RULE_CATALOG: Record<string, RuleCatalogEntry> = {
  // Axe-core standard rules
  'button-name': {
    criterion: WCAG_CRITERIA['4.1.2'],
    buildFix: () =>
      `<button type="button" aria-label="Close settings dialog">Close</button>`,
  },
  'color-contrast': {
    criterion: WCAG_CRITERIA['1.4.3'],
    buildFix: (selector) =>
      `${safeSel(selector, '.text-element')} {\n  color: #FAFAFA; /* >= 4.5:1 normal text contrast */\n  background-color: #0A0B0F;\n}`,
  },
  label: {
    criterion: WCAG_CRITERIA['1.3.1'],
    buildFix: () =>
      `<label for="email-input">Work email</label>\n<input id="email-input" name="email" type="email" />`,
  },
  'link-name': {
    criterion: WCAG_CRITERIA['2.4.4'],
    buildFix: () =>
      `<a href="/pricing" aria-label="Compare pricing plans">Compare plans</a>`,
  },
  'image-alt': {
    criterion: WCAG_CRITERIA['1.1.1'],
    buildFix: () =>
      `<img src="/preview.png" alt="Side-by-side layout comparison showing desktop and mobile cards" />`,
  },
  'html-has-lang': {
    criterion: WCAG_CRITERIA['3.1.1'],
    buildFix: () => `<html lang="en">`,
  },
  'document-title': {
    criterion: WCAG_CRITERIA['2.4.2'],
    buildFix: () => `<title>Checkout — Your Product Name</title>`,
  },
  'landmark-one-main': {
    criterion: WCAG_CRITERIA['1.3.1'],
    buildFix: () =>
      `<header>...</header>\n<main id="main-content">\n  <!-- Primary page content -->\n</main>`,
  },
  region: {
    criterion: WCAG_CRITERIA['1.3.1'],
    buildFix: () =>
      `<main>\n  <section aria-labelledby="section-heading">...</section>\n</main>`,
  },
  'heading-order': {
    criterion: WCAG_CRITERIA['1.3.1'],
    buildFix: () =>
      `<h1>Page Title</h1>\n<h2>Section Heading</h2>\n<h3>Subsection Heading</h3>`,
  },
  'meta-viewport': {
    criterion: WCAG_CRITERIA['1.4.4'],
    buildFix: () =>
      `<meta name="viewport" content="width=device-width, initial-scale=1" />`,
  },
  tabindex: {
    criterion: WCAG_CRITERIA['2.4.3'],
    buildFix: () =>
      `<!-- Use native DOM order with tabindex="0" instead of positive tabindex values -->\n<button type="button">Continue</button>`,
  },

  // ProofLab 3.0 Behavioral Trap Probes ("Caught Beyond Lighthouse/Axe")
  modal_keyboard_trap: {
    criterion: WCAG_CRITERIA['2.1.2'],
    buildFix: (selector) =>
      `// Cycle Tab / Shift+Tab within modal focusables and allow Escape dismissal\nmodalEl.addEventListener('keydown', (e) => {\n  if (e.key === 'Escape') { closeModal(); triggerEl.focus(); }\n  if (e.key === 'Tab' && focusables.length > 0) {\n    if (e.shiftKey && document.activeElement === focusables[0]) { e.preventDefault(); focusables.at(-1).focus(); }\n    else if (!e.shiftKey && document.activeElement === focusables.at(-1)) { e.preventDefault(); focusables[0].focus(); }\n  }\n}); // Target: ${safeSel(selector, '[role="dialog"]')}`,
  },
  modal_focus_escape: {
    criterion: WCAG_CRITERIA['2.4.3'],
    buildFix: () =>
      `<div role="dialog" aria-modal="true" aria-labelledby="dialog-title">\n  <button type="button" onclick="closeDialog()">Close</button>\n</div>\n<!-- Use native <dialog>.showModal() or apply inert to background <main> while open -->`,
  },
  modal_escape_broken: {
    criterion: WCAG_CRITERIA['2.1.2'],
    buildFix: () =>
      `window.addEventListener('keydown', (e) => {\n  if (e.key === 'Escape' && isDialogOpen) {\n    closeDialog();\n    triggerButton?.focus();\n  }\n});`,
  },
  modal_focus_not_restored: {
    criterion: WCAG_CRITERIA['2.4.3'],
    buildFix: (selector) =>
      `function closeDialog() {\n  dialogEl.close();\n  document.querySelector('${safeSel(selector, '[aria-haspopup="dialog"]')?.replace(/'/g, "\\'")}')?.focus();\n}`,
  },
  keyboard_focus_trap: {
    criterion: WCAG_CRITERIA['2.1.2'],
    buildFix: (selector) =>
      `/* Remove keydown handlers that call event.preventDefault() on Tab without an exit */\n${safeSel(selector, '.trapped-control')}:focus-visible {\n  outline: 2px solid currentColor;\n}`,
  },
  keyboard_unreachable_control: {
    criterion: WCAG_CRITERIA['2.1.1'],
    buildFix: (selector) =>
      `<!-- Replace clickable <div> or tabindex="-1" with native <button> or tabindex="0" -->\n<button type="button" class="${safeSel(selector, 'action-btn').replace(/^[.#]/, '')}">Perform action</button>`,
  },
  hidden_focus_trap: {
    criterion: WCAG_CRITERIA['2.4.7'],
    buildFix: (selector) =>
      `/* Hide inactive elements from Tab order until opened */\n${safeSel(selector, '.hidden-control')}[hidden],\n${safeSel(selector, '.hidden-control')}[aria-hidden="true"] {\n  display: none;\n}`,
  },
  missing_focus_indicator: {
    criterion: WCAG_CRITERIA['2.4.7'],
    buildFix: (selector) =>
      `${safeSel(selector, 'button, a')}:focus-visible {\n  outline: 2px solid #60A5FA;\n  outline-offset: 2px;\n}`,
  },
  hover_only_control: {
    criterion: WCAG_CRITERIA['2.1.1'],
    buildFix: (selector) =>
      `/* Reveal actions on keyboard focus AND touch devices (not only :hover) */\n${safeSel(selector, '.card')} .actions,\n@media (hover: none) {\n  .card .actions { opacity: 1; visibility: visible; pointer-events: auto; }\n}\n.card:focus-within .actions { opacity: 1; visibility: visible; }`,
  },
  contradictory_copy_claim: {
    criterion: WCAG_CRITERIA['3.2.4'],
    buildFix: (_, ctx) =>
      `<!-- Reconcile conflicting claims (${ctx?.measuredValue ?? 'pricing / discount mismatch'}) into one verified source-of-truth value -->\n<span class="promo-badge">Save 50% on annual billing</span>`,
  },
  competing_primary_ctas: {
    criterion: WCAG_CRITERIA['best-practice'],
    buildFix: () =>
      `<!-- Keep 1 primary CTA per screen and demote alternatives to secondary/ghost style -->\n<button type="button" class="btn-primary">Start Free Trial</button>\n<button type="button" class="btn-secondary">Compare Plans</button>`,
  },

  // Responsive & Heuristic checks
  horizontal_overflow: {
    criterion: WCAG_CRITERIA['1.4.10'],
    buildFix: (selector) =>
      `${safeSel(selector, '.overflowing-container')} {\n  max-width: 100%;\n  box-sizing: border-box;\n  overflow-x: auto;\n}`,
  },
  missing_accessible_name: {
    criterion: WCAG_CRITERIA['4.1.2'],
    buildFix: () =>
      `<button type="button" aria-label="Descriptive action name">\n  <svg aria-hidden="true">...</svg>\n</button>`,
  },
  unlabelled_control: {
    criterion: WCAG_CRITERIA['4.1.2'],
    buildFix: () =>
      `<label for="field-id">Field label</label>\n<input id="field-id" type="text" />`,
  },
  small_tap_target: {
    criterion: WCAG_CRITERIA['2.5.8'],
    buildFix: (selector) =>
      `${safeSel(selector, '.icon-button')} {\n  min-width: 44px;\n  min-height: 44px;\n  padding: 10px;\n}`,
  },
  broken_image: {
    criterion: WCAG_CRITERIA['1.1.1'],
    buildFix: () =>
      `<img src="/assets/valid-image.webp" alt="Clear image description" width="640" height="360" />`,
  },
  text_clipping: {
    criterion: WCAG_CRITERIA['1.4.10'],
    buildFix: (selector) =>
      `${safeSel(selector, '.clipped-text')} {\n  white-space: normal;\n  overflow-wrap: anywhere;\n}`,
  },
  reduced_motion_hides_content: {
    criterion: WCAG_CRITERIA['2.3.3'],
    buildFix: () =>
      `@media (prefers-reduced-motion: reduce) {\n  .reveal-target { opacity: 1 !important; transform: none !important; animation: none !important; }\n}`,
  },
  reduced_motion_infinite_animation: {
    criterion: WCAG_CRITERIA['2.3.3'],
    buildFix: (selector) =>
      `@media (prefers-reduced-motion: reduce) {\n  ${safeSel(selector, '.animated-el')} { animation: none !important; transition: none !important; }\n}`,
  },
  dead_click: {
    criterion: WCAG_CRITERIA['4.1.2'],
    buildFix: (selector) =>
      `<!-- Ensure ${safeSel(selector, 'button')} triggers a visible DOM/route/ARIA update on click -->\n<button type="button" onClick={handleAction}>Continue</button>`,
  },
  missing_skip_link: {
    criterion: WCAG_CRITERIA['2.4.1'],
    buildFix: () =>
      `<a href="#main-content" class="skip-link">Skip to main content</a>\n<main id="main-content" tabindex="-1">...</main>`,
  },
  lab_lcp_above_target: {
    criterion: WCAG_CRITERIA['best-practice'],
    buildFix: () =>
      `<link rel="preload" as="image" href="/hero.webp" fetchpriority="high" />\n<img src="/hero.webp" width="1200" height="720" decoding="async" alt="..." />`,
  },
  lab_cls_above_target: {
    criterion: WCAG_CRITERIA['best-practice'],
    buildFix: () =>
      `img, iframe, .media-slot {\n  aspect-ratio: 16 / 9;\n  width: 100%;\n  height: auto;\n}`,
  },
};

export function lookupWcagAndFix(
  ruleId: string,
  context?: { selector?: string; measuredValue?: string; help?: string; suggestedFix?: string },
): WcagAndFixInfo {
  const normalized = ruleId.trim();
  const direct = RULE_CATALOG[normalized];
  if (direct) {
    return {
      wcagCriterion: direct.criterion,
      codeFix: direct.buildFix(context?.selector, {
        measuredValue: context?.measuredValue,
      }),
    };
  }

  if (normalized.startsWith('aria-')) {
    return {
      wcagCriterion: WCAG_CRITERIA['4.1.2'],
      codeFix: `<!-- Verify valid WAI-ARIA role/state attributes on ${safeSel(context?.selector)} -->\n<button type="button" aria-expanded="false" aria-controls="panel-1">Toggle panel</button>`,
    };
  }

  if (normalized.startsWith('task_')) {
    return {
      wcagCriterion: WCAG_CRITERIA['best-practice'],
      codeFix:
        context?.suggestedFix ??
        `// Verify "${safeSel(context?.selector, 'target step')}" updates visible DOM state without runtime errors`,
    };
  }

  return {
    wcagCriterion: WCAG_CRITERIA['best-practice'],
    codeFix:
      context?.suggestedFix ??
      `<!-- Review ${safeSel(context?.selector)} semantics and keyboard/contrast behavior (${context?.help ?? normalized}) -->`,
  };
}
