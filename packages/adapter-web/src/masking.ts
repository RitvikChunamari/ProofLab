import fs from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright-core';
import {
  SENSITIVE_DOM_SELECTORS,
  type EvidenceArtifactRef,
  type SecretRedactor,
} from '@prooflab/core';

export function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'index';
}

export interface CaptureScreenshotOptions {
  page: Page;
  route: string;
  viewport: string;
  label: string;
  filename: string;
  fullPage?: boolean;
}

export class ScreenshotManager {
  private capturedCount = 0;
  private readonly artifacts: EvidenceArtifactRef[] = [];

  constructor(
    private readonly artifactDir: string,
    private readonly maxScreenshots: number,
    private readonly redactor: SecretRedactor,
  ) {}

  getArtifacts(): EvidenceArtifactRef[] {
    return [...this.artifacts];
  }

  async capture(options: CaptureScreenshotOptions): Promise<string | undefined> {
    if (this.capturedCount >= this.maxScreenshots) {
      return undefined;
    }

    await fs.mkdir(this.artifactDir, { recursive: true });
    const filePath = path.join(this.artifactDir, options.filename);

    const selectors = [...SENSITIVE_DOM_SELECTORS];
    const maskCss = `${selectors.join(', ')} { filter: blur(8px) !important; color: transparent !important; text-shadow: 0 0 8px #000 !important; caret-color: transparent !important; }`;

    let maskedCount = 0;
    try {
      maskedCount = await options.page.evaluate(
        ({ selectorList, cssText }) => {
          let count = 0;
          try {
            count = document.querySelectorAll(selectorList.join(', ')).length;
          } catch {
            count = 0;
          }
          const existing = document.querySelector('style[data-prooflab-mask="true"]');
          if (existing) {
            existing.remove();
          }
          const styleEl = document.createElement('style');
          styleEl.setAttribute('data-prooflab-mask', 'true');
          styleEl.textContent = cssText;
          (document.head ?? document.documentElement).appendChild(styleEl);
          return count;
        },
        { selectorList: selectors, cssText: maskCss },
      );

      if (maskedCount > 0) {
        this.redactor.recordMaskedDomInputs(maskedCount);
      }

      await options.page.screenshot({
        path: filePath,
        fullPage: options.fullPage ?? true,
      });

      this.capturedCount += 1;
      this.artifacts.push({
        id: `artifact-screenshot-${this.capturedCount}-${sanitizeSlug(options.filename)}`,
        kind: 'screenshot',
        label: options.label,
        route: options.route,
        viewport: options.viewport,
        path: filePath,
        createdAtIso: new Date().toISOString(),
      });
      return filePath;
    } finally {
      await options.page
        .evaluate(() => {
          document
            .querySelectorAll('style[data-prooflab-mask="true"]')
            .forEach((node) => node.remove());
        })
        .catch(() => {});
    }
  }
}
