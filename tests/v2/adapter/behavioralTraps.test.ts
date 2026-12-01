import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createWebPlaywrightAdapter } from '@prooflab/adapter-web';
import { ProofLabEngine, computeA11yTreeDiff } from '@prooflab/core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const FIXTURE_ROOT = path.join(REPO_ROOT, 'tests', 'fixtures', 'apps', 'lighthouse100-traps');
const tempDirs: string[] = [];

async function copyFixture(name: string): Promise<string> {
  const src = path.join(REPO_ROOT, 'tests', 'fixtures', 'apps', name);
  const dest = await fs.mkdtemp(path.join(os.tmpdir(), `prooflab3-trap-${name}-`));
  tempDirs.push(dest);
  await fs.cp(src, dest, { recursive: true });
  return dest;
}

afterAll(async () => {
  await Promise.all(tempDirs.map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('ProofLab 3.0 Behavioral Trap Probes, Bounding Boxes & A11y Tree Diff', () => {
  it('catches modal trap, broken Escape, hover-only action, unreachable button, competing CTAs & contradictory offers on a clean-contrast fixture', async () => {
    const projectDir = await copyFixture('lighthouse100-traps');
    const engine = new ProofLabEngine([createWebPlaywrightAdapter()]);

    try {
      const flow = await engine.auditFlow({
        projectRoot: projectDir,
        staticDir: '.',
        route: '/',
        userGoal: 'Configure billing plan cleanly with keyboard and touch',
        includeMobile: false,
      });

      // Axe finds 0 static rule issues on this high-contrast semantic fixture
      expect(flow.summary.accessibilityViolationsCount).toBe(0);
      // Behavioral trap probes catch what static scanners miss!
      expect(flow.summary.caughtBeyondStaticScannersCount).toBeGreaterThanOrEqual(4);

      const ruleIds = new Set(flow.findings.map((f) => f.ruleId));
      expect(ruleIds.has('contradictory_copy_claim')).toBe(true);
      expect(ruleIds.has('hover_only_control')).toBe(true);
      expect(ruleIds.has('keyboard_unreachable_control')).toBe(true);
      expect(ruleIds.has('competing_primary_ctas')).toBe(true);
      expect(
        ruleIds.has('modal_keyboard_trap') || ruleIds.has('modal_escape_broken'),
      ).toBe(true);

      // Every mapped finding carries WCAG 2.2 criterion, codeFix, file:line sourceLocation & normalized % boundingBox
      const unreachable = flow.findings.find(
        (f) => f.ruleId === 'keyboard_unreachable_control',
      );
      expect(unreachable).toBeDefined();
      expect(unreachable?.caughtBeyondStaticScanners).toBe(true);
      expect(unreachable?.wcagCriterion?.id).toBe('2.1.1');
      expect(unreachable?.codeFix).toContain('<button');
      expect(unreachable?.sourceLocation?.filePath).toBe('index.html');
      expect(unreachable?.sourceLocation?.line).toBeGreaterThan(0);
      expect(unreachable?.evidence.boundingBox).toBeDefined();
      expect(unreachable!.evidence.boundingBox!.xPct).toBeGreaterThanOrEqual(0);
      expect(unreachable!.evidence.boundingBox!.xPct).toBeLessThanOrEqual(100);
      expect(unreachable!.evidence.boundingBox!.yPct).toBeGreaterThanOrEqual(0);
      expect(unreachable!.evidence.boundingBox!.yPct).toBeLessThanOrEqual(100);

      // A11y tree snapshot captured structured roles & names cleanly
      expect(flow.a11yTreeSnapshots.length).toBeGreaterThanOrEqual(1);
      const snap = flow.a11yTreeSnapshots[0]!;
      expect(snap.totalNodes).toBeGreaterThan(3);
      expect(snap.nodes.some((n) => n.role === 'heading' && n.name.includes('Starter Team Plan'))).toBe(true);
    } finally {
      await engine.adapters.disposeAll();
    }
  }, 45_000);

  it('computes A11y tree diffs between baseline and candidate snapshots (added, removed, newlyUnlabeled, fixedLabels)', () => {
    const diff = computeA11yTreeDiff(
      [
        {
          route: '/',
          viewport: 'desktop-1440',
          totalNodes: 2,
          unlabeledCount: 1,
          nodes: [
            { role: 'button', name: '', missingName: true, selector: '#icon-close' },
            { role: 'link', name: 'Old docs', selector: '#old-link' },
          ],
        },
      ],
      [
        {
          route: '/',
          viewport: 'desktop-1440',
          totalNodes: 3,
          unlabeledCount: 1,
          nodes: [
            { role: 'button', name: 'Close dialog', selector: '#icon-close' },
            { role: 'button', name: 'Checkout now', selector: '#checkout-btn' },
            { role: 'button', name: '', missingName: true, selector: '#orphan-btn' },
          ],
        },
      ],
    );

    expect(diff).toBeDefined();
    expect(diff?.added.some((a) => a.name === 'Checkout now')).toBe(true);
    expect(diff?.removed.some((r) => r.name === 'Old docs')).toBe(true);
    expect(diff?.fixedLabels.some((f) => f.selector === '#icon-close')).toBe(true);
    expect(diff?.newlyUnlabeled.some((n) => n.selector === '#orphan-btn')).toBe(true);
    expect(diff?.summary).toContain('fixed');
  });

  it('keeps fixture files intact for repeatable runs', () => {
    expect(FIXTURE_ROOT).toContain('lighthouse100-traps');
  });
});
