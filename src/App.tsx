import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type {
  ExperimentSession,
  ParticipantOpinion,
  StorageHealthStatus,
} from './domain/types';
import {
  createInitialExperimentState,
  experimentReducer,
  type ExperimentPhase,
  type ExperimentState,
} from './runner/experimentMachine';
import { createBrowserSessionStore } from './storage/sessionStore';
import {
  getSharedCollectionStatus,
  submitSessionToSharedBackend,
  type SharedSubmissionResult,
} from './storage/sharedBackendAdapter';
import { LabHeader } from './components/LabHeader';
import { StorageBanner } from './components/StorageBanner';
import { OverviewScreen } from './components/OverviewScreen';
import { PresentationScreen } from './components/PresentationScreen';
import { BriefingScreen } from './components/BriefingScreen';
import { ProtocolProgress } from './components/ProtocolProgress';
import { RunnerHud } from './components/RunnerHud';
import { AbandonDialog } from './components/AbandonDialog';
import { IntermissionScreen } from './components/IntermissionScreen';
import { ResultsDashboard } from './components/ResultsDashboard';
import { AuditDashboard } from './components/AuditDashboard';
import { ClickTestRunner } from './components/ClickTestRunner';

function createUniqueId(prefix: string): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readInitialReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function readQueryOrder(): string | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    return new URLSearchParams(window.location.search).get('order');
  } catch {
    return null;
  }
}

function readInitialPresentationOpen(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (
        window.location.pathname === '/presentation' ||
        params.get('view') === 'presentation'
      );
    }
  } catch {
    return false;
  }
  return false;
}

function readInitialAuditsOpen(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (
        window.location.pathname === '/audits' ||
        params.get('view') === 'audits'
      );
    }
  } catch {
    return false;
  }
  return false;
}

function readInitialClickTestOpen(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (
        window.location.pathname === '/click-test' ||
        params.get('view') === 'click-test'
      );
    }
  } catch {
    return false;
  }
  return false;
}

function isRunningExperimentPhase(phase: ExperimentPhase): boolean {
  return phase === 'stage_1_running' || phase === 'stage_2_running';
}

function isInProtocolPhase(phase: ExperimentPhase): boolean {
  return phase !== 'idle' && phase !== 'completed_review';
}

function getProtocolStepMeta(
  phase: ExperimentPhase,
  blindedLabel?: 'Interface 01' | 'Interface 02',
): { step: 1 | 2 | 3 | 4; label: string } | null {
  switch (phase) {
    case 'briefing':
      return { step: 1, label: 'Task Briefing' };
    case 'stage_1_ready':
      return { step: 2, label: `${blindedLabel ?? 'Interface 01'} (Ready Gate)` };
    case 'stage_1_running':
      return { step: 2, label: `${blindedLabel ?? 'Interface 01'} (Active Task)` };
    case 'intermission':
      return { step: 3, label: 'Untimed Intermission' };
    case 'stage_2_ready':
      return { step: 4, label: `${blindedLabel ?? 'Interface 02'} (Ready Gate)` };
    case 'stage_2_running':
      return { step: 4, label: `${blindedLabel ?? 'Interface 02'} (Active Task)` };
    default:
      return null;
  }
}

function createBootExperimentState(): ExperimentState {
  const initial = createInitialExperimentState();
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (
        window.location.pathname === '/results' ||
        params.get('view') === 'results'
      ) {
        return { ...initial, phase: 'completed_review' };
      }
    }
  } catch {
    return initial;
  }
  return initial;
}

export function App(): React.JSX.Element {
  const store = useMemo(() => createBrowserSessionStore(), []);
  const initialRead = useMemo(() => store.readSessions(), [store]);

  const [sessions, setSessions] = useState<ExperimentSession[]>(
    initialRead.sessions,
  );
  const [storageStatus, setStorageStatus] = useState<StorageHealthStatus>(
    initialRead.status,
  );
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(readInitialReducedMotion);
  const [presentationOpen, setPresentationOpen] = useState(
    readInitialPresentationOpen,
  );
  const [auditsOpen, setAuditsOpen] = useState(readInitialAuditsOpen);
  const [clickTestOpen, setClickTestOpen] = useState(readInitialClickTestOpen);
  const [lastSharedSubmission, setLastSharedSubmission] =
    useState<SharedSubmissionResult | null>(null);

  const [state, dispatch] = useReducer(
    experimentReducer,
    undefined,
    createBootExperimentState,
  );

  const abandonButtonRef = useRef<HTMLButtonElement>(null);
  const savedSessionIdRef = useRef<string | null>(null);
  const handlingPopstateRef = useRef(false);

  const endpointUrl = import.meta.env.VITE_PROOFLAB_COLLECTION_ENDPOINT;
  const sharedCollectionStatus = useMemo(
    () => getSharedCollectionStatus(endpointUrl),
    [endpointUrl],
  );

  useEffect(() => {
    const completed = state.completedSession;
    if (!completed || savedSessionIdRef.current === completed.sessionId) {
      return;
    }

    savedSessionIdRef.current = completed.sessionId;
    const saved = store.saveSession(completed);
    setSessions(saved.sessions);
    setStorageStatus(saved.status);
    setBannerDismissed(false);

    if (sharedCollectionStatus.configured) {
      let active = true;
      void submitSessionToSharedBackend(completed, { endpointUrl }).then(
        (result) => {
          if (active) {
            setLastSharedSubmission(result);
          }
        },
      );
      return () => {
        active = false;
      };
    } else {
      setLastSharedSubmission({
        submitted: false,
        mode: 'local_only',
        reason: sharedCollectionStatus.summary,
      });
    }
  }, [
    state.completedSession,
    store,
    endpointUrl,
    sharedCollectionStatus.configured,
    sharedCollectionStatus.summary,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const targetPath = clickTestOpen
      ? '/click-test'
      : auditsOpen
        ? '/audits'
        : presentationOpen
          ? '/presentation'
          : state.phase === 'completed_review'
            ? '/results'
            : '/';

    if (handlingPopstateRef.current) {
      handlingPopstateRef.current = false;
      return;
    }

    if (window.location.pathname !== targetPath) {
      const targetUrl = `${targetPath}${window.location.search}${targetPath === '/click-test' ? window.location.hash : ''}`;
      window.history.pushState({}, '', targetUrl);
    }
  }, [state.phase, presentationOpen, auditsOpen, clickTestOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    function handlePopState() {
      if (isRunningExperimentPhase(state.phase)) {
        return;
      }
      handlingPopstateRef.current = true;
      const params = new URLSearchParams(window.location.search);
      const path = window.location.pathname;
      if (path === '/click-test' || params.get('view') === 'click-test') {
        setPresentationOpen(false);
        setAuditsOpen(false);
        setClickTestOpen(true);
      } else if (path === '/audits' || params.get('view') === 'audits') {
        setClickTestOpen(false);
        setPresentationOpen(false);
        setAuditsOpen(true);
      } else if (path === '/presentation' || params.get('view') === 'presentation') {
        if (!isInProtocolPhase(state.phase)) {
          setClickTestOpen(false);
          setAuditsOpen(false);
          setPresentationOpen(true);
        }
      } else if (path === '/results' || params.get('view') === 'results') {
        setClickTestOpen(false);
        setAuditsOpen(false);
        setPresentationOpen(false);
        dispatch({ type: 'VIEW_RESULTS' });
      } else {
        setClickTestOpen(false);
        setAuditsOpen(false);
        setPresentationOpen(false);
        dispatch({ type: 'RETURN_OVERVIEW' });
      }
    }

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [state.phase]);

  function handleStartExperiment() {
    setClickTestOpen(false);
    setAuditsOpen(false);
    setPresentationOpen(false);
    dispatch({ type: 'START_STUDY' });
  }

  function handleReturnOverview() {
    if (isRunningExperimentPhase(state.phase)) {
      return;
    }
    setClickTestOpen(false);
    setAuditsOpen(false);
    setPresentationOpen(false);
    dispatch({ type: 'RETURN_OVERVIEW' });
  }

  function handleViewPresentation() {
    if (isInProtocolPhase(state.phase)) {
      return;
    }
    setClickTestOpen(false);
    setAuditsOpen(false);
    setPresentationOpen(true);
  }

  function handleViewAudits() {
    if (isRunningExperimentPhase(state.phase)) {
      return;
    }
    setClickTestOpen(false);
    setPresentationOpen(false);
    setAuditsOpen(true);
  }

  function handleViewResults() {
    if (isRunningExperimentPhase(state.phase)) {
      return;
    }
    setClickTestOpen(false);
    setAuditsOpen(false);
    setPresentationOpen(false);
    dispatch({ type: 'VIEW_RESULTS' });
  }

  function handleSaveOpinion(sessionId: string, opinion: ParticipantOpinion) {
    const updated = store.updateSessionOpinion(sessionId, opinion);
    setSessions(updated.sessions);
    setStorageStatus(updated.status);
  }

  function handleAcceptBriefing() {
    dispatch({
      type: 'ACCEPT_BRIEFING',
      priorSessionCount: sessions.length,
      queryOrder: readQueryOrder(),
      sessionId: createUniqueId('exp'),
    });
  }

  function handleExportJson() {
    const json = store.exportSessionsJson(sessions);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'prooflab-results-v1.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleClearAll() {
    const cleared = store.clearAll();
    setSessions(cleared.sessions);
    setStorageStatus(cleared.status);
    setLastSharedSubmission(null);
    savedSessionIdRef.current = null;
  }

  function handleResetCorruptedStorage() {
    const cleared = store.clearAll();
    setSessions(cleared.sessions);
    setStorageStatus(cleared.status);
    setBannerDismissed(false);
  }

  const protocolStepMeta =
    !presentationOpen && !auditsOpen && !clickTestOpen
      ? getProtocolStepMeta(state.phase, state.stageDraft?.blindedLabel)
      : null;
  const abandonModalActive = Boolean(state.abandonDialogOpen && state.stageDraft);
  const isLandingOverview =
    !presentationOpen && !auditsOpen && !clickTestOpen && state.phase === 'idle';

  return (
    <div
      className="pl-app-shell"
      data-landing={isLandingOverview || undefined}
      data-reduce-motion={reducedMotion ? 'true' : 'false'}
    >
      <LabHeader
        phase={state.phase}
        sessionCount={sessions.length}
        reducedMotion={reducedMotion}
        isPresentationOpen={presentationOpen}
        isAuditsOpen={auditsOpen}
        isInert={abandonModalActive}
        onToggleReducedMotion={() => setReducedMotion((prev) => !prev)}
        onViewResults={handleViewResults}
        onReturnOverview={handleReturnOverview}
        onViewPresentation={handleViewPresentation}
        onViewAudits={handleViewAudits}
      />

      <main
        id="main-content"
        className={
          isLandingOverview
            ? 'pl-main-landing'
            : 'pl-container pl-main-content'
        }
        inert={abandonModalActive || undefined}
        aria-hidden={abandonModalActive || undefined}
      >
        {!auditsOpen && !clickTestOpen &&
          (isLandingOverview ? (
            <div className="pl-container">
              <StorageBanner
                status={storageStatus}
                dismissed={bannerDismissed}
                onResetStorage={handleResetCorruptedStorage}
                onDismiss={() => setBannerDismissed(true)}
              />
            </div>
          ) : (
            <StorageBanner
              status={storageStatus}
              dismissed={bannerDismissed}
              onResetStorage={handleResetCorruptedStorage}
              onDismiss={() => setBannerDismissed(true)}
            />
          ))}

        {protocolStepMeta && (
          <div className="pl-persistent-progress">
            <ProtocolProgress
              step={protocolStepMeta.step}
              label={protocolStepMeta.label}
            />
          </div>
        )}

        {clickTestOpen && (
          <ClickTestRunner
            onOpenAudits={handleViewAudits}
            onReturnOverview={handleReturnOverview}
          />
        )}

        {!clickTestOpen && auditsOpen && (
          <AuditDashboard
            onReturnOverview={handleReturnOverview}
            onViewHumanResults={handleViewResults}
          />
        )}

        {!clickTestOpen && !auditsOpen && presentationOpen && (
          <PresentationScreen
            sessionCount={sessions.length}
            onStartExperiment={handleStartExperiment}
            onReturnOverview={handleReturnOverview}
            onInspectResults={handleViewResults}
          />
        )}

        {isLandingOverview && (
          <OverviewScreen
            sessionCount={sessions.length}
            queryOrder={readQueryOrder()}
            reducedMotion={reducedMotion}
            sharedCollectionStatus={sharedCollectionStatus}
            onStartExperiment={handleStartExperiment}
            onInspectResults={handleViewResults}
            onInspectPresentation={handleViewPresentation}
            onInspectAudits={handleViewAudits}
          />
        )}

        {!clickTestOpen && !auditsOpen && !presentationOpen && state.phase === 'briefing' && (
          <BriefingScreen
            showProgress={false}
            onContinue={handleAcceptBriefing}
          />
        )}

        {!clickTestOpen && !auditsOpen &&
          !presentationOpen &&
          (state.phase === 'stage_1_ready' ||
            state.phase === 'stage_1_running' ||
            state.phase === 'stage_2_ready' ||
            state.phase === 'stage_2_running') &&
          state.stageDraft && (
            <RunnerHud
              phase={state.phase}
              stageDraft={state.stageDraft}
              isSubmitting={state.isSubmitting}
              showProgress={false}
              abandonDialogOpen={state.abandonDialogOpen}
              abandonButtonRef={abandonButtonRef}
              onBeginStage={() =>
                dispatch({
                  type: 'BEGIN_STAGE',
                  nowMs: performance.now(),
                  nowIso: new Date().toISOString(),
                })
              }
              onPrimaryGoalActivated={(inputMethod) =>
                dispatch({
                  type: 'COMPLETE_STAGE',
                  nowMs: performance.now(),
                  nowIso: new Date().toISOString(),
                  inputMethod,
                })
              }
              onIncorrectClick={(event) =>
                dispatch({
                  type: 'RECORD_INCORRECT_CLICK',
                  id: createUniqueId('err'),
                  nowMs: performance.now(),
                  ...event,
                })
              }
              onOpenAbandonDialog={() =>
                dispatch({
                  type: 'OPEN_ABANDON_DIALOG',
                  nowMs: performance.now(),
                })
              }
            />
          )}

        {!clickTestOpen && !auditsOpen && !presentationOpen && state.phase === 'intermission' && (
          <IntermissionScreen
            stage1Status={state.stage1Result?.status}
            showProgress={false}
            onProceedToStage2={() => dispatch({ type: 'PROCEED_TO_STAGE_2' })}
          />
        )}

        {!clickTestOpen && !auditsOpen &&
          !presentationOpen &&
          state.phase === 'completed_review' && (
            <ResultsDashboard
              sessions={sessions}
              activeSessionId={
                state.completedSession?.sessionId ??
                sessions[sessions.length - 1]?.sessionId ??
                null
              }
              sharedCollectionStatus={sharedCollectionStatus}
              lastSharedSubmission={lastSharedSubmission}
              onStartNewExperiment={handleStartExperiment}
              onReturnOverview={handleReturnOverview}
              onSaveOpinion={handleSaveOpinion}
              onExportJson={handleExportJson}
              onClearAll={handleClearAll}
            />
          )}
      </main>

      {state.stageDraft && (
        <AbandonDialog
          isOpen={state.abandonDialogOpen}
          blindedLabel={state.stageDraft.blindedLabel}
          returnFocusRef={abandonButtonRef}
          onCancel={() => dispatch({ type: 'CANCEL_ABANDON_DIALOG' })}
          onConfirm={() =>
            dispatch({
              type: 'CONFIRM_ABANDON',
              nowMs: performance.now(),
              nowIso: new Date().toISOString(),
            })
          }
        />
      )}
    </div>
  );
}
