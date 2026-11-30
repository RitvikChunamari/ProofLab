import { useReducer, useRef, useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import type { IncorrectClickEvent, InputMethod } from '../../src/domain/types';
import {
  createInitialExperimentState,
  experimentReducer,
  type ExperimentPhase,
} from '../../src/runner/experimentMachine';
import { LabHeader } from '../../src/components/LabHeader';
import { OverviewScreen } from '../../src/components/OverviewScreen';
import { BriefingScreen } from '../../src/components/BriefingScreen';
import { RunnerHud } from '../../src/components/RunnerHud';
import { AbandonDialog } from '../../src/components/AbandonDialog';
import { IntermissionScreen } from '../../src/components/IntermissionScreen';

interface HarnessProps {
  priorSessionCount?: number;
  queryOrder?: string | null;
}

function RunnerTestHarness({
  priorSessionCount = 0,
  queryOrder = null,
}: HarnessProps) {
  const [state, dispatch] = useReducer(
    experimentReducer,
    undefined,
    createInitialExperimentState,
  );
  const [reducedMotion, setReducedMotion] = useState(false);
  const abandonButtonRef = useRef<HTMLButtonElement | null>(null);
  const clockRef = useRef(1000);
  const idCounterRef = useRef(0);

  function nextTimestamp() {
    clockRef.current += 500;
    return {
      nowMs: clockRef.current,
      nowIso: new Date(clockRef.current).toISOString(),
    };
  }

  function handleBeginStage() {
    const { nowMs, nowIso } = nextTimestamp();
    dispatch({ type: 'BEGIN_STAGE', nowMs, nowIso });
  }

  function handlePrimaryGoalActivated(inputMethod: InputMethod) {
    const { nowMs, nowIso } = nextTimestamp();
    dispatch({ type: 'COMPLETE_STAGE', nowMs, nowIso, inputMethod });
  }

  function handleIncorrectClick(
    event: Omit<IncorrectClickEvent, 'id' | 'timestampOffsetMs'>,
  ) {
    idCounterRef.current += 1;
    const { nowMs } = nextTimestamp();
    dispatch({
      type: 'RECORD_INCORRECT_CLICK',
      id: `click-${idCounterRef.current}`,
      nowMs,
      ...event,
    });
  }

  function handleOpenAbandon() {
    const { nowMs } = nextTimestamp();
    dispatch({ type: 'OPEN_ABANDON_DIALOG', nowMs });
  }

  function handleConfirmAbandon() {
    const { nowMs, nowIso } = nextTimestamp();
    dispatch({ type: 'CONFIRM_ABANDON', nowMs, nowIso });
  }

  function isRunnerPhase(
    phase: ExperimentPhase,
  ): phase is
    | 'stage_1_ready'
    | 'stage_1_running'
    | 'stage_2_ready'
    | 'stage_2_running' {
    return (
      phase === 'stage_1_ready' ||
      phase === 'stage_1_running' ||
      phase === 'stage_2_ready' ||
      phase === 'stage_2_running'
    );
  }

  return (
    <div data-reduced-motion={reducedMotion ? 'true' : 'false'}>
      <LabHeader
        phase={state.phase}
        sessionCount={priorSessionCount}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion((prev) => !prev)}
        onViewResults={() => dispatch({ type: 'VIEW_RESULTS' })}
      />

      {state.phase === 'idle' && (
        <OverviewScreen
          sessionCount={priorSessionCount}
          onStartExperiment={() => dispatch({ type: 'START_STUDY' })}
          onInspectResults={() => dispatch({ type: 'VIEW_RESULTS' })}
        />
      )}

      {state.phase === 'briefing' && (
        <BriefingScreen
          onContinue={() =>
            dispatch({
              type: 'ACCEPT_BRIEFING',
              priorSessionCount,
              queryOrder,
              sessionId: 'test-session-1',
            })
          }
        />
      )}

      {isRunnerPhase(state.phase) && state.stageDraft && (
        <RunnerHud
          phase={state.phase}
          stageDraft={state.stageDraft}
          isSubmitting={state.isSubmitting}
          abandonDialogOpen={state.abandonDialogOpen}
          abandonButtonRef={abandonButtonRef}
          onBeginStage={handleBeginStage}
          onPrimaryGoalActivated={handlePrimaryGoalActivated}
          onIncorrectClick={handleIncorrectClick}
          onOpenAbandonDialog={handleOpenAbandon}
        />
      )}

      {state.abandonDialogOpen && state.stageDraft && (
        <AbandonDialog
          isOpen={state.abandonDialogOpen}
          blindedLabel={state.stageDraft.blindedLabel}
          returnFocusRef={abandonButtonRef}
          onCancel={() => dispatch({ type: 'CANCEL_ABANDON_DIALOG' })}
          onConfirm={handleConfirmAbandon}
        />
      )}

      {state.phase === 'intermission' && (
        <IntermissionScreen
          stage1Status={state.stage1Result?.status}
          onProceedToStage2={() => dispatch({ type: 'PROCEED_TO_STAGE_2' })}
        />
      )}

      {state.phase === 'completed_review' && (
        <section data-testid="completed-review">
          <h1>Results Ready</h1>
          <pre data-testid="session-json">
            {JSON.stringify(state.completedSession)}
          </pre>
        </section>
      )}
    </div>
  );
}

function assertNoUnblindedLabelsInHudChrome() {
  const hudChrome = document.body.cloneNode(true) as HTMLElement;
  const stageEl = hudChrome.querySelector('[data-testid="specimen-stage"]');
  stageEl?.remove();
  const text = hudChrome.textContent ?? '';
  expect(text).not.toMatch(/Aura Brew/i);
  expect(text).not.toMatch(/Vespera Index/i);
  expect(text).not.toMatch(/Variant A/i);
  expect(text).not.toMatch(/Variant B/i);
}

describe('RunnerFlow components', () => {
  it('renders OverviewScreen and LabHeader disclosures, motion toggle, and disables Results during active running stage', async () => {
    const user = userEvent.setup();
    render(<RunnerTestHarness priorSessionCount={2} />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByText('Website Usability Lab')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Pretty isn't always easy to use\. ProofLab — See if a website actually works for real people/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ProofLab measures real completion time and real wrong clicks/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Everything stays in your browser — zero accounts, zero ads, and zero tracking/i,
      ),
    ).toBeInTheDocument();

    const motionBtn = screen.getByRole('button', { name: /reduce motion/i });
    expect(motionBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(motionBtn);
    expect(motionBtn).toHaveAttribute('aria-pressed', 'true');

    const headerResultsBtn = screen.getByRole('button', {
      name: 'Results (2)',
    });
    expect(headerResultsBtn).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'See Results (2)' }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 01' }),
    );
    expect(
      screen.getByRole('button', { name: 'Results (2)' }),
    ).toBeEnabled();

    await user.click(
      screen.getByRole('button', { name: 'Start Interface 01' }),
    );
    expect(
      screen.getByRole('button', { name: 'Results (2)' }),
    ).toBeDisabled();
  });

  it('keeps prompts identical and variants blinded across Briefing, Stage 1, Intermission, and Stage 2', async () => {
    const user = userEvent.setup();
    render(<RunnerTestHarness priorSessionCount={0} />);

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );

    // Briefing
    expect(screen.getByText(VESPERA_STUDY.taskPrompt)).toBeInTheDocument();
    assertNoUnblindedLabelsInHudChrome();

    // Stage 1 Ready -> Running
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 01' }),
    );
    expect(screen.getByText('Interface 01')).toBeInTheDocument();
    expect(screen.getByText(VESPERA_STUDY.taskPrompt)).toBeInTheDocument();
    assertNoUnblindedLabelsInHudChrome();

    await user.click(
      screen.getByRole('button', { name: 'Start Interface 01' }),
    );
    expect(
      screen.getByText('Timer running quietly'),
    ).toBeInTheDocument();
    expect(screen.getByText(VESPERA_STUDY.taskPrompt)).toBeInTheDocument();
    assertNoUnblindedLabelsInHudChrome();

    // Log a decoy click and assert polite live announcement
    const stage1 = screen.getByTestId('specimen-stage');
    const distractor = stage1.querySelector('[data-prooflab-distractor]');
    expect(distractor).not.toBeNull();
    await user.click(distractor!);
    expect(
      document.querySelector('[aria-live="polite"]')?.textContent ?? '',
    ).toMatch(/recorded|logged/i);

    // Rapid double-click primary goal advances cleanly to Intermission
    const primaryGoal1 = stage1.querySelector(
      '[data-prooflab-target="primary-goal"]',
    ) as HTMLElement;
    expect(primaryGoal1).not.toBeNull();
    await user.dblClick(primaryGoal1);

    // Intermission
    expect(screen.getByText(/Interface 01 recorded/i)).toBeInTheDocument();
    expect(screen.getByText(VESPERA_STUDY.taskPrompt)).toBeInTheDocument();
    assertNoUnblindedLabelsInHudChrome();

    // Stage 2 Ready -> Running -> Complete
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 02' }),
    );
    expect(screen.getByText('Interface 02')).toBeInTheDocument();
    expect(screen.getByText(VESPERA_STUDY.taskPrompt)).toBeInTheDocument();
    assertNoUnblindedLabelsInHudChrome();

    await user.click(
      screen.getByRole('button', { name: 'Start Interface 02' }),
    );
    assertNoUnblindedLabelsInHudChrome();

    const stage2 = screen.getByTestId('specimen-stage');
    const primaryGoal2 = stage2.querySelector(
      '[data-prooflab-target="primary-goal"]',
    ) as HTMLElement;
    await user.click(primaryGoal2);

    const session = JSON.parse(
      screen.getByTestId('session-json').textContent ?? '{}',
    );
    expect(session.presentationOrder).toBe('AB');
    expect(session.variantA.status).toBe('completed');
    expect(session.variantA.incorrectClickCount).toBe(1);
    expect(session.variantB.status).toBe('completed');
    expect(session.variantB.completionInputMethod).toBe('pointer');
  });

  it('supports keyboard-only two-stage completion with inputMethod="keyboard"', async () => {
    const user = userEvent.setup();
    render(<RunnerTestHarness priorSessionCount={1} />);

    // Overview -> Briefing
    screen.getByRole('button', { name: 'Try the 2-minute test' }).focus();
    await user.keyboard('{Enter}');

    // Briefing -> Stage 1 Ready
    screen.getByRole('button', { name: 'Continue to Interface 01' }).focus();
    await user.keyboard('{Enter}');

    // Stage 1 Ready -> Running
    screen.getByRole('button', { name: 'Start Interface 01' }).focus();
    await user.keyboard('{Enter}');

    // Tab until primary goal inside specimen-stage receives focus, then press Enter
    const stage1 = screen.getByTestId('specimen-stage');
    const primary1 = stage1.querySelector(
      '[data-prooflab-target="primary-goal"]',
    ) as HTMLElement;
    let reachedStage1Goal = false;
    for (let i = 0; i < 30; i += 1) {
      await user.tab();
      if (document.activeElement === primary1) {
        reachedStage1Goal = true;
        break;
      }
    }
    expect(reachedStage1Goal).toBe(true);
    await user.keyboard('{Enter}');

    // Intermission -> Stage 2 Ready -> Running
    screen.getByRole('button', { name: 'Continue to Interface 02' }).focus();
    await user.keyboard('{Enter}');
    screen.getByRole('button', { name: 'Start Interface 02' }).focus();
    await user.keyboard('{Enter}');

    const stage2 = screen.getByTestId('specimen-stage');
    const primary2 = stage2.querySelector(
      '[data-prooflab-target="primary-goal"]',
    ) as HTMLElement;
    let reachedStage2Goal = false;
    for (let i = 0; i < 30; i += 1) {
      await user.tab();
      if (document.activeElement === primary2) {
        reachedStage2Goal = true;
        break;
      }
    }
    expect(reachedStage2Goal).toBe(true);
    await user.keyboard('{Enter}');

    const session = JSON.parse(
      screen.getByTestId('session-json').textContent ?? '{}',
    );
    expect(session.presentationOrder).toBe('BA');
    expect(session.variantB.completionInputMethod).toBe('keyboard');
    expect(session.variantA.completionInputMethod).toBe('keyboard');
  });

  it('enforces AbandonDialog focus trap, Escape focus restoration, and preserves prior errors on confirm', async () => {
    const user = userEvent.setup();
    render(<RunnerTestHarness priorSessionCount={0} />);

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 01' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Start Interface 01' }),
    );

    // Record 2 incorrect clicks before abandoning
    const stage1 = screen.getByTestId('specimen-stage');
    const distractor = stage1.querySelector('[data-prooflab-distractor]');
    await user.click(distractor!);
    await user.click(distractor!);

    const abandonBtn = screen.getByRole('button', { name: 'Skip this website' });
    await user.click(abandonBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const heading = within(dialog).getByRole('heading', {
      name: 'Skip this website?',
    });
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);

    const resumeBtn = within(dialog).getByRole('button', {
      name: 'Keep trying',
    });
    const confirmBtn = within(dialog).getByRole('button', {
      name: 'Yes, skip it',
    });

    // Initial focus moves to Keep trying
    expect(resumeBtn).toHaveFocus();

    // Tab wraps between Keep trying and Yes, skip it
    await user.tab();
    expect(confirmBtn).toHaveFocus();
    await user.tab();
    expect(resumeBtn).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();

    // Escape closes dialog and restores focus to Skip this website button
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Skip this website' }),
    ).toHaveFocus();

    // Clicking Keep trying also closes dialog and restores focus to Skip this website button
    await user.click(screen.getByRole('button', { name: 'Skip this website' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Keep trying',
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Skip this website' }),
    ).toHaveFocus();

    // Re-open and confirm abandonment
    await user.click(screen.getByRole('button', { name: 'Skip this website' }));
    await user.click(
      screen.getByRole('button', { name: 'Yes, skip it' }),
    );

    expect(screen.getByText(/Interface 01 recorded/i)).toBeInTheDocument();

    // Finish Stage 2 to inspect persisted Stage 1 abandoned run
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 02' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Start Interface 02' }),
    );
    const stage2 = screen.getByTestId('specimen-stage');
    const primary2 = stage2.querySelector(
      '[data-prooflab-target="primary-goal"]',
    ) as HTMLElement;
    await user.click(primary2);

    const session = JSON.parse(
      screen.getByTestId('session-json').textContent ?? '{}',
    );
    expect(session.variantA.status).toBe('abandoned');
    expect(session.variantA.succeeded).toBe(false);
    expect(session.variantA.completionInputMethod).toBeNull();
    expect(session.variantA.incorrectClickCount).toBe(2);
    expect(session.variantB.status).toBe('completed');
  });

  it('toggles mobile task summary bar in RunnerHud cleanly and announces dead-surface clicks without leaking variant names', async () => {
    const user = userEvent.setup();
    render(<RunnerTestHarness priorSessionCount={1} />);

    await user.click(
      screen.getByRole('button', { name: 'Try the 2-minute test' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Continue to Interface 01' }),
    );

    const toggleBtn = screen.getByTestId('hud-task-toggle');
    const promptEl = screen.getByTestId('hud-task-prompt');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(promptEl).toHaveAttribute('data-collapsed', 'false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(promptEl).toHaveAttribute('data-collapsed', 'true');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(promptEl).toHaveAttribute('data-collapsed', 'false');

    await user.click(
      screen.getByRole('button', { name: 'Start Interface 01' }),
    );
    assertNoUnblindedLabelsInHudChrome();

    const stage1 = screen.getByTestId('specimen-stage');
    const surface = stage1.querySelector('[data-prooflab-surface]');
    if (surface) {
      await user.click(surface);
      const liveText =
        document.querySelector('[aria-live="polite"]')?.textContent ?? '';
      expect(liveText).toMatch(/non-interactive surface/i);
      expect(liveText).not.toMatch(/Aura Brew|Vespera Index|Variant A|Variant B/i);
    }
  });
});
