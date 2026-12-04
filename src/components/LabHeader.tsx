import type { ExperimentPhase } from '../runner/experimentMachine';
import '../styles/runner.css';

export interface LabHeaderProps {
  phase: ExperimentPhase;
  sessionCount: number;
  reducedMotion: boolean;
  isPresentationOpen?: boolean;
  isAuditsOpen?: boolean;
  isInert?: boolean;
  onToggleReducedMotion: () => void;
  onViewResults: () => void;
  onReturnOverview?: () => void;
  onViewPresentation?: () => void;
  onViewAudits?: () => void;
}

/**
 * Persistent Swiss-editorial laboratory banner with clickable overview navigation,
 * study presentation toggle, automated audits route, reduced-motion control, and guarded results link.
 */
export function LabHeader({
  phase,
  sessionCount,
  reducedMotion,
  isPresentationOpen = false,
  isAuditsOpen = false,
  isInert = false,
  onToggleReducedMotion,
  onViewResults,
  onReturnOverview,
  onViewPresentation,
  onViewAudits,
}: LabHeaderProps) {
  const isTaskRunning =
    phase === 'stage_1_running' || phase === 'stage_2_running';
  const isInProtocol = phase !== 'idle' && phase !== 'completed_review';

  return (
    <header
      role="banner"
      className="pl-lab-header"
      inert={isInert || undefined}
      aria-hidden={isInert || undefined}
    >
      <div className="pl-lab-header-inner">
        <div className="pl-lab-brand-group">
          {onReturnOverview ? (
            <button
              type="button"
              className="pl-lab-brand-btn"
              disabled={isTaskRunning}
              aria-disabled={isTaskRunning || undefined}
              aria-current={
                phase === 'idle' && !isPresentationOpen && !isAuditsOpen
                  ? 'page'
                  : undefined
              }
              onClick={onReturnOverview}
            >
              <svg
                className="pl-lab-mark"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <rect
                  x="1.25"
                  y="1.25"
                  width="13.5"
                  height="13.5"
                  rx="2.5"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <line
                  x1="8"
                  y1="1.5"
                  x2="8"
                  y2="14.5"
                  stroke="currentColor"
                  strokeWidth="1"
                />
                <circle cx="11.25" cy="5" r="1.75" className="pl-lab-mark-dot" />
              </svg>
              <span>ProofLab</span>
            </button>
          ) : (
            <span className="pl-lab-brand">ProofLab</span>
          )}
          <span className="pl-lab-index pl-sr-only">Website Usability Lab</span>
        </div>

        <div
          className={`pl-lab-actions ${onViewAudits ? 'pl-lab-actions-quad' : ''}`.trim()}
        >
        {onViewPresentation && (
          <button
            type="button"
            className={`pl-btn pl-btn-ghost ${isPresentationOpen && !isAuditsOpen ? 'pl-nav-active' : ''}`}
            disabled={isInProtocol}
            aria-disabled={isInProtocol || undefined}
            aria-current={isPresentationOpen && !isAuditsOpen ? 'page' : undefined}
            onClick={onViewPresentation}
          >
            How It Works
          </button>
        )}

        {onViewAudits && (
          <button
            type="button"
            className={`pl-btn pl-btn-ghost pl-audits-nav-btn ${
              isAuditsOpen ? 'pl-nav-active' : ''
            }`}
            disabled={isTaskRunning}
            aria-disabled={isTaskRunning || undefined}
            aria-current={isAuditsOpen ? 'page' : undefined}
            onClick={onViewAudits}
          >
            Site Audits
          </button>
        )}

        <button
          type="button"
          className="pl-btn pl-btn-ghost pl-motion-toggle"
          aria-pressed={reducedMotion}
          onClick={onToggleReducedMotion}
        >
          Reduce motion
        </button>

        <button
          type="button"
          className={`pl-btn pl-btn-ghost pl-results-nav-btn ${
            phase === 'completed_review' && !isPresentationOpen && !isAuditsOpen
              ? 'pl-nav-active'
              : ''
          }`}
          disabled={isTaskRunning}
          aria-disabled={isTaskRunning || undefined}
          aria-current={
            phase === 'completed_review' && !isPresentationOpen && !isAuditsOpen
              ? 'page'
              : undefined
          }
          onClick={onViewResults}
        >
          Results ({sessionCount})
        </button>
        </div>
      </div>
    </header>
  );
}
