import { useEffect, useRef } from 'react';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import { ProtocolProgress } from './ProtocolProgress';
import '../styles/runner.css';

export interface BriefingScreenProps {
  showProgress?: boolean;
  onContinue: () => void;
}

/**
 * Calm, unboxed Swiss pre-task briefing presenting the verbatim shared task prompt
 * and two-stage blinded protocol before any timer starts.
 */
export function BriefingScreen({
  showProgress = true,
  onContinue,
}: BriefingScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      className={`pl-instrument-sheet ${showProgress ? '' : 'pl-instrument-sheet-joined'}`}
      aria-labelledby="pl-briefing-heading"
    >
      {showProgress && <ProtocolProgress step={1} label="Your Goal" />}

      <div className="pl-briefing-grid">
        <div className="pl-briefing-main">
          <h1
            ref={headingRef}
            tabIndex={-1}
            id="pl-briefing-heading"
            className="pl-screen-title"
          >
            Your simple goal
          </h1>

          <p className="pl-lead">
            You&apos;ll complete the exact same coffee order on two mystery
            websites: Interface 01 first, then Interface 02. We hide their names
            until the end so you can compare them fairly.
          </p>

          <div className="pl-task-prompt-box" data-testid="task-prompt">
            <p className="pl-task-prompt-label">What to do</p>
            <p className="pl-task-prompt-text">{VESPERA_STUDY.taskPrompt}</p>
          </div>

          <div className="pl-cta-row">
            <button
              type="button"
              className="pl-btn pl-btn-primary pl-btn-hero"
              onClick={onContinue}
            >
              <span>Continue to Interface 01</span>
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

        <aside
          className="pl-briefing-protocol-rail"
          aria-label="Quick test tips"
        >
          <h2 className="pl-rail-section-title">Good to know</h2>
          <ol className="pl-protocol-list">
            <li>
              <span className="pl-protocol-rule-num" aria-hidden="true">
                01
              </span>
              <span>
                The timer only starts after you click the Start button on the
                next screen.
              </span>
            </li>
            <li>
              <span className="pl-protocol-rule-num" aria-hidden="true">
                02
              </span>
              <span>
                There is an untimed break between Interface 01 and Interface 02
                so you never feel rushed.
              </span>
            </li>
            <li>
              <span className="pl-protocol-rule-num" aria-hidden="true">
                03
              </span>
              <span>
                If a website feels confusing and you get stuck, you can skip it
                and move right on.
              </span>
            </li>
          </ol>
        </aside>
      </div>
    </section>
  );
}
