import { useEffect, useRef } from 'react';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import type { TaskStatus } from '../domain/types';
import { ProtocolProgress } from './ProtocolProgress';
import '../styles/runner.css';

export interface IntermissionScreenProps {
  stage1Status?: TaskStatus;
  showProgress?: boolean;
  onProceedToStage2: () => void;
}

/**
 * Calm untimed Swiss intermission confirming Stage 1 recording and preserving blinding
 * before transitioning cleanly to Interface 02.
 */
export function IntermissionScreen({
  stage1Status,
  showProgress = true,
  onProceedToStage2,
}: IntermissionScreenProps) {
  const isAbandoned = stage1Status === 'abandoned';
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      className={`pl-instrument-sheet ${showProgress ? '' : 'pl-instrument-sheet-joined'}`}
      aria-labelledby="pl-intermission-heading"
    >
      {showProgress && (
        <ProtocolProgress step={3} label="Short Break" />
      )}

      <div className="pl-intermission-sheet-body">
        <div className="pl-intermission-title-row">
          <h1
            ref={headingRef}
            tabIndex={-1}
            id="pl-intermission-heading"
            className="pl-screen-title"
          >
            Interface 01 recorded
          </h1>
          <span
            data-testid="intermission-status-badge"
            role="status"
            aria-live="polite"
            className={`pl-badge ${
              isAbandoned ? 'pl-badge-warning' : 'pl-badge-success'
            } pl-intermission-status-badge`}
          >
            {isAbandoned ? (
              <svg
                className="pl-status-svg"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M5 11L11 5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg
                className="pl-status-svg"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  className="pl-check-path"
                  d="M5 8.2L7.1 10.3L11.2 5.8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <span>
              {isAbandoned ? 'Skipped' : 'Saved'}
            </span>
          </span>
        </div>

        <p className="pl-lead">
          {isAbandoned
            ? 'Interface 01 was marked as skipped. The timer is paused — take a breath before trying Interface 02.'
            : 'Nice work — Interface 01 is saved. The timer is paused while you take a quick breather before trying Interface 02.'}
        </p>

        <div className="pl-task-prompt-box" data-testid="intermission-prompt">
          <p className="pl-task-prompt-label">Same goal for Interface 02</p>
          <p className="pl-task-prompt-text">{VESPERA_STUDY.taskPrompt}</p>
        </div>

        <div className="pl-cta-row">
          <button
            type="button"
            className="pl-btn pl-btn-primary pl-btn-hero"
            onClick={onProceedToStage2}
          >
            <span>Continue to Interface 02</span>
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
        </div>
      </div>
    </section>
  );
}
