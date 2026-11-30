// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  assignPresentationOrder,
  classifySpecimenInteraction,
  computeCohortSummary,
  computeComparisonReport,
  createVariantRunResult,
  getVariantForStage,
} from '../../src/domain/experimentEngine';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import type {
  ExperimentSession,
  IncorrectClickEvent,
  PresentationOrder,
  VariantId,
  VariantRunResult,
} from '../../src/domain/types';

function makeIncorrectClick(
  overrides: Partial<IncorrectClickEvent> & Pick<IncorrectClickEvent, 'targetId' | 'label' | 'category' | 'reason'>,
): IncorrectClickEvent {
  return {
    id: overrides.id ?? `err-${overrides.targetId}`,
    timestampOffsetMs: overrides.timestampOffsetMs ?? 1500,
    category: overrides.category,
    targetId: overrides.targetId,
    label: overrides.label,
    reason: overrides.reason,
    inputMethod: overrides.inputMethod ?? 'pointer',
  };
}

function makeRun(
  variantId: VariantId,
  order: PresentationOrder,
  overrides: Partial<VariantRunResult> = {},
): VariantRunResult {
  const testedFirst =
    (order === 'AB' && variantId === 'A') || (order === 'BA' && variantId === 'B');
  const incorrectClicks = overrides.incorrectClicks ?? [];
  const status = overrides.status ?? 'completed';

  return {
    variantId,
    blindedLabel: testedFirst ? 'Interface 01' : 'Interface 02',
    testedFirst,
    status,
    succeeded: status === 'completed',
    elapsedMs: overrides.elapsedMs ?? 3000,
    completionInputMethod:
      status === 'completed' ? (overrides.completionInputMethod ?? 'pointer') : null,
    incorrectClicks,
    incorrectClickCount: overrides.incorrectClickCount ?? incorrectClicks.length,
    startedAtIso: overrides.startedAtIso ?? '2026-11-15T00:00:00.000Z',
    endedAtIso: overrides.endedAtIso ?? '2026-11-15T00:00:03.000Z',
  };
}

function makeSession(params: {
  sessionId: string;
  order: PresentationOrder;
  variantA?: Partial<VariantRunResult>;
  variantB?: Partial<VariantRunResult>;
}): ExperimentSession {
  return {
    schemaVersion: 1,
    sessionId: params.sessionId,
    studyId: VESPERA_STUDY.studyId,
    presentationOrder: params.order,
    createdAtIso: '2026-11-15T00:00:10.000Z',
    variantA: makeRun('A', params.order, params.variantA),
    variantB: makeRun('B', params.order, params.variantB),
  };
}

describe('VESPERA_STUDY definition', () => {
  it('exposes canonical study metadata, verbatim prompt, caveat, and both variant definitions', () => {
    expect(VESPERA_STUDY.studyId).toBe('vespera-espresso-v1');
    expect(VESPERA_STUDY.title).toBe('Vespera Roasters — Single-Origin Espresso Order');
    expect(VESPERA_STUDY.taskPrompt).toBe(
      'You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order.',
    );
    expect(VESPERA_STUDY.methodologicalCaveat).toBe(
      'Task completion, elapsed time, and error clicks measure goal efficiency and click friction for this specific prompt; they do not capture all dimensions of UX quality.',
    );
    expect(VESPERA_STUDY.variants.A.id).toBe('A');
    expect(VESPERA_STUDY.variants.A.name).toBe('Aura Brew (AI Spectacle Variant)');
    expect(VESPERA_STUDY.variants.A.summary.length).toBeGreaterThan(10);
    expect(VESPERA_STUDY.variants.B.id).toBe('B');
    expect(VESPERA_STUDY.variants.B.name).toBe('Vespera Index (Swiss-Editorial Utility Variant)');
    expect(VESPERA_STUDY.variants.B.summary.length).toBeGreaterThan(10);
  });
});

describe('assignPresentationOrder & getVariantForStage', () => {
  it.each([
    { prior: 0, expected: 'AB' as const, first: 'A' as const, second: 'B' as const },
    { prior: 1, expected: 'BA' as const, first: 'B' as const, second: 'A' as const },
    { prior: 2, expected: 'AB' as const, first: 'A' as const, second: 'B' as const },
    { prior: 3, expected: 'BA' as const, first: 'B' as const, second: 'A' as const },
  ])(
    'alternates AB and BA by parity when priorSessionCount=$prior without query override',
    ({ prior, expected, first, second }) => {
      const order = assignPresentationOrder(prior);
      expect(order).toBe(expected);
      expect(getVariantForStage(order, 0)).toBe(first);
      expect(getVariantForStage(order, 1)).toBe(second);
    },
  );

  it('honors explicit AB and BA query overrides case-insensitively', () => {
    expect(assignPresentationOrder(0, 'BA')).toBe('BA');
    expect(assignPresentationOrder(1, 'AB')).toBe('AB');
    expect(assignPresentationOrder(0, 'ba')).toBe('BA');
    expect(assignPresentationOrder(1, 'ab')).toBe('AB');
    expect(getVariantForStage('BA', 0)).toBe('B');
    expect(getVariantForStage('BA', 1)).toBe('A');
  });

  it('falls back safely to parity when queryOrder is invalid, empty, or null', () => {
    expect(assignPresentationOrder(1, 'INVALID')).toBe('BA');
    expect(assignPresentationOrder(2, 'INVALID')).toBe('AB');
    expect(assignPresentationOrder(1, '')).toBe('BA');
    expect(assignPresentationOrder(1, null)).toBe('BA');
    expect(assignPresentationOrder(0, 'ABC')).toBe('AB');
    expect(assignPresentationOrder(-1, undefined)).toBe('BA');
  });
});

describe('classifySpecimenInteraction', () => {
  function setupSpecimenDom(): HTMLElement {
    document.body.innerHTML = `
      <button id="hud-abandon">Abandon Task</button>
      <div id="specimen-root">
        <div data-prooflab-ignore="true">
          <button id="ignored-btn">Stage Helper</button>
        </div>
        <div data-prooflab-surface="hero-card" data-prooflab-label="Hero Card" data-prooflab-reason="Container surface">
          <button data-prooflab-target="primary-goal">
            <span id="goal-inner">Order 1× 250g Bag — $22</span>
          </button>
        </div>
        <button
          data-prooflab-distractor="poetic-ritual-cta"
          data-prooflab-label="Initiate Ritual"
          data-prooflab-reason="Poetic CTA label does not clarify purchase type or product"
        >
          Initiate Ritual
        </button>
        <button data-prooflab-distractor="subscribe-btn">  Subscribe &amp; Save 15%  </button>
        <button id="untagged-btn" aria-label="Roast Notes Drawer">Info</button>
        <a id="untagged-link" href="#origin">Explore Origin</a>
        <div role="button" id="role-btn">Quick Preview</div>
        <label id="untagged-label" for="sub-radio">Subscribe Monthly</label>
        <input id="sub-radio" type="radio" aria-label="Recurring subscription" />
        <select id="grind-select" aria-label="Grind selector"><option>Whole Bean</option></select>
        <textarea id="notes-box" placeholder="Delivery notes"></textarea>
        <span
          data-prooflab-surface="roast-pill"
          data-prooflab-label="Roast Level 02 badge"
          data-prooflab-reason="Decorative metadata badge visually resembles an interactive filter chip"
        >
          <em id="roast-pill-inner">Roast Level 02</em>
        </span>
        <div data-prooflab-surface="terroir-chip">Direct Trade</div>
        <p id="plain-copy">Single-origin Ethiopian beans</p>
        <p id="long-copy">This is a very long descriptive paragraph explaining our Ethiopian high-altitude harvest process in complete detail.</p>
      </div>
    `;
    const root = document.getElementById('specimen-root');
    if (!root) {
      throw new Error('Missing specimen root');
    }
    return root;
  }

  it('ignores null, non-Element nodes, specimenRoot itself, external targets, and data-prooflab-ignore descendants', () => {
    const root = setupSpecimenDom();
    expect(classifySpecimenInteraction(null, root)).toEqual({ kind: 'ignore' });
    expect(classifySpecimenInteraction(document.createTextNode('text'), root)).toEqual({
      kind: 'ignore',
    });
    expect(classifySpecimenInteraction(root, root)).toEqual({ kind: 'ignore' });
    expect(classifySpecimenInteraction(document.getElementById('hud-abandon'), root)).toEqual({
      kind: 'ignore',
    });
    expect(classifySpecimenInteraction(document.getElementById('ignored-btn'), root)).toEqual({
      kind: 'ignore',
    });
  });

  it('classifies primary goal clicks and child hits, distinguishing pointer vs keyboard via eventDetail', () => {
    const root = setupSpecimenDom();
    const goalBtn = root.querySelector('[data-prooflab-target="primary-goal"]');
    const goalInner = document.getElementById('goal-inner');

    expect(classifySpecimenInteraction(goalBtn, root, 1)).toEqual({
      kind: 'primary-goal',
      inputMethod: 'pointer',
    });
    expect(classifySpecimenInteraction(goalInner, root, 0)).toEqual({
      kind: 'primary-goal',
      inputMethod: 'keyboard',
    });
    expect(classifySpecimenInteraction(goalBtn, root)).toEqual({
      kind: 'primary-goal',
      inputMethod: 'pointer',
    });
  });

  it('classifies explicit data-prooflab-distractor elements with metadata or trimmed textContent fallback', () => {
    const root = setupSpecimenDom();
    const ritualBtn = root.querySelector('[data-prooflab-distractor="poetic-ritual-cta"]');
    const subscribeBtn = root.querySelector('[data-prooflab-distractor="subscribe-btn"]');

    expect(classifySpecimenInteraction(ritualBtn, root, 1)).toEqual({
      kind: 'incorrect',
      category: 'decoy',
      targetId: 'poetic-ritual-cta',
      label: 'Initiate Ritual',
      reason: 'Poetic CTA label does not clarify purchase type or product',
      inputMethod: 'pointer',
    });

    const subResult = classifySpecimenInteraction(subscribeBtn, root, 0);
    expect(subResult.kind).toBe('incorrect');
    if (subResult.kind === 'incorrect') {
      expect(subResult.category).toBe('decoy');
      expect(subResult.targetId).toBe('subscribe-btn');
      expect(subResult.label).toBe('Subscribe & Save 15%');
      expect(subResult.inputMethod).toBe('keyboard');
      expect(subResult.reason.length).toBeGreaterThan(0);
    }
  });

  it('classifies untagged interactive controls as decoys with accessible label and competing control reason', () => {
    const root = setupSpecimenDom();

    const btnResult = classifySpecimenInteraction(document.getElementById('untagged-btn'), root, 1);
    expect(btnResult).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Roast Notes Drawer',
      inputMethod: 'pointer',
    });

    const linkResult = classifySpecimenInteraction(document.getElementById('untagged-link'), root, 1);
    expect(linkResult).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Explore Origin',
      inputMethod: 'pointer',
    });

    const roleResult = classifySpecimenInteraction(document.getElementById('role-btn'), root, 0);
    expect(roleResult).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Quick Preview',
      inputMethod: 'keyboard',
    });

    expect(classifySpecimenInteraction(document.getElementById('untagged-label'), root, 1)).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Subscribe Monthly',
      inputMethod: 'pointer',
    });
    expect(classifySpecimenInteraction(document.getElementById('sub-radio'), root, 1)).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Recurring subscription',
      inputMethod: 'pointer',
    });
    expect(classifySpecimenInteraction(document.getElementById('grind-select'), root, 1)).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Grind selector',
      inputMethod: 'pointer',
    });
    expect(classifySpecimenInteraction(document.getElementById('notes-box'), root, 1)).toMatchObject({
      kind: 'incorrect',
      category: 'decoy',
      label: 'Delivery notes',
      inputMethod: 'pointer',
    });
  });

  it('classifies data-prooflab-surface and plain non-interactive surfaces as dead-surface', () => {
    const root = setupSpecimenDom();
    const roastPill = root.querySelector('[data-prooflab-surface="roast-pill"]');
    const roastPillInner = document.getElementById('roast-pill-inner');
    const terroirChip = root.querySelector('[data-prooflab-surface="terroir-chip"]');
    const plainCopy = document.getElementById('plain-copy');
    const longCopy = document.getElementById('long-copy');

    expect(classifySpecimenInteraction(roastPill, root, 1)).toEqual({
      kind: 'incorrect',
      category: 'dead-surface',
      targetId: 'roast-pill',
      label: 'Roast Level 02 badge',
      reason: 'Decorative metadata badge visually resembles an interactive filter chip',
      inputMethod: 'pointer',
    });
    expect(classifySpecimenInteraction(roastPillInner, root, 1)).toEqual({
      kind: 'incorrect',
      category: 'dead-surface',
      targetId: 'roast-pill',
      label: 'Roast Level 02 badge',
      reason: 'Decorative metadata badge visually resembles an interactive filter chip',
      inputMethod: 'pointer',
    });

    expect(classifySpecimenInteraction(terroirChip, root, 1)).toMatchObject({
      kind: 'incorrect',
      category: 'dead-surface',
      targetId: 'terroir-chip',
      label: 'Direct Trade',
      inputMethod: 'pointer',
    });

    expect(classifySpecimenInteraction(plainCopy, root, 1)).toEqual({
      kind: 'incorrect',
      category: 'dead-surface',
      targetId: 'unlinked-surface',
      label: 'Single-origin Ethiopian beans',
      reason: 'Clicked non-interactive surface while looking for the order control',
      inputMethod: 'pointer',
    });

    const longResult = classifySpecimenInteraction(longCopy, root, 1);
    expect(longResult.kind).toBe('incorrect');
    if (longResult.kind === 'incorrect') {
      expect(longResult.label.length).toBeLessThanOrEqual(60);
      expect(longResult.label.endsWith('...')).toBe(true);
    }
  });
});

describe('createVariantRunResult', () => {
  it('records completed run telemetry accurately', () => {
    const result = createVariantRunResult({
      variantId: 'B',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'completed',
      startedAtMs: 1000,
      endedAtMs: 4150,
      startedAtIso: '2026-11-15T00:00:01.000Z',
      endedAtIso: '2026-11-15T00:00:04.150Z',
      completionInputMethod: 'keyboard',
      incorrectClicks: [],
    });

    expect(result).toEqual({
      variantId: 'B',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'completed',
      succeeded: true,
      elapsedMs: 3150,
      completionInputMethod: 'keyboard',
      incorrectClicks: [],
      incorrectClickCount: 0,
      startedAtIso: '2026-11-15T00:00:01.000Z',
      endedAtIso: '2026-11-15T00:00:04.150Z',
    });
  });

  it('records abandoned run telemetry with succeeded=false, null completionInputMethod, and clamped elapsedMs', () => {
    const clicks = [
      makeIncorrectClick({
        targetId: 'poetic-ritual-cta',
        label: 'Initiate Ritual',
        category: 'decoy',
        reason: 'Ambiguous CTA',
      }),
      makeIncorrectClick({
        targetId: 'roast-pill',
        label: 'Roast Level 02 badge',
        category: 'dead-surface',
        reason: 'False affordance',
      }),
    ];

    const result = createVariantRunResult({
      variantId: 'A',
      blindedLabel: 'Interface 02',
      testedFirst: false,
      status: 'abandoned',
      startedAtMs: 1000,
      endedAtMs: 19200,
      startedAtIso: '2026-11-15T00:00:01.000Z',
      endedAtIso: '2026-11-15T00:00:19.200Z',
      completionInputMethod: null,
      incorrectClicks: clicks,
    });

    expect(result.succeeded).toBe(false);
    expect(result.elapsedMs).toBe(18200);
    expect(result.incorrectClickCount).toBe(2);
    expect(result.completionInputMethod).toBeNull();
    expect(result.incorrectClicks).toHaveLength(2);
    expect(result.incorrectClicks).not.toBe(clicks);

    const clamped = createVariantRunResult({
      variantId: 'A',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'abandoned',
      startedAtMs: 5000,
      endedAtMs: 4900,
      startedAtIso: '2026-11-15T00:00:05.000Z',
      endedAtIso: '2026-11-15T00:00:04.900Z',
      completionInputMethod: 'pointer',
      incorrectClicks: [],
    });
    expect(clamped.elapsedMs).toBe(0);
    expect(clamped.completionInputMethod).toBeNull();
  });
});

describe('computeComparisonReport', () => {
  it('declares B_PERFORMED_BETTER with accurate deltas and grouped diagnostics (Example 3B)', () => {
    const session = makeSession({
      sessionId: 'exp-001',
      order: 'AB',
      variantA: {
        status: 'completed',
        elapsedMs: 12400,
        incorrectClicks: [
          makeIncorrectClick({
            id: 'e1',
            targetId: 'poetic-ritual-cta',
            label: 'Initiate Ritual',
            category: 'decoy',
            reason: 'Ambiguous Copy',
          }),
          makeIncorrectClick({
            id: 'e2',
            targetId: 'subscribe-toggle',
            label: 'Subscribe & Save 15%',
            category: 'decoy',
            reason: 'Subscription Default Trap',
          }),
          makeIncorrectClick({
            id: 'e3',
            targetId: 'roast-pill',
            label: 'Roast Level 02 badge',
            category: 'dead-surface',
            reason: 'False Affordance',
          }),
          makeIncorrectClick({
            id: 'e4',
            targetId: 'roast-pill',
            label: 'Roast Level 02 badge',
            category: 'dead-surface',
            reason: 'False Affordance',
          }),
        ],
      },
      variantB: {
        status: 'completed',
        elapsedMs: 3150,
        incorrectClicks: [],
      },
    });

    const report = computeComparisonReport(session);

    expect(report.sessionId).toBe('exp-001');
    expect(report.outcome).toBe('B_PERFORMED_BETTER');
    expect(report.outcomeSummary).toContain('Version B performed better');
    expect(report.testedFirstVariant).toBe('A');
    expect(report.methodologicalCaveat).toBe(VESPERA_STUDY.methodologicalCaveat);
    expect(report.timeDeltaMs).toBe(9250);
    expect(report.timeDeltaLabel).toContain('9.25s');
    expect(report.timeDeltaLabel).toContain('Version B');
    expect(report.errorDeltaCount).toBe(4);
    expect(report.diagnosticsB).toEqual([]);
    expect(report.diagnosticsA).toEqual([
      {
        targetId: 'roast-pill',
        label: 'Roast Level 02 badge',
        category: 'dead-surface',
        reason: 'False Affordance',
        count: 2,
      },
      {
        targetId: 'poetic-ritual-cta',
        label: 'Initiate Ritual',
        category: 'decoy',
        reason: 'Ambiguous Copy',
        count: 1,
      },
      {
        targetId: 'subscribe-toggle',
        label: 'Subscribe & Save 15%',
        category: 'decoy',
        reason: 'Subscription Default Trap',
        count: 1,
      },
    ]);
  });

  it('declares A_PERFORMED_BETTER when A has equal errors and >300ms faster OR within 300ms and strictly fewer errors', () => {
    const fasterOnly = makeSession({
      sessionId: 'exp-a-faster',
      order: 'BA',
      variantA: { status: 'completed', elapsedMs: 3000, incorrectClicks: [] },
      variantB: { status: 'completed', elapsedMs: 3301, incorrectClicks: [] },
    });
    expect(computeComparisonReport(fasterOnly).outcome).toBe('A_PERFORMED_BETTER');
    expect(computeComparisonReport(fasterOnly).testedFirstVariant).toBe('B');

    const fewerErrorsWithinNoise = makeSession({
      sessionId: 'exp-a-fewer-errors',
      order: 'AB',
      variantA: { status: 'completed', elapsedMs: 3250, incorrectClicks: [] },
      variantB: {
        status: 'completed',
        elapsedMs: 3000,
        incorrectClicks: [
          makeIncorrectClick({
            targetId: 'decoy-1',
            label: 'Club',
            category: 'decoy',
            reason: 'Distractor',
          }),
        ],
      },
    });
    expect(computeComparisonReport(fewerErrorsWithinNoise).outcome).toBe('A_PERFORMED_BETTER');

    const bFewerErrorsWithinNoise = makeSession({
      sessionId: 'exp-b-fewer-errors',
      order: 'BA',
      variantA: {
        status: 'completed',
        elapsedMs: 3000,
        incorrectClicks: [
          makeIncorrectClick({
            targetId: 'decoy-1',
            label: 'Club',
            category: 'decoy',
            reason: 'Distractor',
          }),
        ],
      },
      variantB: { status: 'completed', elapsedMs: 3250, incorrectClicks: [] },
    });
    expect(computeComparisonReport(bFewerErrorsWithinNoise).outcome).toBe('B_PERFORMED_BETTER');

    const bJustOutsideNoise = makeSession({
      sessionId: 'exp-b-outside-noise',
      order: 'AB',
      variantA: { status: 'completed', elapsedMs: 3301, incorrectClicks: [] },
      variantB: { status: 'completed', elapsedMs: 3000, incorrectClicks: [] },
    });
    expect(computeComparisonReport(bJustOutsideNoise).outcome).toBe('B_PERFORMED_BETTER');
  });

  it('refuses to fabricate speed delta when one variant is abandoned (Example 3C)', () => {
    const bCompletedAAbandoned = makeSession({
      sessionId: 'exp-002',
      order: 'BA',
      variantB: { status: 'completed', elapsedMs: 3800, incorrectClicks: [] },
      variantA: {
        status: 'abandoned',
        elapsedMs: 18200,
        incorrectClicks: [
          makeIncorrectClick({
            targetId: 'd1',
            label: 'Initiate Ritual',
            category: 'decoy',
            reason: 'Ambiguous CTA',
          }),
          makeIncorrectClick({
            targetId: 'd2',
            label: 'Unlock Reserve Club',
            category: 'decoy',
            reason: 'Subscription trap',
          }),
          makeIncorrectClick({
            targetId: 's1',
            label: 'Roast Level 02',
            category: 'dead-surface',
            reason: 'False affordance',
          }),
          makeIncorrectClick({
            targetId: 's2',
            label: 'Direct Trade',
            category: 'dead-surface',
            reason: 'False affordance',
          }),
        ],
      },
    });

    const report = computeComparisonReport(bCompletedAAbandoned);
    expect(report.outcome).toBe('B_PERFORMED_BETTER');
    expect(report.testedFirstVariant).toBe('B');
    expect(report.timeDeltaMs).toBeNull();
    expect(report.timeDeltaLabel).toBe('N/A (Version A incomplete — speed cannot be compared)');

    const aCompletedBAbandoned = makeSession({
      sessionId: 'exp-002b',
      order: 'AB',
      variantA: { status: 'completed', elapsedMs: 5000, incorrectClicks: [] },
      variantB: { status: 'abandoned', elapsedMs: 12000, incorrectClicks: [] },
    });
    const reverseReport = computeComparisonReport(aCompletedBAbandoned);
    expect(reverseReport.outcome).toBe('A_PERFORMED_BETTER');
    expect(reverseReport.timeDeltaMs).toBeNull();
    expect(reverseReport.timeDeltaLabel).toBe(
      'N/A (Version B incomplete — speed cannot be compared)',
    );
  });

  it('produces INCOMPLETE_COMPARISON when both variants are abandoned (Example 3D)', () => {
    const session = makeSession({
      sessionId: 'exp-003',
      order: 'AB',
      variantA: { status: 'abandoned', elapsedMs: 14000, incorrectClickCount: 3 },
      variantB: { status: 'abandoned', elapsedMs: 9500, incorrectClickCount: 1 },
    });

    const report = computeComparisonReport(session);
    expect(report.outcome).toBe('INCOMPLETE_COMPARISON');
    expect(report.outcomeSummary).toBe(
      'Incomplete comparison — neither interface achieved task completion',
    );
    expect(report.timeDeltaMs).toBeNull();
    expect(report.timeDeltaLabel).toBe('N/A — no completed tasks to compare');
    expect(report.evidenceNote.length).toBeGreaterThan(0);
  });

  it('produces INCONCLUSIVE_EVIDENCE on speed-vs-accuracy trade-off and <=300ms noise floor (Example 3E)', () => {
    const tradeOff = makeSession({
      sessionId: 'exp-004',
      order: 'AB',
      variantA: {
        status: 'completed',
        elapsedMs: 4100,
        incorrectClicks: [
          makeIncorrectClick({
            targetId: 'poetic-ritual-cta',
            label: 'Initiate Ritual',
            category: 'decoy',
            reason: 'Ambiguous CTA',
          }),
        ],
      },
      variantB: {
        status: 'completed',
        elapsedMs: 6400,
        incorrectClicks: [],
      },
    });

    const tradeOffReport = computeComparisonReport(tradeOff);
    expect(tradeOffReport.outcome).toBe('INCONCLUSIVE_EVIDENCE');
    expect(tradeOffReport.outcomeSummary).toBe(
      'Inconclusive evidence — trade-off between speed and click accuracy',
    );
    expect(tradeOffReport.timeDeltaMs).toBe(2300);
    expect(tradeOffReport.methodologicalCaveat).toBe(VESPERA_STUDY.methodologicalCaveat);

    const reverseTradeOff = makeSession({
      sessionId: 'exp-004b',
      order: 'BA',
      variantA: { status: 'completed', elapsedMs: 6400, incorrectClicks: [] },
      variantB: {
        status: 'completed',
        elapsedMs: 4100,
        incorrectClicks: [
          makeIncorrectClick({
            targetId: 'decoy',
            label: 'Wrong CTA',
            category: 'decoy',
            reason: 'Distractor',
          }),
        ],
      },
    });
    expect(computeComparisonReport(reverseTradeOff).outcome).toBe('INCONCLUSIVE_EVIDENCE');

    const noiseFloor = makeSession({
      sessionId: 'exp-005',
      order: 'AB',
      variantA: { status: 'completed', elapsedMs: 4000, incorrectClicks: [] },
      variantB: { status: 'completed', elapsedMs: 4300, incorrectClicks: [] },
    });
    const noiseReport = computeComparisonReport(noiseFloor);
    expect(noiseReport.outcome).toBe('INCONCLUSIVE_EVIDENCE');
    expect(noiseReport.outcomeSummary).toBe(
      'Inconclusive evidence — completion times differ within 300 ms measurement noise',
    );
    expect(noiseReport.timeDeltaMs).toBe(300);
  });

  it('produces TIE when elapsedMs and incorrectClickCount are identical', () => {
    const tie = makeSession({
      sessionId: 'exp-tie',
      order: 'AB',
      variantA: { status: 'completed', elapsedMs: 4200, incorrectClicks: [] },
      variantB: { status: 'completed', elapsedMs: 4200, incorrectClicks: [] },
    });

    const report = computeComparisonReport(tie);
    expect(report.outcome).toBe('TIE');
    expect(report.timeDeltaMs).toBe(0);
    expect(report.errorDeltaCount).toBe(0);
  });
});

describe('computeCohortSummary', () => {
  it('returns null rates and means when zero sessions exist (Example 3A)', () => {
    expect(computeCohortSummary([])).toEqual({
      totalSessions: 0,
      variantACompletedCount: 0,
      variantBCompletedCount: 0,
      variantACompletionRate: null,
      variantBCompletionRate: null,
      variantAMeanCompletedMs: null,
      variantBMeanCompletedMs: null,
      variantATotalIncorrectClicks: 0,
      variantBTotalIncorrectClicks: 0,
      variantATestedFirstCount: 0,
      variantBTestedFirstCount: 0,
    });
  });

  it('aggregates cohort rates, totals, counterbalancing counts, and excludes abandoned times from mean completion time (Example 3F)', () => {
    const sessions: ExperimentSession[] = [
      makeSession({
        sessionId: 'exp-001',
        order: 'AB',
        variantA: { status: 'completed', elapsedMs: 12400, incorrectClickCount: 3 },
        variantB: { status: 'completed', elapsedMs: 3150, incorrectClickCount: 0 },
      }),
      makeSession({
        sessionId: 'exp-002',
        order: 'BA',
        variantA: { status: 'abandoned', elapsedMs: 18200, incorrectClickCount: 4 },
        variantB: { status: 'completed', elapsedMs: 3800, incorrectClickCount: 0 },
      }),
      makeSession({
        sessionId: 'exp-003',
        order: 'AB',
        variantA: { status: 'completed', elapsedMs: 9600, incorrectClickCount: 2 },
        variantB: { status: 'completed', elapsedMs: 2950, incorrectClickCount: 1 },
      }),
    ];

    const summary = computeCohortSummary(sessions);
    expect(summary.totalSessions).toBe(3);
    expect(summary.variantACompletedCount).toBe(2);
    expect(summary.variantBCompletedCount).toBe(3);
    expect(summary.variantACompletionRate).toBeCloseTo(2 / 3, 6);
    expect(summary.variantBCompletionRate).toBe(1);
    expect(summary.variantAMeanCompletedMs).toBe(11000);
    expect(summary.variantBMeanCompletedMs).toBe(3300);
    expect(summary.variantATotalIncorrectClicks).toBe(9);
    expect(summary.variantBTotalIncorrectClicks).toBe(1);
    expect(summary.variantATestedFirstCount).toBe(2);
    expect(summary.variantBTestedFirstCount).toBe(1);
  });

  it('returns null mean completion time when all runs for a variant were abandoned', () => {
    const sessions: ExperimentSession[] = [
      makeSession({
        sessionId: 'exp-all-abandoned-a',
        order: 'AB',
        variantA: { status: 'abandoned', elapsedMs: 15000, incorrectClickCount: 2 },
        variantB: { status: 'completed', elapsedMs: 3500, incorrectClickCount: 0 },
      }),
    ];

    const summary = computeCohortSummary(sessions);
    expect(summary.variantACompletedCount).toBe(0);
    expect(summary.variantACompletionRate).toBe(0);
    expect(summary.variantAMeanCompletedMs).toBeNull();
    expect(summary.variantBCompletedCount).toBe(1);
    expect(summary.variantBCompletionRate).toBe(1);
    expect(summary.variantBMeanCompletedMs).toBe(3500);
  });
});
