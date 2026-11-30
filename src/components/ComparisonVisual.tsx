import type {
  ComparisonReport,
  ExperimentSession,
  VariantId,
  VariantRunResult,
} from '../domain/types';
import {
  SlidingSegmentedControl,
  type SegmentedOption,
} from './SlidingSegmentedControl';

export interface ClickCategoryCounts {
  decoy: number;
  deadSurface: number;
}

export interface ComparisonVisualProps {
  session: ExperimentSession;
  report: ComparisonReport;
  sessionCount: number;
  bothCompleted: boolean;
  countsA: ClickCategoryCounts;
  countsB: ClickCategoryCounts;
  inspectedVariant: 'both' | VariantId;
  onInspectVariant: (next: 'both' | VariantId) => void;
  variantAName: string;
  variantBName: string;
}

const NOISE_FLOOR_MS = 300;

const LENS_OPTIONS: readonly SegmentedOption<'both' | VariantId>[] = [
  { value: 'both', label: 'Show Both' },
  { value: 'A', label: 'Focus Version A' },
  { value: 'B', label: 'Focus Version B' },
];

function formatSeconds(ms: number | null): string {
  if (ms === null) {
    return '—';
  }
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatErrorDelta(
  report: ComparisonReport,
  bothCompleted: boolean,
): string {
  if (report.errorDeltaCount > 0) {
    const count = report.errorDeltaCount;
    const base = `Version B had ${count} fewer incorrect ${count === 1 ? 'click' : 'clicks'}`;
    return bothCompleted ? base : `${base} (incomplete comparison)`;
  }
  if (report.errorDeltaCount < 0) {
    const count = Math.abs(report.errorDeltaCount);
    const base = `Version A had ${count} fewer incorrect ${count === 1 ? 'click' : 'clicks'}`;
    return bothCompleted ? base : `${base} (incomplete comparison)`;
  }
  return bothCompleted
    ? 'Equal click accuracy (0 incorrect click difference)'
    : '0 incorrect click difference (incomplete comparison)';
}

function getInputMethodLabel(run: VariantRunResult): string {
  if (!run.completionInputMethod) {
    return 'Not completed';
  }
  return run.completionInputMethod === 'keyboard' ? 'Keyboard' : 'Pointer';
}

/**
 * Distinctive ProofLab Swiss empirical comparison visualization across the three real
 * measured dimensions: Task Success, Completion Time (with honest 300ms noise-floor framing
 * and strict omission when incomplete), and Incorrect Clicks (Decoy vs. Dead Surface).
 */
export function ComparisonVisual({
  session,
  report,
  sessionCount,
  bothCompleted,
  countsA,
  countsB,
  inspectedVariant,
  onInspectVariant,
  variantAName,
  variantBName,
}: ComparisonVisualProps) {
  const maxElapsedMs = bothCompleted
    ? Math.max(session.variantA.elapsedMs, session.variantB.elapsedMs, 1)
    : 1;
  const scaleA = bothCompleted
    ? Number((session.variantA.elapsedMs / maxElapsedMs).toFixed(4))
    : 0;
  const scaleB = bothCompleted
    ? Number((session.variantB.elapsedMs / maxElapsedMs).toFixed(4))
    : 0;

  const absTimeDeltaMs = bothCompleted
    ? Math.abs(session.variantA.elapsedMs - session.variantB.elapsedMs)
    : null;
  const withinNoiseFloor =
    absTimeDeltaMs !== null && absTimeDeltaMs <= NOISE_FLOOR_MS;
  const noiseFloorRatio = bothCompleted
    ? Math.min(1, Number((NOISE_FLOOR_MS / maxElapsedMs).toFixed(4)))
    : 0;

  const maxErrorCount = Math.max(
    session.variantA.incorrectClickCount,
    session.variantB.incorrectClickCount,
    1,
  );

  const inspectedRun =
    inspectedVariant === 'both'
      ? null
      : inspectedVariant === 'A'
        ? session.variantA
        : session.variantB;
  const inspectedCounts =
    inspectedVariant === 'both'
      ? null
      : inspectedVariant === 'A'
        ? countsA
        : countsB;
  const inspectedName =
    inspectedVariant === 'A' ? variantAName : variantBName;

  const sampleContextText =
    sessionCount === 1
      ? 'Single session (N=1) — directional observation, not statistical proof'
      : sessionCount < 5
        ? `Small sample (N=${sessionCount}) — directional evidence only`
        : `Local browser cohort (N=${sessionCount}) — descriptive telemetry only`;

  return (
    <section
      className="pl-results-band pl-results-span-12 pl-delta-panel"
      aria-labelledby="pl-delta-heading"
      data-testid="proof-comparison-visual"
    >
      <div className="pl-results-header-row pl-delta-header-row">
        <div className="pl-band-heading-group">
          <h2 id="pl-delta-heading" className="pl-results-section-heading">
            Side-by-Side Comparison (Test {session.sessionId})
          </h2>
          <p className="pl-results-subtext">
            Both websites tested on the exact same goal. Speed bars always start
            at zero and stay hidden if a website was skipped.
          </p>
        </div>

        <SlidingSegmentedControl
          options={LENS_OPTIONS}
          value={inspectedVariant}
          onChange={onInspectVariant}
          ariaLabel="Focus on a website version"
          mode="toggle"
          variant="pill"
          className="pl-lens-control"
          idPrefix="pl-lens"
        />
      </div>

      {inspectedRun && inspectedCounts && (
        <div
          className="pl-lens-summary pl-pill-animated"
          data-testid="lens-attribution-summary"
          role="status"
        >
          <strong>
            Version {inspectedRun.variantId} ({inspectedName})
          </strong>
          {' — '}
          {formatSeconds(inspectedRun.elapsedMs)} ({inspectedRun.status}) with{' '}
          {inspectedRun.incorrectClickCount}{' '}
          {inspectedRun.incorrectClickCount === 1
            ? 'wrong click'
            : 'wrong clicks'}{' '}
          ({inspectedCounts.decoy} distracting{' '}
          {inspectedCounts.decoy === 1 ? 'button' : 'buttons'} ·{' '}
          {inspectedCounts.deadSurface} unclickable{' '}
          {inspectedCounts.deadSurface === 1 ? 'spot' : 'spots'}).
        </div>
      )}

      <div className="pl-delta-readout-grid">
        <div className="pl-delta-readout-cell">
          <span className="pl-metric-label">Speed difference</span>
          <p className="pl-delta-text">{report.timeDeltaLabel}</p>
        </div>
        <div className="pl-delta-readout-cell">
          <span className="pl-metric-label">Wrong-click difference</span>
          <p className="pl-delta-text">
            {formatErrorDelta(report, bothCompleted)}
          </p>
        </div>
      </div>

      {/* Three Synchronized Swiss Empirical Comparison Tracks */}
      <div className="pl-matrix-tracks">
        {/* Track 01: Task Success */}
        <div
          className="pl-matrix-track-block"
          aria-label="Task success comparison"
        >
          <div className="pl-matrix-track-header">
            <span className="pl-matrix-track-title">
              <span className="pl-inline-index">01</span>Task Success
            </span>
            <span className="pl-matrix-track-scale">
              Binary completion state &amp; order
            </span>
          </div>

          <div className="pl-success-rows">
            {(
              [
                { variantId: 'A' as const, run: session.variantA },
                { variantId: 'B' as const, run: session.variantB },
              ] as const
            ).map(({ variantId, run }) => {
              const completed = run.status === 'completed';
              return (
                <div
                  key={variantId}
                  className="pl-success-row"
                  data-variant={variantId}
                >
                  <span className="pl-speed-bar-label">
                    Version {variantId}
                  </span>
                  <div
                    className={`pl-success-meter ${
                      completed
                        ? 'pl-success-meter-complete'
                        : 'pl-success-meter-abandoned'
                    }`}
                  >
                    <span className="pl-success-indicator" aria-hidden="true">
                      {completed ? (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 16 16"
                          fill="none"
                          focusable="false"
                        >
                          <circle
                            cx="8"
                            cy="8"
                            r="6.25"
                            stroke="currentColor"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M5 8.2L7.1 10.3L11.2 5.8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 16 16"
                          fill="none"
                          focusable="false"
                        >
                          <circle
                            cx="8"
                            cy="8"
                            r="6.25"
                            stroke="currentColor"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M5.2 10.8L10.8 5.2"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                    </span>
                    <span className="pl-success-state-text">
                      {completed ? 'Task Completed' : 'Abandoned (Incomplete)'}
                    </span>
                  </div>
                  <span className="pl-success-meta">
                    {run.blindedLabel} · {getInputMethodLabel(run)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Track 02: Completion Time (Proportional Scale + Honest Noise-Floor / Incomplete Guard) */}
        <div
          className="pl-matrix-track-block"
          aria-label="Proportional completion time comparison"
        >
          <div className="pl-matrix-track-header">
            <span className="pl-matrix-track-title">
              <span className="pl-inline-index">02</span>Completion Time
            </span>
            <span className="pl-matrix-track-scale">
              {bothCompleted
                ? withinNoiseFloor
                  ? `0.00s — ${formatSeconds(maxElapsedMs)} (delta <= 300ms noise floor)`
                  : `0.00s — ${formatSeconds(maxElapsedMs)} (monotonic clock)`
                : 'Proportional speed scale omitted — incomplete run'}
            </span>
          </div>

          {bothCompleted ? (
            <div className="pl-speed-bars">
              <div className="pl-speed-bar-row" data-variant="A">
                <span className="pl-speed-bar-label">Version A</span>
                <div className="pl-speed-bar-track">
                  {withinNoiseFloor && (
                    <span
                      className="pl-noise-floor-band"
                      aria-hidden="true"
                      style={{
                        transform: `scaleX(${noiseFloorRatio})`,
                      }}
                    />
                  )}
                  <div
                    key={`${session.sessionId}-speed-A`}
                    className="pl-speed-bar-reveal"
                  >
                    <div
                      className="pl-speed-bar-fill pl-speed-bar-fill-a"
                      style={{ transform: `scaleX(${scaleA})` }}
                    />
                  </div>
                </div>
                <span className="pl-speed-bar-time">
                  {formatSeconds(session.variantA.elapsedMs)}
                </span>
              </div>

              <div className="pl-speed-bar-row" data-variant="B">
                <span className="pl-speed-bar-label">Version B</span>
                <div className="pl-speed-bar-track">
                  {withinNoiseFloor && (
                    <span
                      className="pl-noise-floor-band"
                      aria-hidden="true"
                      style={{
                        transform: `scaleX(${noiseFloorRatio})`,
                      }}
                    />
                  )}
                  <div
                    key={`${session.sessionId}-speed-B`}
                    className="pl-speed-bar-reveal pl-speed-bar-reveal-delay"
                  >
                    <div
                      className="pl-speed-bar-fill pl-speed-bar-fill-b"
                      style={{ transform: `scaleX(${scaleB})` }}
                    />
                  </div>
                </div>
                <span className="pl-speed-bar-time">
                  {formatSeconds(session.variantB.elapsedMs)}
                </span>
              </div>

              <div className="pl-ruler-axis" aria-hidden="true">
                <span>0.00s</span>
                <span>{formatSeconds(maxElapsedMs / 2)}</span>
                <span>{formatSeconds(maxElapsedMs)}</span>
              </div>

              {withinNoiseFloor && (
                <p
                  className="pl-noise-floor-note"
                  data-testid="noise-floor-callout"
                >
                  Measured difference ({formatSeconds(absTimeDeltaMs)}) sits
                  within the 300 ms equivalence band — timing difference is
                  treated as inconclusive rather than a speed advantage.
                </p>
              )}
            </div>
          ) : (
            <div
              className="pl-speed-omitted-notice"
              data-testid="speed-comparison-omitted"
            >
              <p className="pl-speed-omitted-copy">
                Proportional speed comparison is withheld because abandoned runs
                stop before task completion and cannot be ranked against
                completed times.
              </p>
              <div className="pl-speed-omitted-raw">
                <span>
                  Version A: {formatSeconds(session.variantA.elapsedMs)} (
                  {session.variantA.status})
                </span>
                <span>
                  Version B: {formatSeconds(session.variantB.elapsedMs)} (
                  {session.variantB.status})
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Track 03: Incorrect Clicks (Decoy Control vs. Dead Surface) */}
        <div
          className="pl-matrix-track-block pl-error-breakdown"
          data-testid="error-breakdown-bars"
          aria-label="Incorrect click breakdown by control type"
        >
          <div className="pl-error-breakdown-header">
            <span className="pl-matrix-track-title">
              <span className="pl-inline-index">03</span>Error Attribution
              Breakdown
            </span>
            <div className="pl-error-legend" aria-hidden="true">
              <span className="pl-error-legend-item">
                <span className="pl-error-swatch pl-error-swatch-decoy" />
                Decoy Control
              </span>
              <span className="pl-error-legend-item">
                <span className="pl-error-swatch pl-error-swatch-dead" />
                Dead Surface
              </span>
            </div>
          </div>

          {(
            [
              {
                variantId: 'A' as const,
                run: session.variantA,
                counts: countsA,
              },
              {
                variantId: 'B' as const,
                run: session.variantB,
                counts: countsB,
              },
            ] as const
          ).map(({ variantId, run, counts }, rowIdx) => {
            const decoyPct = Number(
              ((counts.decoy / maxErrorCount) * 100).toFixed(2),
            );
            const deadPct = Number(
              ((counts.deadSurface / maxErrorCount) * 100).toFixed(2),
            );
            const metaText =
              run.incorrectClickCount === 0
                ? '0 Errors'
                : `${counts.decoy} Decoy · ${counts.deadSurface} Dead Surface`;
            return (
              <div
                key={variantId}
                className="pl-error-bar-row"
                data-variant={variantId}
              >
                <span className="pl-speed-bar-label">Version {variantId}</span>
                <div className="pl-error-bar-track">
                  {run.incorrectClickCount > 0 && (
                    <div
                      key={`${session.sessionId}-err-${variantId}`}
                      className={`pl-speed-bar-reveal ${
                        rowIdx === 1 ? 'pl-speed-bar-reveal-delay' : ''
                      } pl-error-stack`}
                    >
                      {counts.decoy > 0 && (
                        <span
                          className="pl-error-seg pl-error-seg-decoy"
                          style={{ width: `${decoyPct}%` }}
                        />
                      )}
                      {counts.deadSurface > 0 && (
                        <span
                          className="pl-error-seg pl-error-seg-dead"
                          style={{ width: `${deadPct}%` }}
                        />
                      )}
                    </div>
                  )}
                </div>
                <span className="pl-error-bar-meta">{metaText}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Honest Uncertainty & Calibration Footnote */}
      <div className="pl-comparison-uncertainty-strip">
        <span>{sampleContextText}</span>
        <span className="pl-comparison-uncertainty-meta">
          Equivalence threshold: 300 ms · Order: Sequence{' '}
          {session.presentationOrder}
        </span>
      </div>
    </section>
  );
}
