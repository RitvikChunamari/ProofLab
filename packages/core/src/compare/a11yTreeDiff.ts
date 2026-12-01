import type {
  A11yTreeDiff,
  A11yTreeDiffItem,
  A11yTreeNode,
  A11yTreeSnapshot,
} from '../types/audit.js';

function nodeKey(node: A11yTreeNode): string {
  const normRole = node.role.trim().toLowerCase();
  const normName = node.name.trim().replace(/\s+/g, ' ').toLowerCase();
  if (normName.length > 0) {
    return `${normRole}::${normName}`;
  }
  return `${normRole}::${node.selector ?? 'unlabeled'}`;
}

function pairSnapshots(
  baselineSnapshots: A11yTreeSnapshot[],
  candidateSnapshots: A11yTreeSnapshot[],
): Array<{
  route: string;
  viewport: string;
  baseline?: A11yTreeSnapshot;
  candidate?: A11yTreeSnapshot;
}> {
  const pairs: Array<{
    route: string;
    viewport: string;
    baseline?: A11yTreeSnapshot;
    candidate?: A11yTreeSnapshot;
  }> = [];
  const usedBase = new Set<number>();

  candidateSnapshots.forEach((cand) => {
    let baseIdx = baselineSnapshots.findIndex(
      (b, idx) =>
        !usedBase.has(idx) &&
        b.route === cand.route &&
        b.viewport === cand.viewport,
    );
    // In cross-URL A/B comparisons routes may differ slightly (/a vs /b); pair by viewport cleanly.
    if (baseIdx < 0) {
      baseIdx = baselineSnapshots.findIndex(
        (b, idx) => !usedBase.has(idx) && b.viewport === cand.viewport,
      );
    }
    if (baseIdx >= 0) {
      usedBase.add(baseIdx);
    }
    pairs.push({
      route: cand.route,
      viewport: cand.viewport,
      baseline: baseIdx >= 0 ? baselineSnapshots[baseIdx] : undefined,
      candidate: cand,
    });
  });

  baselineSnapshots.forEach((base, idx) => {
    if (!usedBase.has(idx)) {
      pairs.push({
        route: base.route,
        viewport: base.viewport,
        baseline: base,
      });
    }
  });

  return pairs;
}

export function computeA11yTreeDiff(
  baselineSnapshots: A11yTreeSnapshot[] | undefined,
  candidateSnapshots: A11yTreeSnapshot[] | undefined,
): A11yTreeDiff | undefined {
  const baseList = baselineSnapshots ?? [];
  const candList = candidateSnapshots ?? [];
  if (baseList.length === 0 && candList.length === 0) {
    return undefined;
  }

  const added: A11yTreeDiffItem[] = [];
  const removed: A11yTreeDiffItem[] = [];
  const newlyUnlabeled: A11yTreeDiffItem[] = [];
  const fixedLabels: A11yTreeDiffItem[] = [];

  for (const pair of pairSnapshots(baseList, candList)) {
    const baseNodes = pair.baseline?.nodes ?? [];
    const candNodes = pair.candidate?.nodes ?? [];

    const baseByKey = new Map<string, A11yTreeNode>();
    for (const node of baseNodes) {
      const k = nodeKey(node);
      if (!baseByKey.has(k)) baseByKey.set(k, node);
    }

    const candByKey = new Map<string, A11yTreeNode>();
    for (const node of candNodes) {
      const k = nodeKey(node);
      if (!candByKey.has(k)) candByKey.set(k, node);
    }

    for (const [key, node] of candByKey.entries()) {
      if (!baseByKey.has(key)) {
        const item: A11yTreeDiffItem = {
          role: node.role,
          name: node.name || '(unlabeled)',
          route: pair.route,
          viewport: pair.viewport,
          ...(node.selector ? { selector: node.selector } : {}),
        };
        if (node.missingName || !node.name.trim()) {
          newlyUnlabeled.push(item);
        } else {
          added.push(item);
        }
      }
    }

    for (const [key, node] of baseByKey.entries()) {
      if (!candByKey.has(key)) {
        const item: A11yTreeDiffItem = {
          role: node.role,
          name: node.name || '(unlabeled)',
          route: pair.route,
          viewport: pair.viewport,
          ...(node.selector ? { selector: node.selector } : {}),
        };
        if (node.missingName || !node.name.trim()) {
          // Check if the exact same selector gained a proper label in candidate
          const labeledMatch = node.selector
            ? candNodes.find(
                (c) =>
                  c.selector === node.selector &&
                  !c.missingName &&
                  c.name.trim().length > 0,
              )
            : undefined;
          if (labeledMatch) {
            fixedLabels.push({
              role: labeledMatch.role,
              name: labeledMatch.name,
              route: pair.route,
              viewport: pair.viewport,
              ...(labeledMatch.selector
                ? { selector: labeledMatch.selector }
                : {}),
            });
          } else {
            removed.push(item);
          }
        } else {
          removed.push(item);
        }
      }
    }
  }

  const maxItems = 40;
  const trimmedAdded = added.slice(0, maxItems);
  const trimmedRemoved = removed.slice(0, maxItems);
  const trimmedNewlyUnlabeled = newlyUnlabeled.slice(0, maxItems);
  const trimmedFixedLabels = fixedLabels.slice(0, maxItems);

  const summary =
    `A11y tree diff: +${added.length} semantic element(s) added, -${removed.length} removed, ` +
    `${fixedLabels.length} unlabeled control(s) fixed, ${newlyUnlabeled.length} newly unlabeled control(s).`;

  return {
    added: trimmedAdded,
    removed: trimmedRemoved,
    newlyUnlabeled: trimmedNewlyUnlabeled,
    fixedLabels: trimmedFixedLabels,
    summary,
  };
}
