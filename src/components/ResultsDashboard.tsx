import { useEffect, useRef, useState, type FormEvent } from 'react';
import '../styles/results.css';
import {
  computeCohortSummary,
  computeComparisonReport,
} from '../domain/experimentEngine';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import type {
  DiagnosticFinding,
  ExperimentSession,
  ParticipantOpinion,
  PreferredInterfaceChoice,
  PresentationOrder,
  VariantId,
  VariantRunResult,
} from '../domain/types';
import type { SharedSubmissionResult } from '../storage/sharedBackendAdapter';
import { ComparisonVisual } from './ComparisonVisual';
import { PrecisionMetricValue } from './PrecisionMetricValue';
import {
  SlidingSegmentedControl,
  type SegmentedOption,
} from './SlidingSegmentedControl';

export interface ResultsDashboardProps {
  sessions: readonly ExperimentSession[];
  activeSessionId: string | null;
  sharedCollectionStatus: {
    configured: boolean;
    endpointOrigin: string | null;
    summary: string;
  };
  lastSharedSubmission?: SharedSubmissionResult | null;
  onStartNewExperiment: () => void;
  onReturnOverview?: () => void;
  onSaveOpinion?: (sessionId: string, opinion: ParticipantOpinion) => void;
  onExportJson: () => void;
  onClearAll: () => void;
}

type ResultsViewTab = 'all' | 'comparison' | 'diagnostics' | 'cohort';

function formatSeconds(ms: number | null): string {
  if (ms === null) {
    return '—';
  }
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatCompletionRate(
  completedCount: number,
  totalSessions: number,
  rate: number | null,
): string {
  if (rate === null || totalSessions === 0) {
    return '—';
  }
  return `${(rate * 100).toFixed(1)}% (${completedCount}/${totalSessions})`;
}

function countClicksByCategory(run: VariantRunResult): {
  decoy: number;
  deadSurface: number;
} {
  let decoy = 0;
  let deadSurface = 0;
  for (const click of run.incorrectClicks) {
    if (click.category === 'decoy') {
      decoy += 1;
    } else {
      deadSurface += 1;
    }
  }
  return { decoy, deadSurface };
}

function formatOrderDisclosure(
  order: PresentationOrder,
  testedFirstVariant: VariantId,
): string {
  const arrow = order === 'AB' ? 'A -> B' : 'B -> A';
  const secondVariant: VariantId = testedFirstVariant === 'A' ? 'B' : 'A';
  return `Tested first: Version ${testedFirstVariant} (${arrow} · Interface 01: Version ${testedFirstVariant}, Interface 02: Version ${secondVariant})`;
}

function getEvidenceBadgeLabel(sessionCount: number): string {
  if (sessionCount === 1) {
    return 'Directional Session Evidence (N=1)';
  }
  if (sessionCount < 5) {
    return `Directional Cohort Evidence (N=${sessionCount})`;
  }
  return `Local Cohort Summary (N=${sessionCount})`;
}

function formatSharedSubmissionNotice(
  submission: SharedSubmissionResult,
): { badge: string; toneClass: string; message: string } {
  if (submission.mode === 'shared_endpoint') {
    return {
      badge: 'Submitted',
      toneClass: 'pl-badge-success',
      message: `Last session de-identified summary submitted (HTTP ${submission.statusCode}).`,
    };
  }
  if (submission.mode === 'shared_endpoint_error') {
    return {
      badge: 'Submission Failed',
      toneClass: 'pl-badge-error',
      message: submission.reason,
    };
  }
  return {
    badge: 'Local Only',
    toneClass: '',
    message: submission.reason,
  };
}

interface SharedCollectionPanelProps {
  sharedCollectionStatus: ResultsDashboardProps['sharedCollectionStatus'];
  lastSharedSubmission?: SharedSubmissionResult | null;
}

function SharedCollectionPanel({
  sharedCollectionStatus,
  lastSharedSubmission,
}: SharedCollectionPanelProps) {
  const submissionNotice = lastSharedSubmission
    ? formatSharedSubmissionNotice(lastSharedSubmission)
    : null;

  return (
    <section
      className="pl-results-cell pl-results-span-6 pl-results-split-right"
      aria-labelledby="pl-shared-collection-heading"
    >
      <div className="pl-results-header-row">
        <h2
          id="pl-shared-collection-heading"
          className="pl-results-section-heading"
        >
          Telemetry &amp; Shared Collection
        </h2>
        <span
          className={`pl-badge ${sharedCollectionStatus.configured ? 'pl-badge-accent' : ''}`}
        >
          {sharedCollectionStatus.configured
            ? 'Endpoint Configured'
            : 'Local-Only Mode'}
        </span>
      </div>
      <p className="pl-scope-note">{sharedCollectionStatus.summary}</p>
      {submissionNotice &&
        submissionNotice.message !== sharedCollectionStatus.summary && (
          <div className="pl-order-disclosure">
            <span className={`pl-badge ${submissionNotice.toneClass}`}>
              {submissionNotice.badge}
            </span>{' '}
            <span>{submissionNotice.message}</span>
          </div>
        )}
    </section>
  );
}

interface MethodologicalScopePanelProps {
  caveat: string;
}

function MethodologicalScopePanel({ caveat }: MethodologicalScopePanelProps) {
  return (
    <section
      className="pl-results-cell pl-results-span-6 pl-results-split-left"
      aria-labelledby="pl-scope-heading"
    >
      <h2 id="pl-scope-heading" className="pl-results-section-heading">
        What These Results Mean
      </h2>
      <p className="pl-scope-note">{caveat}</p>
    </section>
  );
}

function formatOpinionChoiceLabel(choice: PreferredInterfaceChoice): string {
  if (choice === 'Interface 01') return 'Interface 01';
  if (choice === 'Interface 02') return 'Interface 02';
  return 'No preference';
}

interface ParticipantOpinionPanelProps {
  session: ExperimentSession;
  onSaveOpinion: (sessionId: string, opinion: ParticipantOpinion) => void;
}

function ParticipantOpinionPanel({
  session,
  onSaveOpinion,
}: ParticipantOpinionPanelProps) {
  const existing = session.participantOpinion;
  const [preferredInterface, setPreferredInterface] =
    useState<PreferredInterfaceChoice>(
      existing?.preferredInterface ?? 'no_preference',
    );
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setPreferredInterface(
      session.participantOpinion?.preferredInterface ?? 'no_preference',
    );
    setComment(session.participantOpinion?.comment ?? '');
    setSavedNotice(false);
  }, [session.sessionId, session.participantOpinion]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSaveOpinion(session.sessionId, {
      preferredInterface,
      comment: comment.trim(),
      recordedAtIso: new Date().toISOString(),
    });
    setSavedNotice(true);
  }

  return (
    <section
      className="pl-results-band pl-results-span-12"
      data-testid="participant-opinion-panel"
      aria-labelledby="pl-opinion-heading"
    >
      <div className="pl-results-header-row">
        <div className="pl-band-heading-group">
          <h2 id="pl-opinion-heading" className="pl-results-section-heading">
            Which Website Felt Better to You? (Optional)
          </h2>
          <p className="pl-results-subtext">
            Your personal preference is saved separately and never changes your
            speed or click numbers.
          </p>
        </div>
        <span className="pl-badge">
          {existing ? 'Opinion Saved' : 'Optional Feedback'}
        </span>
      </div>

      <form className="pl-opinion-form" onSubmit={handleSubmit}>
        <div className="pl-opinion-fields">
          <div className="pl-opinion-field">
            <label
              htmlFor="pl-opinion-select"
              className="pl-session-selector-label"
            >
              Which interface felt easier?
            </label>
            <select
              id="pl-opinion-select"
              className="pl-select"
              value={preferredInterface}
              onChange={(event) =>
                setPreferredInterface(
                  event.target.value as PreferredInterfaceChoice,
                )
              }
            >
              <option value="Interface 01">Interface 01</option>
              <option value="Interface 02">Interface 02</option>
              <option value="no_preference">No preference</option>
            </select>
          </div>

          <div className="pl-opinion-field pl-opinion-field-grow">
            <label
              htmlFor="pl-opinion-comment"
              className="pl-session-selector-label"
            >
              Short reflection (optional)
            </label>
            <input
              id="pl-opinion-comment"
              type="text"
              className="pl-text-input"
              maxLength={240}
              placeholder="e.g., I clicked Initiate Ritual thinking it was checkout."
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
        </div>

        <div className="pl-opinion-actions">
          <button type="submit" className="pl-btn pl-btn-secondary">
            Save Opinion
          </button>
          {savedNotice && (
            <span
              className="pl-badge pl-badge-success pl-pill-animated"
              role="status"
            >
              Saved subjective opinion
            </span>
          )}
        </div>
      </form>

      {existing && (
        <div className="pl-opinion-saved">
          <span className="pl-badge pl-badge-accent">
            Preferred: {formatOpinionChoiceLabel(existing.preferredInterface)}
          </span>
          {existing.comment ? (
            <p className="pl-scope-note">{existing.comment}</p>
          ) : (
            <p className="pl-scope-note">No written comment provided.</p>
          )}
        </div>
      )}
    </section>
  );
}

function EvidenceDistinctionGrid({ sessionCount }: { sessionCount: number }) {
  return (
    <section
      className="pl-results-band pl-results-span-12"
      data-testid="evidence-distinction-grid"
      aria-labelledby="pl-evidence-framework-heading"
    >
      <div className="pl-results-header-row">
        <div className="pl-band-heading-group">
          <h2
            id="pl-evidence-framework-heading"
            className="pl-results-section-heading"
          >
            How ProofLab Keeps Results Honest
          </h2>
          <p className="pl-results-subtext">
            ProofLab never makes up fake &ldquo;AI design scores&rdquo; or
            pretend averages. Everything is separated clearly below.
          </p>
        </div>
        <span className="pl-badge">Honest Reporting</span>
      </div>

      <div className="pl-evidence-grid">
        <div className="pl-evidence-cell">
          <h3 className="pl-evidence-title">
            <span className="pl-inline-index">01</span>What We Measured
          </h3>
          <p className="pl-scope-note">
            Whether you finished or skipped, exact seconds taken, mouse vs.
            keyboard use, and wrong clicks on distracting buttons or unclickable
            spots.
          </p>
        </div>

        <div className="pl-evidence-cell">
          <h3 className="pl-evidence-title">
            <span className="pl-inline-index">02</span>What You Thought
          </h3>
          <p className="pl-scope-note">
            Your optional preference and note above — helpful for spotting what
            felt confusing, while kept separate from the measured numbers.
          </p>
        </div>

        <div className="pl-evidence-cell">
          <h3 className="pl-evidence-title">
            <span className="pl-inline-index">03</span>Keep Sample Size in Mind
          </h3>
          <p className="pl-scope-note">
            {sessionCount === 0
              ? 'No tests saved yet. '
              : `Saved tests so far: ${sessionCount}. `}
            One test gives helpful clues, and tiny speed differences under 0.3
            seconds are treated as a tie.
          </p>
        </div>

        <div className="pl-evidence-cell">
          <h3 className="pl-evidence-title">
            <span className="pl-inline-index">04</span>Built-In Fairness Checks
          </h3>
          <p className="pl-scope-note">
            Double-clicks cannot skew timers, skipped websites are kept out of
            average speeds, and accessibility is automatically checked against
            WCAG 2.2 AA standards.
          </p>
        </div>
      </div>
    </section>
  );
}

interface VariantComparisonCardProps {
  variant: VariantRunResult;
  sessionId: string;
}

function VariantComparisonCard({
  variant,
  sessionId,
}: VariantComparisonCardProps) {
  const studyVariant = VESPERA_STUDY.variants[variant.variantId];
  const isCompleted = variant.status === 'completed';

  return (
    <article
      className={`pl-results-cell pl-results-span-6 pl-variant-card ${
        variant.variantId === 'A'
          ? 'pl-results-split-left'
          : 'pl-results-split-right'
      }`}
      data-variant={variant.variantId}
      data-testid={`variant-card-${variant.variantId}`}
    >
      <div className="pl-results-header-row">
        <div className="pl-variant-heading-group">
          <h3 className="pl-results-section-heading">{studyVariant.name}</h3>
          <p className="pl-variant-caption">
            Version {variant.variantId} ({variant.blindedLabel})
          </p>
        </div>
        <div className="pl-results-badge-row">
          <span className="pl-badge">
            {variant.testedFirst ? 'Tested 1st' : 'Tested 2nd'}
          </span>
          <span
            className={`pl-badge ${isCompleted ? 'pl-badge-success' : 'pl-badge-error'}`}
          >
            {isCompleted ? 'Completed' : 'Incomplete (Abandoned)'}
          </span>
        </div>
      </div>

      <p className="pl-results-subtext">{studyVariant.summary}</p>

      <div className="pl-variant-metrics-block">
        <dl className="pl-metric-primary-pair">
          <div className="pl-metric-item">
            <dt className="pl-metric-label">
              {isCompleted ? 'Completion time' : 'Time before abandonment'}
            </dt>
            <dd className="pl-metric-value pl-metric-value-xl">
              <PrecisionMetricValue
                value={formatSeconds(variant.elapsedMs)}
                transitionKey={`${sessionId}-${variant.variantId}-ms`}
              />
            </dd>
          </div>
          <div className="pl-metric-item">
            <dt className="pl-metric-label">Incorrect clicks</dt>
            <dd className="pl-metric-value pl-metric-value-xl">
              <PrecisionMetricValue
                value={variant.incorrectClickCount}
                transitionKey={`${sessionId}-${variant.variantId}-err`}
              />
            </dd>
          </div>
        </dl>

        <dl className="pl-metric-meta-pair">
          <div className="pl-metric-item">
            <dt className="pl-metric-label">Completion input</dt>
            <dd className="pl-metric-value pl-metric-value-sm">
              {variant.completionInputMethod
                ? variant.completionInputMethod === 'keyboard'
                  ? 'Keyboard'
                  : 'Pointer'
                : '—'}
            </dd>
          </div>
          <div className="pl-metric-item">
            <dt className="pl-metric-label">Order position</dt>
            <dd className="pl-metric-value pl-metric-value-sm">
              {variant.blindedLabel}
            </dd>
          </div>
        </dl>
      </div>
    </article>
  );
}

interface DiagnosticColumnProps {
  variantId: VariantId;
  variantName: string;
  variantStatus: VariantRunResult['status'];
  findings: readonly DiagnosticFinding[];
}

function DiagnosticColumn({
  variantId,
  variantName,
  variantStatus,
  findings,
}: DiagnosticColumnProps) {
  return (
    <div
      className={`pl-results-cell pl-results-span-6 pl-diagnostic-card ${
        variantId === 'A' ? 'pl-results-split-left' : 'pl-results-split-right'
      }`}
      data-variant={variantId}
      data-testid={`diagnostics-${variantId}`}
    >
      <h3 className="pl-results-section-heading">
        Version {variantId} Diagnostics
      </h3>
      <p className="pl-variant-caption">{variantName}</p>

      {findings.length === 0 ? (
        <p className="pl-diagnostic-empty">
          {variantStatus === 'completed'
            ? '0 incorrect clicks — participant navigated cleanly to the primary goal.'
            : '0 incorrect clicks recorded before task abandonment.'}
        </p>
      ) : (
        <ul className="pl-diagnostics-list">
          {findings.map((finding) => (
            <li
              key={`${finding.targetId}-${finding.category}-${finding.label}`}
              className="pl-diagnostic-item"
            >
              <div className="pl-diagnostic-top">
                <span className="pl-diagnostic-label">{finding.label}</span>
                <span className="pl-diagnostic-meta">
                  <span
                    className={`pl-badge ${finding.category === 'decoy' ? 'pl-badge-warning' : ''}`}
                  >
                    {finding.category === 'decoy'
                      ? 'Decoy Control'
                      : 'Dead Surface'}
                  </span>
                  <span className="pl-diagnostic-count">{finding.count}×</span>
                </span>
              </div>
              <p className="pl-diagnostic-reason">{finding.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Heavenly Swiss editorial research dashboard presenting unblinded empirical comparisons,
 * oversized tabular metrics, sliding view & attribution controls, click-friction attribution,
 * cohort summaries, and safe data actions with zero fabricated UX scores.
 */
export function ResultsDashboard({
  sessions,
  activeSessionId,
  sharedCollectionStatus,
  lastSharedSubmission = null,
  onStartNewExperiment,
  onReturnOverview,
  onSaveOpinion,
  onExportJson,
  onClearAll,
}: ResultsDashboardProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    activeSessionId,
  );
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [inspectedVariant, setInspectedVariant] = useState<'both' | VariantId>(
    'both',
  );
  const [activeView, setActiveView] = useState<ResultsViewTab>('all');
  const [exportedNotice, setExportedNotice] = useState(false);
  const hasSessions = sessions.length > 0;
  const summaryHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    summaryHeadingRef.current?.focus();
  }, [hasSessions]);

  useEffect(() => {
    setSelectedSessionId(activeSessionId);
    setInspectedVariant('both');
    setExportedNotice(false);
  }, [activeSessionId]);

  useEffect(() => {
    if (sessions.length === 0) {
      setConfirmingClear(false);
      setExportedNotice(false);
    }
  }, [sessions.length]);

  const cohort = computeCohortSummary(sessions);

  if (sessions.length === 0) {
    return (
      <div className="pl-results-dashboard">
        <div className="pl-results-sheet">
          <div className="pl-results-grid">
            <section className="pl-results-band pl-results-hero-band pl-results-hero-band-empty pl-results-span-12">
              <div className="pl-results-header-row">
                <div className="pl-band-heading-group">
                  <h1
                    ref={summaryHeadingRef}
                    tabIndex={-1}
                    className="pl-results-title"
                  >
                    No test results recorded yet
                  </h1>
                  <p className="pl-results-editorial-lead">
                    Try the 2-minute comparison test to see which website was
                    faster, which buttons caused wrong clicks, and how both
                    designs compare side by side.
                  </p>
                </div>
                <span className="pl-badge pl-badge-mono">
                  0 completed tests
                </span>
              </div>

              <div className="pl-empty-metrics-grid" aria-label="Empty metrics">
                <dl className="pl-metric-item">
                  <dt className="pl-metric-label">Version A completion</dt>
                  <dd className="pl-metric-value pl-metric-value-lg">
                    <PrecisionMetricValue value="—" />
                  </dd>
                </dl>
                <dl className="pl-metric-item">
                  <dt className="pl-metric-label">Version A mean time</dt>
                  <dd className="pl-metric-value pl-metric-value-lg">
                    <PrecisionMetricValue value="—" />
                  </dd>
                </dl>
                <dl className="pl-metric-item">
                  <dt className="pl-metric-label">Version B completion</dt>
                  <dd className="pl-metric-value pl-metric-value-lg">
                    <PrecisionMetricValue value="—" />
                  </dd>
                </dl>
                <dl className="pl-metric-item">
                  <dt className="pl-metric-label">Version B mean time</dt>
                  <dd className="pl-metric-value pl-metric-value-lg">
                    <PrecisionMetricValue value="—" />
                  </dd>
                </dl>
              </div>

              <div className="pl-action-group">
                <button
                  type="button"
                  className="pl-btn pl-btn-primary pl-btn-hero"
                  onClick={onStartNewExperiment}
                >
                  <span>Try the 2-minute test</span>
                  <svg
                    className="pl-btn-arrow"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M3 8H13M13 8L9 4M13 8L9 12"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                {onReturnOverview && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-secondary"
                    onClick={onReturnOverview}
                  >
                    Return to Overview
                  </button>
                )}
              </div>
            </section>

            <EvidenceDistinctionGrid sessionCount={0} />

            <div className="pl-results-split-row pl-results-span-12">
              <MethodologicalScopePanel
                caveat={VESPERA_STUDY.methodologicalCaveat}
              />
              <SharedCollectionPanel
                sharedCollectionStatus={sharedCollectionStatus}
                lastSharedSubmission={lastSharedSubmission}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const fallbackLatest = sessions[sessions.length - 1];
  const activeSession =
    (selectedSessionId
      ? sessions.find((session) => session.sessionId === selectedSessionId)
      : undefined) ??
    (activeSessionId
      ? sessions.find((session) => session.sessionId === activeSessionId)
      : undefined) ??
    fallbackLatest;

  const report = computeComparisonReport(activeSession);
  const bothCompleted =
    activeSession.variantA.status === 'completed' &&
    activeSession.variantB.status === 'completed';
  const countsA = countClicksByCategory(activeSession.variantA);
  const countsB = countClicksByCategory(activeSession.variantB);
  const totalSessionErrors =
    activeSession.variantA.incorrectClickCount +
    activeSession.variantB.incorrectClickCount;

  const viewOptions: readonly SegmentedOption<ResultsViewTab>[] = [
    { value: 'all', label: 'All Results', panelId: 'pl-results-view-panel' },
    {
      value: 'comparison',
      label: 'Side-by-Side',
      panelId: 'pl-results-view-panel',
    },
    {
      value: 'diagnostics',
      label: 'Wrong Clicks',
      badge: totalSessionErrors,
      panelId: 'pl-results-view-panel',
    },
    {
      value: 'cohort',
      label: 'Totals & Notes',
      badge: `N=${cohort.totalSessions}`,
      panelId: 'pl-results-view-panel',
    },
  ];

  const showComparison = activeView === 'all' || activeView === 'comparison';
  const showDiagnostics = activeView === 'all' || activeView === 'diagnostics';
  const showCohort = activeView === 'all' || activeView === 'cohort';

  function handleExportClick() {
    onExportJson();
    setExportedNotice(true);
  }

  return (
    <div className="pl-results-dashboard">
      <div className="pl-results-sheet">
        <div
          className="pl-results-grid"
          data-inspected-variant={inspectedVariant}
        >
          {/* Stratum 1: Unblinded Verdict Header & Session Controls */}
          <section className="pl-results-band pl-results-hero-band pl-results-span-12">
            <div className="pl-results-header-row">
              <div className="pl-band-heading-group">
                <h1
                  ref={summaryHeadingRef}
                  tabIndex={-1}
                  className="pl-results-title"
                >
                  {report.outcomeSummary}
                </h1>
                <p className="pl-variant-caption">
                  Unblinded Results ({VESPERA_STUDY.title})
                </p>
                <p className="pl-results-editorial-lead">
                  {report.evidenceNote}
                </p>
              </div>
              <div className="pl-results-badge-row">
                <span className="pl-badge pl-badge-accent">
                  {getEvidenceBadgeLabel(sessions.length)}
                </span>
                <span className="pl-badge pl-badge-mono">
                  Session {activeSession.sessionId}
                </span>
              </div>
            </div>

            <div className="pl-results-meta-toolbar">
              <p className="pl-order-disclosure">
                {formatOrderDisclosure(
                  activeSession.presentationOrder,
                  report.testedFirstVariant,
                )}
              </p>

              {sessions.length > 1 && (
                <div className="pl-session-selector-wrap">
                  <label
                    htmlFor="pl-session-selector"
                    className="pl-session-selector-label"
                  >
                    Inspect recorded session
                  </label>
                  <select
                    id="pl-session-selector"
                    className="pl-select"
                    value={activeSession.sessionId}
                    onChange={(event) => {
                      setSelectedSessionId(event.target.value);
                      setInspectedVariant('both');
                      setExportedNotice(false);
                    }}
                  >
                    {sessions.map((session, index) => {
                      const isLatest = index === sessions.length - 1;
                      const orderLabel =
                        session.presentationOrder === 'AB'
                          ? 'A -> B'
                          : 'B -> A';
                      return (
                        <option
                          key={session.sessionId}
                          value={session.sessionId}
                        >
                          {session.sessionId} ({orderLabel})
                          {isLatest ? ' — Latest' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <div className="pl-results-view-bar">
              <SlidingSegmentedControl
                options={viewOptions}
                value={activeView}
                onChange={setActiveView}
                ariaLabel="Results dashboard view filter"
                mode="tabs"
                variant="underline"
                className="pl-results-view-tabs"
                idPrefix="pl-view-tab"
              />
            </div>
          </section>

          <div
            id="pl-results-view-panel"
            role="tabpanel"
            aria-labelledby={`pl-view-tab-${activeView}`}
            className="pl-results-tabpanel pl-results-span-12"
          >
            {showComparison && (
              <>
                <h2 className="pl-sr-only">Per-Interface Comparison</h2>
                <div className="pl-results-split-row pl-results-span-12">
                  <VariantComparisonCard
                    variant={activeSession.variantA}
                    sessionId={activeSession.sessionId}
                  />
                  <VariantComparisonCard
                    variant={activeSession.variantB}
                    sessionId={activeSession.sessionId}
                  />
                </div>

                <ComparisonVisual
                  session={activeSession}
                  report={report}
                  sessionCount={sessions.length}
                  bothCompleted={bothCompleted}
                  countsA={countsA}
                  countsB={countsB}
                  inspectedVariant={inspectedVariant}
                  onInspectVariant={setInspectedVariant}
                  variantAName={VESPERA_STUDY.variants.A.name}
                  variantBName={VESPERA_STUDY.variants.B.name}
                />
              </>
            )}

            {showDiagnostics && (
              <>
                <section className="pl-results-band pl-results-diagnostics-intro pl-results-span-12">
                  <h2 className="pl-results-section-heading">
                    What Caused Wrong Clicks
                  </h2>
                  <p className="pl-results-subtext">
                    Every distracting button or unclickable spot you tapped
                    during the test is listed below so you can see exactly what
                    got in the way.
                  </p>
                </section>

                <div className="pl-results-split-row pl-results-span-12">
                  <DiagnosticColumn
                    variantId="A"
                    variantName={VESPERA_STUDY.variants.A.name}
                    variantStatus={activeSession.variantA.status}
                    findings={report.diagnosticsA}
                  />
                  <DiagnosticColumn
                    variantId="B"
                    variantName={VESPERA_STUDY.variants.B.name}
                    variantStatus={activeSession.variantB.status}
                    findings={report.diagnosticsB}
                  />
                </div>
              </>
            )}

            {showCohort && (
              <>
                <section
                  className="pl-results-band pl-results-band-cloud pl-results-span-12"
                  data-testid="cohort-summary"
                  aria-labelledby="pl-cohort-heading"
                >
                  <div className="pl-results-header-row">
                    <div className="pl-band-heading-group">
                      <h2
                        id="pl-cohort-heading"
                        className="pl-results-section-heading"
                      >
                        Combined Summary Across All Saved Tests
                      </h2>
                      <p className="pl-results-subtext">
                        Average times exclude skipped websites so unfinished
                        runs never distort the numbers.
                      </p>
                    </div>
                    <div className="pl-results-badge-row">
                      <span className="pl-badge pl-badge-mono">
                        Total sessions: {cohort.totalSessions}
                      </span>
                      <span className="pl-badge pl-badge-mono">
                        Order split: A first ({cohort.variantATestedFirstCount})
                        · B first ({cohort.variantBTestedFirstCount})
                      </span>
                    </div>
                  </div>

                  <div className="pl-cohort-grid">
                    <div className="pl-cohort-variant-cell">
                      <h3 className="pl-cohort-variant-title">
                        Cohort — Version A
                      </h3>
                      <p className="pl-variant-caption">
                        {VESPERA_STUDY.variants.A.name}
                      </p>
                      <dl className="pl-cohort-metrics">
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">Completion rate</dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={formatCompletionRate(
                                cohort.variantACompletedCount,
                                cohort.totalSessions,
                                cohort.variantACompletionRate,
                              )}
                              transitionKey={`cohort-a-rate-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">
                            Mean completed time
                          </dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={formatSeconds(
                                cohort.variantAMeanCompletedMs,
                              )}
                              transitionKey={`cohort-a-ms-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">
                            Total incorrect clicks
                          </dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={cohort.variantATotalIncorrectClicks}
                              transitionKey={`cohort-a-err-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="pl-cohort-variant-cell">
                      <h3 className="pl-cohort-variant-title">
                        Cohort — Version B
                      </h3>
                      <p className="pl-variant-caption">
                        {VESPERA_STUDY.variants.B.name}
                      </p>
                      <dl className="pl-cohort-metrics">
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">Completion rate</dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={formatCompletionRate(
                                cohort.variantBCompletedCount,
                                cohort.totalSessions,
                                cohort.variantBCompletionRate,
                              )}
                              transitionKey={`cohort-b-rate-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">
                            Mean completed time
                          </dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={formatSeconds(
                                cohort.variantBMeanCompletedMs,
                              )}
                              transitionKey={`cohort-b-ms-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                        <div className="pl-metric-item">
                          <dt className="pl-metric-label">
                            Total incorrect clicks
                          </dt>
                          <dd className="pl-metric-value pl-metric-value-lg">
                            <PrecisionMetricValue
                              value={cohort.variantBTotalIncorrectClicks}
                              transitionKey={`cohort-b-err-${cohort.totalSessions}`}
                            />
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </section>

                {onSaveOpinion && (
                  <ParticipantOpinionPanel
                    session={activeSession}
                    onSaveOpinion={onSaveOpinion}
                  />
                )}

                <EvidenceDistinctionGrid sessionCount={cohort.totalSessions} />

                <div className="pl-results-split-row pl-results-span-12">
                  <MethodologicalScopePanel
                    caveat={report.methodologicalCaveat}
                  />
                  <SharedCollectionPanel
                    sharedCollectionStatus={sharedCollectionStatus}
                    lastSharedSubmission={lastSharedSubmission}
                  />
                </div>
              </>
            )}
          </div>

          {/* Stratum 7: Action & Safe Data Export / Clear Bar */}
          <section
            className="pl-results-band pl-results-actions-band pl-results-span-12"
            aria-label="Results actions"
          >
            <div className="pl-results-actions">
              <div className="pl-action-group">
                <button
                  type="button"
                  className="pl-btn pl-btn-primary pl-btn-hero"
                  onClick={onStartNewExperiment}
                >
                  <span>Try the 2-minute test</span>
                  <svg
                    className="pl-btn-arrow"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M3 8H13M13 8L9 4M13 8L9 12"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                {onReturnOverview && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-secondary"
                    onClick={onReturnOverview}
                  >
                    Return to Overview
                  </button>
                )}
                <button
                  type="button"
                  className="pl-btn pl-btn-secondary"
                  onClick={handleExportClick}
                >
                  Export JSON
                </button>
                {exportedNotice && (
                  <span
                    className="pl-badge pl-badge-success pl-pill-animated"
                    role="status"
                  >
                    Exported prooflab-results-v1.json
                  </span>
                )}
              </div>

              {!confirmingClear ? (
                <button
                  type="button"
                  className="pl-btn pl-btn-danger-outline"
                  onClick={() => setConfirmingClear(true)}
                >
                  Clear All Results
                </button>
              ) : (
                <div
                  className="pl-confirm-box"
                  role="group"
                  aria-label="Confirm local results deletion"
                >
                  <p className="pl-confirm-text">
                    Delete all locally stored results?
                  </p>
                  <button
                    type="button"
                    className="pl-btn pl-btn-danger"
                    onClick={() => {
                      setConfirmingClear(false);
                      onClearAll();
                    }}
                  >
                    Delete Local Results
                  </button>
                  <button
                    type="button"
                    className="pl-btn pl-btn-ghost"
                    onClick={() => setConfirmingClear(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
