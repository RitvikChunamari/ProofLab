import { useEffect, useRef, useState, type RefObject } from 'react';
import { VESPERA_STUDY } from '../domain/studyDefinition';
import type { IncorrectClickEvent, InputMethod } from '../domain/types';
import type { StageDraft } from '../runner/experimentMachine';
import { SpecimenStage } from '../specimens/SpecimenStage';
import { ProtocolProgress } from './ProtocolProgress';
import '../styles/runner.css';

export interface RunnerHudProps {
  phase:
    | 'stage_1_ready'
    | 'stage_1_running'
    | 'stage_2_ready'
    | 'stage_2_running';
  stageDraft: StageDraft;
  isSubmitting?: boolean;
  showProgress?: boolean;
  abandonDialogOpen: boolean;
  abandonButtonRef: RefObject<HTMLButtonElement | null>;
  onBeginStage: () => void;
  onPrimaryGoalActivated: (method: InputMethod) => void;
  onIncorrectClick: (
    event: Omit<IncorrectClickEvent, 'id' | 'timestampOffsetMs'>,
  ) => void;
  onOpenAbandonDialog: () => void;
}

/**
 * Austere neutral Swiss experiment HUD governing ready/running phases, verbatim task instruction,
 * silent recording status, accessible live feedback, and an isolated motionless specimen perimeter.
 */
export function RunnerHud({
  phase,
  stageDraft,
  isSubmitting = false,
  showProgress = true,
  abandonDialogOpen,
  abandonButtonRef,
  onBeginStage,
  onPrimaryGoalActivated,
  onIncorrectClick,
  onOpenAbandonDialog,
}: RunnerHudProps) {
  const [isPromptExpanded, setIsPromptExpanded] = useState(true);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stageFrameRef = useRef<HTMLDivElement>(null);
  const isRunning =
    phase === 'stage_1_running' || phase === 'stage_2_running';
  const stageNumber = stageDraft.blindedLabel === 'Interface 01' ? 1 : 2;
  const latestIncorrectClick =
    stageDraft.incorrectClicks[stageDraft.incorrectClicks.length - 1] ?? null;

  useEffect(() => {
    if (isRunning) {
      stageFrameRef.current?.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [isRunning, stageDraft.blindedLabel]);

  return (
    <section
      className={`pl-runner-hud ${showProgress ? '' : 'pl-runner-hud-joined'}`}
      data-stage-active={isRunning ? 'true' : 'false'}
      aria-labelledby="pl-runner-stage-heading"
    >
      <div className="pl-hud-bar">
        {showProgress && (
          <ProtocolProgress
            step={stageNumber === 1 ? 2 : 4}
            label={`${stageDraft.blindedLabel} (${isRunning ? 'Active Task' : 'Ready Gate'})`}
          />
        )}
        <div className="pl-hud-top-row">
          <div className="pl-hud-stage-identity">
            <span className="pl-hud-stage-badge">Website {stageNumber} of 2</span>
            <h1
              ref={headingRef}
              tabIndex={-1}
              id="pl-runner-stage-heading"
              className="pl-hud-stage-title"
            >
              {stageDraft.blindedLabel}
            </h1>
          </div>

          {isRunning ? (
            <div className="pl-hud-controls">
              <span className="pl-hud-status-quiet">
                <svg
                  className="pl-hud-clock-icon"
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
                    d="M8 4.8V8.2L10.3 9.6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Timer running quietly</span>
              </span>
              <button
                ref={abandonButtonRef}
                type="button"
                className="pl-btn pl-btn-secondary"
                disabled={isSubmitting}
                aria-busy={isSubmitting || undefined}
                onClick={onOpenAbandonDialog}
              >
                Skip this website
              </button>
            </div>
          ) : (
            <span className="pl-hud-status-ready">
              Timer paused until you click Start
            </span>
          )}
        </div>

        <div className="pl-hud-task-section">
          <div className="pl-hud-task-header">
            <span className="pl-cell-label">Your Goal</span>
            <button
              type="button"
              className="pl-btn pl-btn-ghost pl-hud-task-toggle"
              data-testid="hud-task-toggle"
              aria-expanded={isPromptExpanded}
              onClick={() => setIsPromptExpanded((prev) => !prev)}
            >
              {isPromptExpanded ? 'Hide goal' : 'Show goal'}
            </button>
          </div>
          <p
            className="pl-hud-task-prompt"
            data-testid="hud-task-prompt"
            data-collapsed={isPromptExpanded ? 'false' : 'true'}
          >
            {VESPERA_STUDY.taskPrompt}
          </p>
        </div>
      </div>

      {isRunning ? (
        <>
          <div className="pl-sr-only" aria-live="polite" aria-atomic="true">
            {latestIncorrectClick
              ? `Recorded ${
                  latestIncorrectClick.category === 'decoy'
                    ? 'competing control'
                    : 'non-interactive surface'
                } interaction (${stageDraft.incorrectClicks.length} total). Task remains active.`
              : ''}
          </div>

          <div
            ref={stageFrameRef}
            tabIndex={-1}
            aria-label={`${stageDraft.blindedLabel} interactive specimen`}
            className="pl-stage-frame"
          >
            <SpecimenStage
              variantId={stageDraft.variantId}
              isActive={!abandonDialogOpen && !isSubmitting}
              isSubmitting={isSubmitting}
              onPrimaryGoalActivated={onPrimaryGoalActivated}
              onIncorrectClick={onIncorrectClick}
            />
          </div>
        </>
      ) : (
        <div className="pl-ready-gate">
          <div className="pl-ready-gate-copy">
            <p className="pl-ready-gate-title">Ready when you are</p>
            <p className="pl-cell-copy">
              Take a quick look at your goal above. The timer only starts when
              you open {stageDraft.blindedLabel}.
            </p>
          </div>
          <button
            type="button"
            className="pl-btn pl-btn-primary pl-btn-hero"
            onClick={onBeginStage}
          >
            <span>Start {stageDraft.blindedLabel}</span>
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
      )}
    </section>
  );
}
