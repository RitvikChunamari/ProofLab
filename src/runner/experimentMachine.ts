import {
  assignPresentationOrder,
  createVariantRunResult,
  getVariantForStage,
} from '../domain/experimentEngine';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import type {
  ExperimentSession,
  IncorrectClickCategory,
  IncorrectClickEvent,
  InputMethod,
  PresentationOrder,
  TaskStatus,
  VariantId,
  VariantRunResult,
} from '../domain/types';

export type ExperimentPhase =
  | 'idle'
  | 'briefing'
  | 'stage_1_ready'
  | 'stage_1_running'
  | 'intermission'
  | 'stage_2_ready'
  | 'stage_2_running'
  | 'completed_review';

export interface StageDraft {
  variantId: VariantId;
  blindedLabel: 'Interface 01' | 'Interface 02';
  testedFirst: boolean;
  startedAtMs: number | null;
  startedAtIso: string | null;
  incorrectClicks: IncorrectClickEvent[];
  abandonPausedAtMs: number | null;
}

export interface ExperimentState {
  phase: ExperimentPhase;
  activeSessionId: string | null;
  presentationOrder: PresentationOrder | null;
  activeStageIndex: 0 | 1;
  stageDraft: StageDraft | null;
  stage1Result: VariantRunResult | null;
  completedSession: ExperimentSession | null;
  isSubmitting: boolean;
  abandonDialogOpen: boolean;
}

export type ExperimentAction =
  | { type: 'START_STUDY' }
  | {
      type: 'ACCEPT_BRIEFING';
      priorSessionCount: number;
      queryOrder?: string | null;
      sessionId: string;
    }
  | { type: 'BEGIN_STAGE'; nowMs: number; nowIso: string }
  | {
      type: 'RECORD_INCORRECT_CLICK';
      id: string;
      nowMs: number;
      category: IncorrectClickCategory;
      targetId: string;
      label: string;
      reason: string;
      inputMethod: InputMethod;
    }
  | {
      type: 'COMPLETE_STAGE';
      nowMs: number;
      nowIso: string;
      inputMethod: InputMethod;
    }
  | { type: 'OPEN_ABANDON_DIALOG'; nowMs: number }
  | { type: 'CANCEL_ABANDON_DIALOG' }
  | { type: 'CONFIRM_ABANDON'; nowMs: number; nowIso: string }
  | { type: 'PROCEED_TO_STAGE_2' }
  | { type: 'VIEW_RESULTS' }
  | { type: 'RETURN_OVERVIEW' };

export function createInitialExperimentState(): ExperimentState {
  return {
    phase: 'idle',
    activeSessionId: null,
    presentationOrder: null,
    activeStageIndex: 0,
    stageDraft: null,
    stage1Result: null,
    completedSession: null,
    isSubmitting: false,
    abandonDialogOpen: false,
  };
}

function isRunningPhase(phase: ExperimentPhase): boolean {
  return phase === 'stage_1_running' || phase === 'stage_2_running';
}

function finalizeStage(
  state: ExperimentState,
  params: {
    status: TaskStatus;
    nowMs: number;
    nowIso: string;
    inputMethod: InputMethod | null;
  },
): ExperimentState {
  if (
    !isRunningPhase(state.phase) ||
    !state.stageDraft ||
    !state.presentationOrder ||
    !state.activeSessionId ||
    state.isSubmitting
  ) {
    return state;
  }

  const startedAtMs = state.stageDraft.startedAtMs ?? params.nowMs;
  const startedAtIso = state.stageDraft.startedAtIso ?? params.nowIso;
  const endedAtMs =
    params.status === 'abandoned'
      ? (state.stageDraft.abandonPausedAtMs ?? params.nowMs)
      : params.nowMs;

  const result = createVariantRunResult({
    variantId: state.stageDraft.variantId,
    blindedLabel: state.stageDraft.blindedLabel,
    testedFirst: state.stageDraft.testedFirst,
    status: params.status,
    startedAtMs,
    endedAtMs,
    startedAtIso,
    endedAtIso: params.nowIso,
    completionInputMethod:
      params.status === 'completed' ? params.inputMethod : null,
    incorrectClicks: state.stageDraft.incorrectClicks,
  });

  if (state.phase === 'stage_1_running') {
    return {
      ...state,
      phase: 'intermission',
      stageDraft: null,
      stage1Result: result,
      abandonDialogOpen: false,
      isSubmitting: false,
    };
  }

  if (!state.stage1Result) {
    return state;
  }

  const stage1 = state.stage1Result;
  const variantA = stage1.variantId === 'A' ? stage1 : result;
  const variantB = stage1.variantId === 'B' ? stage1 : result;

  const completedSession: ExperimentSession = {
    schemaVersion: 1,
    sessionId: state.activeSessionId,
    studyId: VESPERA_STUDY.studyId,
    presentationOrder: state.presentationOrder,
    createdAtIso: params.nowIso,
    variantA,
    variantB,
  };

  return {
    ...state,
    phase: 'completed_review',
    stageDraft: null,
    completedSession,
    abandonDialogOpen: false,
    isSubmitting: false,
  };
}

/**
 * Pure state machine governing ProofLab's two-stage blinded experiment lifecycle.
 */
export function experimentReducer(
  state: ExperimentState,
  action: ExperimentAction,
): ExperimentState {
  switch (action.type) {
    case 'START_STUDY': {
      if (state.phase !== 'idle' && state.phase !== 'completed_review') {
        return state;
      }
      return {
        ...createInitialExperimentState(),
        phase: 'briefing',
      };
    }

    case 'ACCEPT_BRIEFING': {
      if (state.phase !== 'briefing') {
        return state;
      }
      const presentationOrder = assignPresentationOrder(
        action.priorSessionCount,
        action.queryOrder,
      );
      return {
        ...state,
        phase: 'stage_1_ready',
        activeSessionId: action.sessionId,
        presentationOrder,
        activeStageIndex: 0,
        stageDraft: {
          variantId: getVariantForStage(presentationOrder, 0),
          blindedLabel: 'Interface 01',
          testedFirst: true,
          startedAtMs: null,
          startedAtIso: null,
          incorrectClicks: [],
          abandonPausedAtMs: null,
        },
        stage1Result: null,
        completedSession: null,
        isSubmitting: false,
        abandonDialogOpen: false,
      };
    }

    case 'BEGIN_STAGE': {
      if (
        (state.phase !== 'stage_1_ready' && state.phase !== 'stage_2_ready') ||
        !state.stageDraft
      ) {
        return state;
      }
      return {
        ...state,
        phase:
          state.phase === 'stage_1_ready'
            ? 'stage_1_running'
            : 'stage_2_running',
        stageDraft: {
          ...state.stageDraft,
          startedAtMs: action.nowMs,
          startedAtIso: action.nowIso,
          incorrectClicks: [],
          abandonPausedAtMs: null,
        },
        abandonDialogOpen: false,
        isSubmitting: false,
      };
    }

    case 'RECORD_INCORRECT_CLICK': {
      if (
        !isRunningPhase(state.phase) ||
        !state.stageDraft ||
        state.abandonDialogOpen ||
        state.isSubmitting
      ) {
        return state;
      }
      const startedAtMs = state.stageDraft.startedAtMs ?? action.nowMs;
      const timestampOffsetMs = Math.max(
        0,
        Math.round(action.nowMs - startedAtMs),
      );
      const nextEvent: IncorrectClickEvent = {
        id: action.id,
        timestampOffsetMs,
        category: action.category,
        targetId: action.targetId,
        label: action.label,
        reason: action.reason,
        inputMethod: action.inputMethod,
      };

      return {
        ...state,
        stageDraft: {
          ...state.stageDraft,
          incorrectClicks: [...state.stageDraft.incorrectClicks, nextEvent],
        },
      };
    }

    case 'COMPLETE_STAGE': {
      if (state.abandonDialogOpen) {
        return state;
      }
      return finalizeStage(state, {
        status: 'completed',
        nowMs: action.nowMs,
        nowIso: action.nowIso,
        inputMethod: action.inputMethod,
      });
    }

    case 'OPEN_ABANDON_DIALOG': {
      if (
        !isRunningPhase(state.phase) ||
        !state.stageDraft ||
        state.isSubmitting
      ) {
        return state;
      }
      return {
        ...state,
        abandonDialogOpen: true,
        stageDraft: {
          ...state.stageDraft,
          abandonPausedAtMs:
            state.abandonDialogOpen && state.stageDraft.abandonPausedAtMs !== null
              ? state.stageDraft.abandonPausedAtMs
              : action.nowMs,
        },
      };
    }

    case 'CANCEL_ABANDON_DIALOG': {
      if (!state.abandonDialogOpen) {
        return state;
      }
      return {
        ...state,
        abandonDialogOpen: false,
        stageDraft: state.stageDraft
          ? { ...state.stageDraft, abandonPausedAtMs: null }
          : null,
      };
    }

    case 'CONFIRM_ABANDON': {
      return finalizeStage(state, {
        status: 'abandoned',
        nowMs: action.nowMs,
        nowIso: action.nowIso,
        inputMethod: null,
      });
    }

    case 'PROCEED_TO_STAGE_2': {
      if (state.phase !== 'intermission' || !state.presentationOrder) {
        return state;
      }
      return {
        ...state,
        phase: 'stage_2_ready',
        activeStageIndex: 1,
        stageDraft: {
          variantId: getVariantForStage(state.presentationOrder, 1),
          blindedLabel: 'Interface 02',
          testedFirst: false,
          startedAtMs: null,
          startedAtIso: null,
          incorrectClicks: [],
          abandonPausedAtMs: null,
        },
        abandonDialogOpen: false,
        isSubmitting: false,
      };
    }

    case 'VIEW_RESULTS': {
      if (isRunningPhase(state.phase)) {
        return state;
      }
      return {
        ...state,
        phase: 'completed_review',
        stageDraft: null,
        abandonDialogOpen: false,
      };
    }

    case 'RETURN_OVERVIEW': {
      if (isRunningPhase(state.phase)) {
        return state;
      }
      return createInitialExperimentState();
    }
  }
}
