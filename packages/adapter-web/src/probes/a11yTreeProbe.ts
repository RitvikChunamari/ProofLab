import type { Page } from 'playwright-core';
import type { A11yTreeNode, A11yTreeSnapshot } from '@prooflab/core';

/**
 * Captures a compact, structured Accessibility Tree snapshot for the active route/viewport
 * so AI coding assistants can inspect semantic roles, accessible names, states, and missing labels
 * directly in JSON without guessing from flat screenshots.
 */
export async function captureA11yTreeSnapshot(
  page: Page,
  route: string,
  viewport: string,
): Promise<A11yTreeSnapshot> {
  const nodes: A11yTreeNode[] = await page.evaluate(() => {
    const buildSelector = (node: Element): string => {
      if (node.id) return `#${CSS.escape(node.id)}`;
      const tag = node.tagName.toLowerCase();
      const dtid = node.getAttribute('data-testid');
      if (dtid) return `${tag}[data-testid="${dtid.replace(/"/g, '\\"')}"]`;
      const nameAttr = node.getAttribute('name');
      if (nameAttr) return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
      const cls = Array.from(node.classList)
        .filter(Boolean)
        .slice(0, 2)
        .map((c) => `.${CSS.escape(c)}`)
        .join('');
      return cls ? `${tag}${cls}` : tag;
    };

    const isVisible = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur) {
        if (cur.getAttribute('aria-hidden') === 'true') return false;
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        cur = cur.parentElement;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const computeName = (el: Element): string => {
      const ariaLabel = el.getAttribute('aria-label')?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = el.getAttribute('aria-labelledby')?.trim();
      if (labelledBy) {
        const joined = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
          .filter(Boolean)
          .join(' ');
        if (joined) return joined;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'img') return el.getAttribute('alt')?.trim() ?? '';
      if (tag === 'input' || tag === 'select' || tag === 'textarea') {
        const inputEl = el as HTMLInputElement;
        if (inputEl.labels && inputEl.labels.length > 0) {
          const joined = Array.from(inputEl.labels)
            .map((l) => l.textContent?.trim() ?? '')
            .filter(Boolean)
            .join(' ');
          if (joined) return joined;
        }
        if (
          tag === 'input' &&
          ['submit', 'button', 'reset'].includes((inputEl.type || '').toLowerCase()) &&
          inputEl.value.trim()
        ) {
          return inputEl.value.trim();
        }
        return inputEl.placeholder?.trim() ?? '';
      }
      return (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    };

    const inferRole = (el: Element): { role: string; level?: number; needsName: boolean } | null => {
      const explicit = el.getAttribute('role')?.trim().toLowerCase();
      const tag = el.tagName.toLowerCase();
      if (explicit) {
        const needsName = [
          'button',
          'link',
          'textbox',
          'searchbox',
          'combobox',
          'checkbox',
          'radio',
          'switch',
          'tab',
          'menuitem',
          'dialog',
          'alertdialog',
        ].includes(explicit);
        return { role: explicit, needsName };
      }

      if (/^h[1-6]$/.test(tag)) {
        return { role: 'heading', level: Number.parseInt(tag.slice(1), 10), needsName: true };
      }
      switch (tag) {
        case 'header':
          return { role: 'banner', needsName: false };
        case 'nav':
          return { role: 'navigation', needsName: false };
        case 'main':
          return { role: 'main', needsName: false };
        case 'footer':
          return { role: 'contentinfo', needsName: false };
        case 'aside':
          return { role: 'complementary', needsName: false };
        case 'dialog':
          return { role: 'dialog', needsName: false };
        case 'button':
          return { role: 'button', needsName: true };
        case 'a':
          return el.hasAttribute('href') ? { role: 'link', needsName: true } : null;
        case 'select':
          return { role: 'combobox', needsName: true };
        case 'textarea':
          return { role: 'textbox', needsName: true };
        case 'input': {
          const type = (el.getAttribute('type') ?? 'text').toLowerCase();
          if (type === 'hidden') return null;
          if (type === 'checkbox') return { role: 'checkbox', needsName: true };
          if (type === 'radio') return { role: 'radio', needsName: true };
          if (type === 'search') return { role: 'searchbox', needsName: true };
          if (type === 'submit' || type === 'button' || type === 'reset') {
            return { role: 'button', needsName: true };
          }
          return { role: 'textbox', needsName: true };
        }
        case 'img':
          return el.getAttribute('alt') === '' ? null : { role: 'img', needsName: true };
        default:
          return null;
      }
    };

    const collected: Array<{
      role: string;
      name: string;
      disabled?: boolean;
      expanded?: boolean;
      missingName?: boolean;
      level?: number;
      selector?: string;
    }> = [];

    const all = Array.from(
      document.querySelectorAll(
        'header, nav, main, footer, aside, dialog, h1, h2, h3, h4, h5, h6, button, a[href], input, select, textarea, img, [role]',
      ),
    );

    for (const el of all) {
      if (collected.length >= 150) break;
      if (!isVisible(el)) continue;
      const meta = inferRole(el);
      if (!meta) continue;
      const name = computeName(el);
      const missingName = meta.needsName && name.length === 0;
      const disabled =
        el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';
      const expandedAttr = el.getAttribute('aria-expanded');
      const expanded =
        expandedAttr === 'true' ? true : expandedAttr === 'false' ? false : undefined;

      collected.push({
        role: meta.role,
        name,
        ...(disabled ? { disabled: true } : {}),
        ...(expanded !== undefined ? { expanded } : {}),
        ...(missingName ? { missingName: true } : {}),
        ...(meta.level !== undefined ? { level: meta.level } : {}),
        selector: buildSelector(el),
      });
    }

    return collected;
  });

  const unlabeledCount = nodes.filter((n) => n.missingName === true).length;

  return {
    route,
    viewport,
    totalNodes: nodes.length,
    unlabeledCount,
    nodes,
  };
}
