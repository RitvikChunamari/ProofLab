import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  buildWorkspaceSourceIndex,
  lookupWcagAndFix,
  mapFindingToSource,
} from '@prooflab/core';

const tempDirs: string[] = [];

afterAll(async () => {
  await Promise.all(tempDirs.map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('ProofLab 3.0 Source Mapper & WCAG 2.2 Catalog', () => {
  it('maps DOM selectors and copy claims to exact file:line while skipping node_modules and .env files', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prooflab-srcmap-'));
    tempDirs.push(dir);

    await fs.mkdir(path.join(dir, 'src'), { recursive: true });
    await fs.mkdir(path.join(dir, 'node_modules', 'pkg'), { recursive: true });

    await fs.writeFile(
      path.join(dir, '.env.local'),
      'API_KEY=ignored\nid="secret-el"\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'node_modules', 'pkg', 'index.js'),
      'const id = "primary-cta";\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'src', 'Hero.tsx'),
      [
        'export function Hero() {',
        '  return (',
        '    <section>',
        '      <button id="primary-cta" data-testid="upgrade-btn">',
        '        Save 50%',
        '      </button>',
        '    </section>',
        '  );',
        '}',
      ].join('\n'),
      'utf8',
    );

    const index = await buildWorkspaceSourceIndex(dir);
    expect(index.files.map((f) => f.relativePath)).toEqual(['src/Hero.tsx']);

    const byId = mapFindingToSource(index, { selector: '#primary-cta' });
    expect(byId).toEqual({
      filePath: 'src/Hero.tsx',
      line: 4,
      matchReason: 'id selector match: "primary-cta"',
    });

    const byTestId = mapFindingToSource(index, {
      selector: 'button[data-testid="upgrade-btn"]',
    });
    expect(byTestId?.filePath).toBe('src/Hero.tsx');
    expect(byTestId?.line).toBe(4);

    const byText = mapFindingToSource(index, {
      textHints: ['Save 50%'],
    });
    expect(byText?.filePath).toBe('src/Hero.tsx');
    expect(byText?.line).toBe(5);

    const skippedSecret = mapFindingToSource(index, { selector: '#secret-el' });
    expect(skippedSecret).toBeUndefined();
  });

  it('provides canonical WCAG 2.2 criterion links and minimal copy-paste fixes', () => {
    const modalFix = lookupWcagAndFix('modal_escape_broken');
    expect(modalFix.wcagCriterion.id).toBe('2.1.2');
    expect(modalFix.wcagCriterion.url).toContain('w3.org/WAI/WCAG22');
    expect(modalFix.codeFix).toContain('Escape');

    const contrastFix = lookupWcagAndFix('color-contrast', { selector: '.subtitle' });
    expect(contrastFix.wcagCriterion.id).toBe('1.4.3');
    expect(contrastFix.codeFix).toContain('.subtitle');
  });
});
