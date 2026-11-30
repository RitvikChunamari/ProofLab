import { VESPERA_STUDY } from './studyDefinition';
import type {
  CohortSummary,
  ComparisonOutcome,
  ComparisonReport,
  DiagnosticFinding,
  ExperimentSession,
  IncorrectClickEvent,
  InputMethod,
  PresentationOrder,
  TaskStatus,
  TelemetryClassification,
  VariantId,
  VariantRunResult,
} from './types';

const NOISE_FLOOR_MS = 300;
const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"]';

export interface CreateVariantRunResultParams {
  variantId: VariantId;
  blindedLabel: 'Interface 01' | 'Interface 02';
  testedFirst: boolean;
  status: TaskStatus;
  startedAtMs: number;
  endedAtMs: number;
  startedAtIso: string;
  endedAtIso: string;
  completionInputMethod: InputMethod | null;
  incorrectClicks: IncorrectClickEvent[];
}

function normalizeText(value: string | null | undefined): string {
  return value ? value.replace(/\s+/g, ' ').trim() : '';
}

function findWithinRoot(
  target: Element,
  selector: string,
  specimenRoot: HTMLElement,
): Element | null {
  const match = target.closest(selector);
  if (!match || match === specimenRoot || !specimenRoot.contains(match)) {
    return null;
  }
  return match;
}

/**
 * Assigns counterbalanced presentation order ('AB' or 'BA') using optional query override
 * or parity over prior completed session count.
 */
export function assignPresentationOrder(
  priorSessionCount: number,
  queryOrder?: string | null,
): PresentationOrder {
  const normalizedQuery = queryOrder?.trim().toUpperCase();
  if (normalizedQuery === 'AB' || normalizedQuery === 'BA') {
    return normalizedQuery;
  }
  const safeCount = Number.isFinite(priorSessionCount)
    ? Math.trunc(Math.abs(priorSessionCount))
    : 0;
  return safeCount % 2 === 0 ? 'AB' : 'BA';
}

/**
 * Maps a presentation order and zero-based stage index (0 or 1) to Variant 'A' or 'B'.
 */
export function getVariantForStage(
  order: PresentationOrder,
  stageIndex: 0 | 1,
): VariantId {
  if (order === 'AB') {
    return stageIndex === 0 ? 'A' : 'B';
  }
  return stageIndex === 0 ? 'B' : 'A';
}

/**
 * Classifies a DOM interaction inside an isolated specimen root using declarative
 * `data-prooflab-*` telemetry attributes with safe fallbacks for untagged controls/surfaces.
 */
export function classifySpecimenInteraction(
  target: EventTarget | null,
  specimenRoot: HTMLElement,
  eventDetail?: number,
): TelemetryClassification {
  // Native keyboard activation (Enter/Space) of buttons dispatches MouseEvent with detail === 0.
  const inputMethod: InputMethod = eventDetail === 0 ? 'keyboard' : 'pointer';

  if (!(target instanceof Element)) {
    return { kind: 'ignore' };
  }
  if (target === specimenRoot || !specimenRoot.contains(target)) {
    return { kind: 'ignore' };
  }

  if (findWithinRoot(target, '[data-prooflab-ignore="true"]', specimenRoot)) {
    return { kind: 'ignore' };
  }

  if (findWithinRoot(target, '[data-prooflab-target="primary-goal"]', specimenRoot)) {
    return { kind: 'primary-goal', inputMethod };
  }

  const distractorEl = findWithinRoot(
    target,
    '[data-prooflab-distractor]',
    specimenRoot,
  );
  if (distractorEl) {
    const targetId =
      distractorEl.getAttribute('data-prooflab-distractor')?.trim() ||
      'unnamed-distractor';
    const label =
      normalizeText(distractorEl.getAttribute('data-prooflab-label')) ||
      normalizeText(distractorEl.textContent) ||
      normalizeText(distractorEl.getAttribute('aria-label')) ||
      targetId;
    const reason =
      normalizeText(distractorEl.getAttribute('data-prooflab-reason')) ||
      'Activated competing interactive control instead of the primary order action';

    return {
      kind: 'incorrect',
      category: 'decoy',
      targetId,
      label,
      reason,
      inputMethod,
    };
  }

  const interactiveEl = findWithinRoot(target, INTERACTIVE_SELECTOR, specimenRoot);
  if (interactiveEl) {
    const label =
      normalizeText(interactiveEl.getAttribute('data-prooflab-label')) ||
      normalizeText(interactiveEl.getAttribute('aria-label')) ||
      normalizeText(interactiveEl.textContent) ||
      normalizeText(interactiveEl.getAttribute('value')) ||
      normalizeText(interactiveEl.getAttribute('placeholder')) ||
      interactiveEl.tagName.toLowerCase();
    const targetId =
      interactiveEl.getAttribute('id')?.trim() ||
      `interactive-${interactiveEl.tagName.toLowerCase()}`;
    const reason =
      normalizeText(interactiveEl.getAttribute('data-prooflab-reason')) ||
      'Activated competing interactive control instead of the primary order action';

    return {
      kind: 'incorrect',
      category: 'decoy',
      targetId,
      label,
      reason,
      inputMethod,
    };
  }

  const surfaceEl = findWithinRoot(
    target,
    '[data-prooflab-surface]',
    specimenRoot,
  );
  if (surfaceEl) {
    const targetId =
      surfaceEl.getAttribute('data-prooflab-surface')?.trim() ||
      'decorative-surface';
    const label =
      normalizeText(surfaceEl.getAttribute('data-prooflab-label')) ||
      normalizeText(surfaceEl.textContent) ||
      normalizeText(surfaceEl.getAttribute('aria-label')) ||
      targetId;
    const reason =
      normalizeText(surfaceEl.getAttribute('data-prooflab-reason')) ||
      'Clicked decorative non-interactive surface while looking for the order control';

    return {
      kind: 'incorrect',
      category: 'dead-surface',
      targetId,
      label,
      reason,
      inputMethod,
    };
  }

  const rawLabel =
    normalizeText(target.getAttribute('data-prooflab-label')) ||
    normalizeText(target.getAttribute('aria-label')) ||
    normalizeText(target.getAttribute('alt')) ||
    normalizeText(target.textContent) ||
    'Specimen surface';
  const label =
    rawLabel.length > 60 ? `${rawLabel.slice(0, 57)}...` : rawLabel;

  return {
    kind: 'incorrect',
    category: 'dead-surface',
    targetId: 'unlinked-surface',
    label,
    reason: 'Clicked non-interactive surface while looking for the order control',
    inputMethod,
  };
}

/**
 * Builds an immutable VariantRunResult from monotonic timing boundaries and telemetry events.
 */
export function createVariantRunResult(
  params: CreateVariantRunResultParams,
): VariantRunResult {
  const elapsedMs = Math.max(0, Math.round(params.endedAtMs - params.startedAtMs));
  const incorrectClicks = [...params.incorrectClicks];
  const succeeded = params.status === 'completed';

  return {
    variantId: params.variantId,
    blindedLabel: params.blindedLabel,
    testedFirst: params.testedFirst,
    status: params.status,
    succeeded,
    elapsedMs,
    completionInputMethod: succeeded ? params.completionInputMethod : null,
    incorrectClicks,
    incorrectClickCount: incorrectClicks.length,
    startedAtIso: params.startedAtIso,
    endedAtIso: params.endedAtIso,
  };
}

function groupDiagnostics(
  clicks: readonly IncorrectClickEvent[],
): DiagnosticFinding[] {
  const grouped = new Map<string, DiagnosticFinding>();
  for (const click of clicks) {
    const key = JSON.stringify([
      click.targetId,
      click.category,
      click.label,
      click.reason,
    ]);
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(key, {
        targetId: click.targetId,
        label: click.label,
        category: click.category,
        reason: click.reason,
        count: 1,
      });
    }
  }
  return [...grouped.values()].sort((a, b) => b.count - a.count);
}

function formatCompletedTimeDeltaLabel(
  elapsedA: number,
  elapsedB: number,
): string {
  const timeDiff = Math.abs(elapsedA - elapsedB);
  if (timeDiff === 0) {
    return '0.00s difference (identical completion time)';
  }
  const seconds = (timeDiff / 1000).toFixed(2);
  if (timeDiff <= NOISE_FLOOR_MS) {
    return `${seconds}s difference (within 300 ms measurement noise)`;
  }
  const fasterVariant: VariantId = elapsedA < elapsedB ? 'A' : 'B';
  const slowerVariant: VariantId = fasterVariant === 'A' ? 'B' : 'A';
  const slowerMs = Math.max(elapsedA, elapsedB);
  const pct = ((timeDiff / slowerMs) * 100).toFixed(1);
  return `${seconds}s faster on Version ${fasterVariant} (${pct}% reduction vs. Version ${slowerVariant})`;
}

function evaluateCompletedComparison(
  variantA: VariantRunResult,
  variantB: VariantRunResult,
): Pick<
  ComparisonReport,
  'outcome' | 'outcomeSummary' | 'evidenceNote' | 'timeDeltaMs' | 'timeDeltaLabel'
> {
  const timeDiff = Math.abs(variantA.elapsedMs - variantB.elapsedMs);
  const timeDeltaLabel = formatCompletedTimeDeltaLabel(
    variantA.elapsedMs,
    variantB.elapsedMs,
  );
  const aFaster = variantB.elapsedMs - variantA.elapsedMs > NOISE_FLOOR_MS;
  const bFaster = variantA.elapsedMs - variantB.elapsedMs > NOISE_FLOOR_MS;
  const aFewerErrors =
    variantA.incorrectClickCount < variantB.incorrectClickCount;
  const bFewerErrors =
    variantB.incorrectClickCount < variantA.incorrectClickCount;
  const equalErrors =
    variantA.incorrectClickCount === variantB.incorrectClickCount;

  if (equalErrors && timeDiff === 0) {
    return {
      outcome: 'TIE',
      outcomeSummary:
        'Tie — both versions completed in the same time with equal click accuracy',
      evidenceNote:
        'Directional Session Evidence (N=1): both interfaces matched on completion time and error count.',
      timeDeltaMs: 0,
      timeDeltaLabel,
    };
  }

  if (equalErrors && timeDiff <= NOISE_FLOOR_MS) {
    return {
      outcome: 'INCONCLUSIVE_EVIDENCE',
      outcomeSummary:
        'Inconclusive evidence — completion times differ within 300 ms measurement noise',
      evidenceNote:
        'Directional Session Evidence (N=1): equal click accuracy and completion times within the 300 ms noise floor.',
      timeDeltaMs: timeDiff,
      timeDeltaLabel,
    };
  }

  if ((aFaster && bFewerErrors) || (bFaster && aFewerErrors)) {
    return {
      outcome: 'INCONCLUSIVE_EVIDENCE',
      outcomeSummary:
        'Inconclusive evidence — trade-off between speed and click accuracy',
      evidenceNote:
        'Directional Session Evidence (N=1): one interface was faster while the other incurred fewer incorrect clicks.',
      timeDeltaMs: timeDiff,
      timeDeltaLabel,
    };
  }

  const betterVariant: VariantId =
    (aFaster && !bFewerErrors) || (aFewerErrors && !bFaster) ? 'A' : 'B';
  const outcome: ComparisonOutcome =
    betterVariant === 'A' ? 'A_PERFORMED_BETTER' : 'B_PERFORMED_BETTER';

  let detailReason: string;
  if (!equalErrors && timeDiff > NOISE_FLOOR_MS) {
    detailReason = 'faster completion and fewer incorrect clicks';
  } else if (equalErrors) {
    detailReason = 'faster completion with equal click accuracy';
  } else {
    detailReason = 'fewer incorrect clicks with equivalent completion speed';
  }

  return {
    outcome,
    outcomeSummary: `Version ${betterVariant} performed better — ${detailReason}`,
    evidenceNote:
      'Directional Session Evidence (N=1): observed for a single session and not statistically significant across a cohort.',
    timeDeltaMs: timeDiff,
    timeDeltaLabel,
  };
}

/**
 * Produces an honest, unfabricated comparison report for a single two-stage session.
 */
export function computeComparisonReport(
  session: ExperimentSession,
): ComparisonReport {
  const { variantA, variantB } = session;
  const testedFirstVariant: VariantId =
    session.presentationOrder === 'AB' ? 'A' : 'B';
  const errorDeltaCount =
    variantA.incorrectClickCount - variantB.incorrectClickCount;
  const diagnosticsA = groupDiagnostics(variantA.incorrectClicks);
  const diagnosticsB = groupDiagnostics(variantB.incorrectClicks);

  const aCompleted = variantA.status === 'completed';
  const bCompleted = variantB.status === 'completed';

  let comparison: Pick<
    ComparisonReport,
    'outcome' | 'outcomeSummary' | 'evidenceNote' | 'timeDeltaMs' | 'timeDeltaLabel'
  >;

  if (!aCompleted && !bCompleted) {
    comparison = {
      outcome: 'INCOMPLETE_COMPARISON',
      outcomeSummary:
        'Incomplete comparison — neither interface achieved task completion',
      evidenceNote:
        'Insufficient evidence (N=1): neither variant completed the task.',
      timeDeltaMs: null,
      timeDeltaLabel: 'N/A — no completed tasks to compare',
    };
  } else if (aCompleted !== bCompleted) {
    const completedVariant: VariantId = aCompleted ? 'A' : 'B';
    const abandonedVariant: VariantId = aCompleted ? 'B' : 'A';
    comparison = {
      outcome:
        completedVariant === 'A' ? 'A_PERFORMED_BETTER' : 'B_PERFORMED_BETTER',
      outcomeSummary: `Task completion: Version ${completedVariant} completed while Version ${abandonedVariant} was abandoned`,
      evidenceNote: `Directional Session Evidence (N=1): Version ${completedVariant} achieved completion while Version ${abandonedVariant} was abandoned.`,
      timeDeltaMs: null,
      timeDeltaLabel: `N/A (Version ${abandonedVariant} incomplete — speed cannot be compared)`,
    };
  } else {
    comparison = evaluateCompletedComparison(variantA, variantB);
  }

  return {
    sessionId: session.sessionId,
    ...comparison,
    testedFirstVariant,
    methodologicalCaveat: VESPERA_STUDY.methodologicalCaveat,
    errorDeltaCount,
    diagnosticsA,
    diagnosticsB,
  };
}

/**
 * Aggregates multi-session cohort metrics without fabricating averages over abandoned runs.
 */
export function computeCohortSummary(
  sessions: readonly ExperimentSession[],
): CohortSummary {
  const totalSessions = sessions.length;
  if (totalSessions === 0) {
    return {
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
    };
  }

  let variantACompletedCount = 0;
  let variantBCompletedCount = 0;
  let variantACompletedElapsedTotal = 0;
  let variantBCompletedElapsedTotal = 0;
  let variantATotalIncorrectClicks = 0;
  let variantBTotalIncorrectClicks = 0;
  let variantATestedFirstCount = 0;
  let variantBTestedFirstCount = 0;

  for (const session of sessions) {
    if (session.presentationOrder === 'AB') {
      variantATestedFirstCount += 1;
    } else {
      variantBTestedFirstCount += 1;
    }

    if (session.variantA.status === 'completed') {
      variantACompletedCount += 1;
      variantACompletedElapsedTotal += session.variantA.elapsedMs;
    }
    if (session.variantB.status === 'completed') {
      variantBCompletedCount += 1;
      variantBCompletedElapsedTotal += session.variantB.elapsedMs;
    }

    variantATotalIncorrectClicks += session.variantA.incorrectClickCount;
    variantBTotalIncorrectClicks += session.variantB.incorrectClickCount;
  }

  return {
    totalSessions,
    variantACompletedCount,
    variantBCompletedCount,
    variantACompletionRate: variantACompletedCount / totalSessions,
    variantBCompletionRate: variantBCompletedCount / totalSessions,
    variantAMeanCompletedMs:
      variantACompletedCount > 0
        ? variantACompletedElapsedTotal / variantACompletedCount
        : null,
    variantBMeanCompletedMs:
      variantBCompletedCount > 0
        ? variantBCompletedElapsedTotal / variantBCompletedCount
        : null,
    variantATotalIncorrectClicks,
    variantBTotalIncorrectClicks,
    variantATestedFirstCount,
    variantBTestedFirstCount,
  };
}
