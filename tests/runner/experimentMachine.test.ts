import { describe, expect, it } from 'vitest';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import {
  createInitialExperimentState,
  experimentReducer,
  type ExperimentState,
} from '../../src/runner/experimentMachine';

function startAndAcceptBriefing(
  priorSessionCount: number,
  queryOrder?: string | null,
  sessionId = 'sess-1',
): ExperimentState {
  const initial = createInitialExperimentState();
  const briefing = experimentReducer(initial, { type: 'START_STUDY' });
  return experimentReducer(briefing, {
    type: 'ACCEPT_BRIEFING',
    priorSessionCount,
    queryOrder,
    sessionId,
  });
}

describe('experimentMachine', () => {
  it('creates expected initial idle state', () => {
    const state = createInitialExperimentState();
    expect(state).toEqual({
      phase: 'idle',
      activeSessionId: null,
      presentationOrder: null,
      activeStageIndex: 0,
      stageDraft: null,
      stage1Result: null,
      completedSession: null,
      isSubmitting: false,
      abandonDialogOpen: false,
    });
  });

  it('transitions from idle to briefing on START_STUDY', () => {
    const initial = createInitialExperimentState();
    const next = experimentReducer(initial, { type: 'START_STUDY' });
    expect(next.phase).toBe('briefing');
    expect(next.activeSessionId).toBeNull();
    expect(next.stageDraft).toBeNull();
  });

  it.each([
    { priorSessions: 0, expectedOrder: 'AB', firstVariant: 'A' },
    { priorSessions: 1, expectedOrder: 'BA', firstVariant: 'B' },
    { priorSessions: 2, expectedOrder: 'AB', firstVariant: 'A' },
    { priorSessions: 3, expectedOrder: 'BA', firstVariant: 'B' },
  ] as const)(
    'assigns counterbalanced order $expectedOrder for $priorSessions prior sessions',
    ({ priorSessions, expectedOrder, firstVariant }) => {
      const state = startAndAcceptBriefing(priorSessions);
      expect(state.phase).toBe('stage_1_ready');
      expect(state.presentationOrder).toBe(expectedOrder);
      expect(state.activeStageIndex).toBe(0);
      expect(state.activeSessionId).toBe('sess-1');
      expect(state.stageDraft).toEqual({
        variantId: firstVariant,
        blindedLabel: 'Interface 01',
        testedFirst: true,
        startedAtMs: null,
        startedAtIso: null,
        incorrectClicks: [],
        abandonPausedAtMs: null,
      });
    },
  );

  it('honors valid ?order override and falls back safely on invalid order override', () => {
    const forcedBa = startAndAcceptBriefing(0, 'ba');
    expect(forcedBa.presentationOrder).toBe('BA');
    expect(forcedBa.stageDraft?.variantId).toBe('B');

    const invalidFallback = startAndAcceptBriefing(1, 'INVALID');
    expect(invalidFallback.presentationOrder).toBe('BA');
    expect(invalidFallback.stageDraft?.variantId).toBe('B');
  });

  it('records incorrect clicks with offset without resetting timer or advancing stage', () => {
    let state = startAndAcceptBriefing(0);
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });

    expect(state.phase).toBe('stage_1_running');
    expect(state.stageDraft?.startedAtMs).toBe(1000);

    state = experimentReducer(state, {
      type: 'RECORD_INCORRECT_CLICK',
      id: 'err-1',
      nowMs: 2250,
      category: 'decoy',
      targetId: 'initiate-ritual',
      label: 'Initiate Ritual',
      reason: 'Activated competing CTA',
      inputMethod: 'pointer',
    });

    state = experimentReducer(state, {
      type: 'RECORD_INCORRECT_CLICK',
      id: 'err-2',
      nowMs: 3100,
      category: 'dead-surface',
      targetId: 'roast-level',
      label: 'Roast Level 02',
      reason: 'Clicked decorative badge',
      inputMethod: 'pointer',
    });

    expect(state.phase).toBe('stage_1_running');
    expect(state.stageDraft?.startedAtMs).toBe(1000);
    expect(state.stageDraft?.incorrectClicks).toEqual([
      {
        id: 'err-1',
        timestampOffsetMs: 1250,
        category: 'decoy',
        targetId: 'initiate-ritual',
        label: 'Initiate Ritual',
        reason: 'Activated competing CTA',
        inputMethod: 'pointer',
      },
      {
        id: 'err-2',
        timestampOffsetMs: 2100,
        category: 'dead-surface',
        targetId: 'roast-level',
        label: 'Roast Level 02',
        reason: 'Clicked decorative badge',
        inputMethod: 'pointer',
      },
    ]);
  });

  it('excludes intermission pause time from both Stage 1 and Stage 2 elapsedMs', () => {
    let state = startAndAcceptBriefing(0, null, 'sess-intermission');
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });

    state = experimentReducer(state, {
      type: 'COMPLETE_STAGE',
      nowMs: 5200,
      nowIso: '2026-11-15T00:00:05.200Z',
      inputMethod: 'pointer',
    });

    expect(state.phase).toBe('intermission');
    expect(state.stage1Result?.elapsedMs).toBe(4200);
    expect(state.stageDraft).toBeNull();

    // Wait 45,000 ms on intermission before proceeding
    state = experimentReducer(state, { type: 'PROCEED_TO_STAGE_2' });
    expect(state.phase).toBe('stage_2_ready');
    expect(state.activeStageIndex).toBe(1);
    expect(state.stageDraft?.startedAtMs).toBeNull();
    expect(state.stageDraft?.variantId).toBe('B');
    expect(state.stageDraft?.blindedLabel).toBe('Interface 02');
    expect(state.stageDraft?.testedFirst).toBe(false);

    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 50200,
      nowIso: '2026-11-15T00:00:50.200Z',
    });

    state = experimentReducer(state, {
      type: 'COMPLETE_STAGE',
      nowMs: 53300,
      nowIso: '2026-11-15T00:00:53.300Z',
      inputMethod: 'keyboard',
    });

    expect(state.phase).toBe('completed_review');
    expect(state.completedSession).not.toBeNull();
    expect(state.completedSession?.schemaVersion).toBe(1);
    expect(state.completedSession?.studyId).toBe(VESPERA_STUDY.studyId);
    expect(state.completedSession?.variantA.elapsedMs).toBe(4200);
    expect(state.completedSession?.variantA.completionInputMethod).toBe('pointer');
    expect(state.completedSession?.variantB.elapsedMs).toBe(3100);
    expect(state.completedSession?.variantB.completionInputMethod).toBe('keyboard');
  });

  it('makes rapid duplicate COMPLETE_STAGE calls strictly idempotent in both stages', () => {
    let state = startAndAcceptBriefing(0, null, 'sess-dup');
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });

    const afterFirstComplete = experimentReducer(state, {
      type: 'COMPLETE_STAGE',
      nowMs: 3000,
      nowIso: '2026-11-15T00:00:03.000Z',
      inputMethod: 'pointer',
    });
    const afterDuplicateComplete = experimentReducer(afterFirstComplete, {
      type: 'COMPLETE_STAGE',
      nowMs: 3035,
      nowIso: '2026-11-15T00:00:03.035Z',
      inputMethod: 'pointer',
    });

    expect(afterDuplicateComplete).toBe(afterFirstComplete);
    expect(afterDuplicateComplete.phase).toBe('intermission');
    expect(afterDuplicateComplete.stage1Result?.elapsedMs).toBe(2000);

    let stage2 = experimentReducer(afterDuplicateComplete, {
      type: 'PROCEED_TO_STAGE_2',
    });
    stage2 = experimentReducer(stage2, {
      type: 'BEGIN_STAGE',
      nowMs: 4000,
      nowIso: '2026-11-15T00:00:04.000Z',
    });

    const afterStage2First = experimentReducer(stage2, {
      type: 'COMPLETE_STAGE',
      nowMs: 5500,
      nowIso: '2026-11-15T00:00:05.500Z',
      inputMethod: 'pointer',
    });
    const afterStage2Dup = experimentReducer(afterStage2First, {
      type: 'COMPLETE_STAGE',
      nowMs: 5535,
      nowIso: '2026-11-15T00:00:05.535Z',
      inputMethod: 'pointer',
    });

    expect(afterStage2Dup).toBe(afterStage2First);
    expect(afterStage2Dup.phase).toBe('completed_review');
    expect(afterStage2Dup.completedSession?.variantB.elapsedMs).toBe(1500);
  });

  it('snapshots abandonPausedAtMs on OPEN_ABANDON_DIALOG, clears on cancel, and preserves incorrectClicks on confirm', () => {
    let state = startAndAcceptBriefing(0, null, 'sess-abandon');
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });

    state = experimentReducer(state, {
      type: 'RECORD_INCORRECT_CLICK',
      id: 'err-a1',
      nowMs: 1500,
      category: 'decoy',
      targetId: 'subscribe-save',
      label: 'Subscribe & Save',
      reason: 'Clicked subscription toggle',
      inputMethod: 'pointer',
    });
    state = experimentReducer(state, {
      type: 'RECORD_INCORRECT_CLICK',
      id: 'err-a2',
      nowMs: 2200,
      category: 'dead-surface',
      targetId: 'direct-trade',
      label: 'Direct Trade',
      reason: 'Clicked badge',
      inputMethod: 'pointer',
    });

    // Open dialog, then cancel — paused timestamp should clear
    state = experimentReducer(state, {
      type: 'OPEN_ABANDON_DIALOG',
      nowMs: 3000,
    });
    expect(state.abandonDialogOpen).toBe(true);
    expect(state.stageDraft?.abandonPausedAtMs).toBe(3000);

    // Incorrect clicks should not be recorded while abandon modal is open
    const blockedClickState = experimentReducer(state, {
      type: 'RECORD_INCORRECT_CLICK',
      id: 'err-blocked',
      nowMs: 3200,
      category: 'decoy',
      targetId: 'ignored',
      label: 'Ignored',
      reason: 'Blocked',
      inputMethod: 'pointer',
    });
    expect(blockedClickState.stageDraft?.incorrectClicks).toHaveLength(2);

    state = experimentReducer(state, { type: 'CANCEL_ABANDON_DIALOG' });
    expect(state.abandonDialogOpen).toBe(false);
    expect(state.stageDraft?.abandonPausedAtMs).toBeNull();
    expect(state.phase).toBe('stage_1_running');

    // Open dialog again at 4500 ms, then confirm at 7000 ms — elapsedMs should freeze at 4500 - 1000 = 3500 ms
    state = experimentReducer(state, {
      type: 'OPEN_ABANDON_DIALOG',
      nowMs: 4500,
    });
    const abandoned = experimentReducer(state, {
      type: 'CONFIRM_ABANDON',
      nowMs: 7000,
      nowIso: '2026-11-15T00:00:07.000Z',
    });

    expect(abandoned.phase).toBe('intermission');
    expect(abandoned.abandonDialogOpen).toBe(false);
    expect(abandoned.stage1Result).toMatchObject({
      variantId: 'A',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'abandoned',
      succeeded: false,
      elapsedMs: 3500,
      completionInputMethod: null,
      incorrectClickCount: 2,
    });
    expect(abandoned.stage1Result?.incorrectClicks).toHaveLength(2);

    // Rapid duplicate CONFIRM_ABANDON is idempotent
    const duplicateAbandon = experimentReducer(abandoned, {
      type: 'CONFIRM_ABANDON',
      nowMs: 7020,
      nowIso: '2026-11-15T00:00:07.020Z',
    });
    expect(duplicateAbandon).toBe(abandoned);
  });

  it('properly maps variantA and variantB in BA presentation order', () => {
    let state = startAndAcceptBriefing(1, null, 'sess-ba');
    expect(state.presentationOrder).toBe('BA');

    // Stage 1 is Variant B
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });
    state = experimentReducer(state, {
      type: 'COMPLETE_STAGE',
      nowMs: 2500,
      nowIso: '2026-11-15T00:00:02.500Z',
      inputMethod: 'pointer',
    });

    // Stage 2 is Variant A (abandoned without opening dialog first -> uses nowMs)
    state = experimentReducer(state, { type: 'PROCEED_TO_STAGE_2' });
    state = experimentReducer(state, {
      type: 'BEGIN_STAGE',
      nowMs: 10000,
      nowIso: '2026-11-15T00:00:10.000Z',
    });
    state = experimentReducer(state, {
      type: 'CONFIRM_ABANDON',
      nowMs: 16000,
      nowIso: '2026-11-15T00:00:16.000Z',
    });

    expect(state.phase).toBe('completed_review');
    expect(state.completedSession).not.toBeNull();
    expect(state.completedSession?.presentationOrder).toBe('BA');
    expect(state.completedSession?.variantB).toMatchObject({
      variantId: 'B',
      blindedLabel: 'Interface 01',
      testedFirst: true,
      status: 'completed',
      succeeded: true,
      elapsedMs: 1500,
      completionInputMethod: 'pointer',
    });
    expect(state.completedSession?.variantA).toMatchObject({
      variantId: 'A',
      blindedLabel: 'Interface 02',
      testedFirst: false,
      status: 'abandoned',
      succeeded: false,
      elapsedMs: 6000,
      completionInputMethod: null,
    });
  });

  it('guards VIEW_RESULTS and RETURN_OVERVIEW during active running stages and allows them otherwise', () => {
    const initial = createInitialExperimentState();
    const viewedFromIdle = experimentReducer(initial, { type: 'VIEW_RESULTS' });
    expect(viewedFromIdle.phase).toBe('completed_review');

    const backHome = experimentReducer(viewedFromIdle, {
      type: 'RETURN_OVERVIEW',
    });
    expect(backHome).toEqual(initial);

    let running = startAndAcceptBriefing(0);
    running = experimentReducer(running, {
      type: 'BEGIN_STAGE',
      nowMs: 1000,
      nowIso: '2026-11-15T00:00:01.000Z',
    });

    expect(experimentReducer(running, { type: 'VIEW_RESULTS' })).toBe(running);
    expect(experimentReducer(running, { type: 'RETURN_OVERVIEW' })).toBe(
      running,
    );
  });
});
