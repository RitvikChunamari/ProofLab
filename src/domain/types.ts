export type VariantId = 'A' | 'B';

export type PresentationOrder = 'AB' | 'BA';

export type TaskStatus = 'completed' | 'abandoned';

export type InputMethod = 'pointer' | 'keyboard';

export type IncorrectClickCategory = 'decoy' | 'dead-surface';

export interface IncorrectClickEvent {
  id: string;
  timestampOffsetMs: number;
  category: IncorrectClickCategory;
  targetId: string;
  label: string;
  reason: string;
  inputMethod: InputMethod;
}

export interface VariantRunResult {
  variantId: VariantId;
  blindedLabel: 'Interface 01' | 'Interface 02';
  testedFirst: boolean;
  status: TaskStatus;
  succeeded: boolean;
  elapsedMs: number;
  completionInputMethod: InputMethod | null;
  incorrectClicks: IncorrectClickEvent[];
  incorrectClickCount: number;
  startedAtIso: string;
  endedAtIso: string;
}

export type PreferredInterfaceChoice =
  | 'Interface 01'
  | 'Interface 02'
  | 'no_preference';

export interface ParticipantOpinion {
  preferredInterface: PreferredInterfaceChoice;
  comment: string;
  recordedAtIso: string;
}

export interface ExperimentSession {
  schemaVersion: 1;
  sessionId: string;
  studyId: string;
  presentationOrder: PresentationOrder;
  createdAtIso: string;
  variantA: VariantRunResult;
  variantB: VariantRunResult;
  participantOpinion?: ParticipantOpinion;
}

export type ComparisonOutcome =
  | 'A_PERFORMED_BETTER'
  | 'B_PERFORMED_BETTER'
  | 'INCONCLUSIVE_EVIDENCE'
  | 'TIE'
  | 'INCOMPLETE_COMPARISON';

export type EvidenceLevel =
  | 'insufficient'
  | 'directional_single_session'
  | 'multi_session_directional';

export interface DiagnosticFinding {
  targetId: string;
  label: string;
  category: IncorrectClickCategory;
  reason: string;
  count: number;
}

export interface ComparisonReport {
  sessionId: string;
  outcome: ComparisonOutcome;
  outcomeSummary: string;
  evidenceNote: string;
  testedFirstVariant: VariantId;
  methodologicalCaveat: string;
  timeDeltaMs: number | null;
  timeDeltaLabel: string;
  errorDeltaCount: number;
  diagnosticsA: DiagnosticFinding[];
  diagnosticsB: DiagnosticFinding[];
}

export interface CohortSummary {
  totalSessions: number;
  variantACompletedCount: number;
  variantBCompletedCount: number;
  variantACompletionRate: number | null;
  variantBCompletionRate: number | null;
  variantAMeanCompletedMs: number | null;
  variantBMeanCompletedMs: number | null;
  variantATotalIncorrectClicks: number;
  variantBTotalIncorrectClicks: number;
  variantATestedFirstCount: number;
  variantBTestedFirstCount: number;
}

export type StorageHealthStatus =
  | 'persistent_ok'
  | 'corrupted_recovered'
  | 'memory_fallback';

export type TelemetryClassification =
  | { kind: 'primary-goal'; inputMethod: InputMethod }
  | {
      kind: 'incorrect';
      category: IncorrectClickCategory;
      targetId: string;
      label: string;
      reason: string;
      inputMethod: InputMethod;
    }
  | { kind: 'ignore' };
