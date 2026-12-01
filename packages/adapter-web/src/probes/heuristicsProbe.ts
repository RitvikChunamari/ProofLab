import type { Page } from 'playwright-core';
import type {
  AuditChecksConfig,
  HeuristicFinding,
  ViewportPreset,
} from '@prooflab/core';
import { sanitizeSlug } from '../masking.js';
import { measureSelectorsBoundingBoxPct } from './boundingBox.js';

export interface HeuristicsProbeInput {
  page: Page;
  route: string;
  viewport: ViewportPreset;
  checks: AuditChecksConfig;
  screenshotPath?: string;
}

interface RawHeuristicsEvaluation {
  viewportWidth: number;
  scrollWidth: number;
  overflowPx: number;
  offendingOverflow: {
    selector: string;
    right: number;
    width: number;
  } | null;
  unlabelledControls: Array<{
    selector: string;
    tagName: string;
  }>;
  smallTapTargets: Array<{
    selector: string;
    width: number;
    height: number;
    severity: 'serious' | 'moderate';
  }>;
  brokenImages: Array<{
    selector: string;
    src: string;
  }>;
  clippedTexts: Array<{
    selector: string;
    scrollWidth: number;
    clientWidth: number;
  }>;
}

export async function runHeuristicsProbe(
  input: HeuristicsProbeInput,
): Promise<HeuristicFinding[]> {
  const raw: RawHeuristicsEvaluation = await input.page.evaluate(
    ({ checkResponsive, isMobile, configuredViewportWidth }) => {
      const buildSelector = (node: Element): string => {
        if (node.id) {
          return `#${CSS.escape(node.id)}`;
        }
        const tag = node.tagName.toLowerCase();
        const nameAttr = node.getAttribute('name');
        if (nameAttr) {
          return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
        }
        const dataTestId = node.getAttribute('data-testid');
        if (dataTestId) {
          return `${tag}[data-testid="${dataTestId.replace(/"/g, '\\"')}"]`;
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

      const isVisible = (el: Element): boolean => {
        const cs = getComputedStyle(el);
        if (
          cs.display === 'none' ||
          cs.visibility === 'hidden' ||
          Number.parseFloat(cs.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const isAriaHiddenTree = (el: Element): boolean => {
        let cur: Element | null = el;
        while (cur) {
          if (cur.getAttribute('aria-hidden') === 'true') {
            return true;
          }
          cur = cur.parentElement;
        }
        return false;
      };

      const getElementDepth = (el: Element): number => {
        let depth = 0;
        let cur: Element | null = el;
        while (cur) {
          depth += 1;
          cur = cur.parentElement;
        }
        return depth;
      };

      const getAccessibleVisibleText = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) {
          return node.textContent ?? '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return '';
        }
        const el = node as Element;
        const tag = el.tagName.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'noscript') {
          return '';
        }
        if (el.getAttribute('aria-hidden') === 'true') {
          return '';
        }
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') {
          return '';
        }
        if (tag === 'img') {
          return el.getAttribute('alt') ?? '';
        }
        if (tag === 'svg') {
          const svgLabel = el.getAttribute('aria-label');
          if (svgLabel && svgLabel.trim()) return svgLabel;
          const titleNode = el.querySelector('title');
          return titleNode?.textContent ?? '';
        }
        let text = '';
        for (const child of Array.from(el.childNodes)) {
          text += ` ${getAccessibleVisibleText(child)}`;
        }
        return text;
      };

      const computeAccessibleName = (el: Element): string => {
        const ariaLabel = el.getAttribute('aria-label')?.trim();
        if (ariaLabel) return ariaLabel;

        const labelledBy = el.getAttribute('aria-labelledby')?.trim();
        if (labelledBy) {
          const parts = labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
            .filter(Boolean);
          if (parts.length > 0) return parts.join(' ');
        }

        const title = el.getAttribute('title')?.trim();
        if (title) return title;

        const tag = el.tagName.toLowerCase();
        if (tag === 'input' || tag === 'select' || tag === 'textarea') {
          const inputEl = el as HTMLInputElement;
          if (inputEl.labels && inputEl.labels.length > 0) {
            const labelText = Array.from(inputEl.labels)
              .map((l) => l.textContent?.trim() ?? '')
              .filter(Boolean)
              .join(' ');
            if (labelText) return labelText;
          }
          if (tag === 'input') {
            const type = (inputEl.type || 'text').toLowerCase();
            if (
              (type === 'submit' || type === 'button' || type === 'reset') &&
              inputEl.value.trim()
            ) {
              return inputEl.value.trim();
            }
            if (type === 'image' && inputEl.alt.trim()) {
              return inputEl.alt.trim();
            }
          }
          return '';
        }

        return getAccessibleVisibleText(el).replace(/\s+/g, ' ').trim();
      };

      // 1. Horizontal overflow
      // Under mobile emulation, Chromium may expand window.innerWidth to fit wide content,
      // so compare against the configured/client viewport width.
      const viewportWidth = Math.min(
        configuredViewportWidth,
        window.innerWidth,
        document.documentElement.clientWidth || configuredViewportWidth,
      );
      const scrollWidth = Math.max(
        document.documentElement.scrollWidth,
        document.body ? document.body.scrollWidth : 0,
      );
      const overflowPx =
        checkResponsive && scrollWidth > viewportWidth + 1
          ? Math.ceil(scrollWidth - viewportWidth)
          : 0;

      let offendingOverflow: RawHeuristicsEvaluation['offendingOverflow'] = null;
      if (overflowPx > 0) {
        const candidates: Array<{
          el: Element;
          right: number;
          width: number;
          depth: number;
        }> = [];
        for (const el of Array.from(document.querySelectorAll('body *'))) {
          if (!isVisible(el)) continue;
          const rect = el.getBoundingClientRect();
          if (rect.right > viewportWidth + 1) {
            candidates.push({
              el,
              right: rect.right,
              width: rect.width,
              depth: getElementDepth(el),
            });
          }
        }

        if (candidates.length > 0) {
          const maxRight = Math.max(...candidates.map((c) => c.right));
          const nearMax = candidates.filter((c) => maxRight - c.right <= 2);

          // Prefer container table over internal tr/td/th when the table itself overflows
          const nonTableCell = nearMax.filter(
            (c) =>
              !['td', 'th', 'tr', 'tbody', 'thead', 'tfoot'].includes(
                c.el.tagName.toLowerCase(),
              ),
          );
          const pool = nonTableCell.length > 0 ? nonTableCell : nearMax;
          pool.sort((a, b) => {
            const aHasId = a.el.id ? 1 : 0;
            const bHasId = b.el.id ? 1 : 0;
            if (bHasId !== aHasId) return bHasId - aHasId;
            return b.depth - a.depth;
          });
          const best = pool[0]!;
          offendingOverflow = {
            selector: buildSelector(best.el),
            right: Math.ceil(best.right),
            width: Math.ceil(best.width),
          };
        }
      }

      // 2. Unlabelled interactive controls + 3. Small tap targets on mobile
      const unlabelledControls: RawHeuristicsEvaluation['unlabelledControls'] = [];
      const smallTapTargets: RawHeuristicsEvaluation['smallTapTargets'] = [];
      const interactiveNodes = Array.from(
        document.querySelectorAll(
          'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"]',
        ),
      );

      for (const el of interactiveNodes) {
        if (!isVisible(el) || isAriaHiddenTree(el)) continue;
        const selector = buildSelector(el);
        const name = computeAccessibleName(el);
        if (!name) {
          unlabelledControls.push({
            selector,
            tagName: el.tagName.toLowerCase(),
          });
        }

        if (checkResponsive && isMobile) {
          const rect = el.getBoundingClientRect();
          if (rect.width < 24 || rect.height < 24) {
            smallTapTargets.push({
              selector,
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              severity: 'serious',
            });
          } else if (rect.width < 44 || rect.height < 44) {
            smallTapTargets.push({
              selector,
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              severity: 'moderate',
            });
          }
        }
      }

      // 4. Broken images
      const brokenImages: RawHeuristicsEvaluation['brokenImages'] = [];
      for (const img of Array.from(document.querySelectorAll('img'))) {
        const cs = getComputedStyle(img);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const src = img.getAttribute('src')?.trim() ?? '';
        if (src.length > 0 && img.complete && img.naturalWidth === 0) {
          brokenImages.push({
            selector: buildSelector(img),
            src,
          });
        }
      }

      // 5. Severe horizontal text clipping
      const clippedTexts: RawHeuristicsEvaluation['clippedTexts'] = [];
      if (checkResponsive) {
        for (const el of Array.from(
          document.querySelectorAll(
            'h1, h2, h3, h4, h5, h6, p, button, a, label, span, li, td, th',
          ),
        )) {
          if (!isVisible(el)) continue;
          const hasDirectText = Array.from(el.childNodes).some(
            (child: ChildNode) =>
              child.nodeType === Node.TEXT_NODE &&
              (child.textContent ?? '').trim().length > 0,
          );
          if (!hasDirectText) continue;
          const cs = getComputedStyle(el);
          const hidesHorizontal =
            cs.overflowX === 'hidden' || cs.overflowX === 'clip';
          if (
            hidesHorizontal &&
            cs.textOverflow !== 'ellipsis' &&
            el.clientWidth > 0 &&
            el.scrollWidth > el.clientWidth + 8
          ) {
            clippedTexts.push({
              selector: buildSelector(el),
              scrollWidth: Math.ceil(el.scrollWidth),
              clientWidth: Math.ceil(el.clientWidth),
            });
          }
        }
      }

      return {
        viewportWidth,
        scrollWidth,
        overflowPx,
        offendingOverflow,
        unlabelledControls: unlabelledControls.slice(0, 20),
        smallTapTargets: smallTapTargets.slice(0, 20),
        brokenImages: brokenImages.slice(0, 10),
        clippedTexts: clippedTexts.slice(0, 10),
      };
    },
    {
      checkResponsive: input.checks.responsive,
      isMobile: input.viewport.isMobile,
      configuredViewportWidth: input.viewport.width,
    },
  );

  const findings: HeuristicFinding[] = [];
  const routeSlug = sanitizeSlug(input.route);
  const viewportSlug = sanitizeSlug(input.viewport.name);

  const selectorsToMeasure = [
    ...(raw.offendingOverflow?.selector ? [raw.offendingOverflow.selector] : []),
    ...raw.unlabelledControls.map((c) => c.selector),
    ...raw.smallTapTargets.map((t) => t.selector),
    ...raw.brokenImages.map((img) => img.selector),
    ...raw.clippedTexts.map((clip) => clip.selector),
  ];
  const boxes = await measureSelectorsBoundingBoxPct(input.page, selectorsToMeasure);

  if (raw.overflowPx > 0) {
    const selector = raw.offendingOverflow?.selector ?? 'body';
    findings.push({
      id: `heuristic-overflow-${routeSlug}-${viewportSlug}-${sanitizeSlug(selector)}`,
      ruleId: 'horizontal_overflow',
      severity: 'serious',
      title: `Horizontal overflow of ${raw.overflowPx}px at ${input.viewport.name}`,
      route: input.route,
      viewport: input.viewport.name,
      selector,
      measuredValue: `${raw.overflowPx}px overflow (scrollWidth ${raw.scrollWidth}px > viewport ${raw.viewportWidth}px)`,
      description: `Page content exceeds the ${raw.viewportWidth}px viewport by ${raw.overflowPx}px on ${input.route} (${input.viewport.name}). Offending element "${selector}" extends to ${raw.offendingOverflow?.right ?? raw.scrollWidth}px.`,
      userImpact:
        'Users on narrower screens must horizontally pan to read content or reach controls, breaking responsive layout usability.',
      suggestedFix: `Constrain "${selector}" with max-width: 100%, responsive wrapping, or an inner overflow-x: auto scroll container so document width stays within ${raw.viewportWidth}px.`,
      ...(boxes[selector] ? { boundingBox: boxes[selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  for (const ctrl of raw.unlabelledControls) {
    findings.push({
      id: `heuristic-unlabelled-${routeSlug}-${viewportSlug}-${sanitizeSlug(ctrl.selector)}`,
      ruleId: 'missing_accessible_name',
      severity: 'critical',
      title: `Interactive ${ctrl.tagName} is missing an accessible name (${ctrl.selector})`,
      route: input.route,
      viewport: input.viewport.name,
      selector: ctrl.selector,
      measuredValue: 'no visible text, aria-label, aria-labelledby, title, or label',
      description: `Interactive <${ctrl.tagName}> element "${ctrl.selector}" on ${input.route} (${input.viewport.name}) has no accessible name.`,
      userImpact:
        'Screen-reader and voice-control users hear an unlabelled control and cannot tell what activating it will do.',
      suggestedFix: `Add clear visible text, an explicit aria-label, aria-labelledby, or an associated <label> element to "${ctrl.selector}".`,
      ...(boxes[ctrl.selector] ? { boundingBox: boxes[ctrl.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  for (const target of raw.smallTapTargets) {
    findings.push({
      id: `heuristic-tap-target-${routeSlug}-${viewportSlug}-${sanitizeSlug(target.selector)}`,
      ruleId: 'small_tap_target',
      severity: target.severity,
      title: `Undersized mobile tap target (${target.width}x${target.height}px) on ${target.selector}`,
      route: input.route,
      viewport: input.viewport.name,
      selector: target.selector,
      measuredValue: `${target.width}x${target.height}px`,
      description: `Control "${target.selector}" measures ${target.width}x${target.height}px on mobile viewport ${input.viewport.name} (${target.severity === 'serious' ? 'below 24x24px WCAG 2.2 AA minimum' : 'below 44x44px recommended touch target'}).`,
      userImpact:
        'Mobile users are prone to mis-taps or difficulty activating compact controls with a thumb or finger.',
      suggestedFix: `Increase clickable dimensions or padding on "${target.selector}" to at least 44x44px (minimum 24x24px with adequate spacing).`,
      ...(boxes[target.selector] ? { boundingBox: boxes[target.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  for (const img of raw.brokenImages) {
    findings.push({
      id: `heuristic-broken-image-${routeSlug}-${viewportSlug}-${sanitizeSlug(img.selector)}`,
      ruleId: 'broken_image',
      severity: 'serious',
      title: `Broken image detected (${img.selector})`,
      route: input.route,
      viewport: input.viewport.name,
      selector: img.selector,
      measuredValue: `naturalWidth: 0 (src: ${img.src})`,
      description: `Image "${img.selector}" failed to load (naturalWidth === 0) on ${input.route} (${input.viewport.name}).`,
      userImpact:
        'Visual information is missing and broken image placeholders degrade trust and clarity.',
      suggestedFix:
        'Verify the image asset path, network availability, and fallback rendering.',
      ...(boxes[img.selector] ? { boundingBox: boxes[img.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  for (const clip of raw.clippedTexts) {
    findings.push({
      id: `heuristic-text-clip-${routeSlug}-${viewportSlug}-${sanitizeSlug(clip.selector)}`,
      ruleId: 'text_clipping',
      severity: 'moderate',
      title: `Horizontal text clipping detected on ${clip.selector}`,
      route: input.route,
      viewport: input.viewport.name,
      selector: clip.selector,
      measuredValue: `scrollWidth ${clip.scrollWidth}px > clientWidth ${clip.clientWidth}px`,
      description: `Text inside "${clip.selector}" is horizontally clipped (${clip.scrollWidth}px content inside ${clip.clientWidth}px box) without ellipsis on ${input.route} (${input.viewport.name}).`,
      userImpact:
        'Users cannot read truncated labels or headings cleanly at this viewport width.',
      suggestedFix: `Allow wrapping (white-space: normal; overflow-wrap: anywhere) or expand container width for "${clip.selector}".`,
      ...(boxes[clip.selector] ? { boundingBox: boxes[clip.selector] } : {}),
      ...(input.screenshotPath ? { screenshotPath: input.screenshotPath } : {}),
    });
  }

  return findings;
}
