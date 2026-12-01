import { useEffect, useMemo, useRef, useState } from 'react';
import {
  decodeClickTestHash,
  saveClickTestResult,
  type ClickTestResultEntry,
  type ClickTestSpec,
  type ClickTestStageMeasurement,
} from '../utils/clickTestCodec';
import { HumanClickTestPanel } from './HumanClickTestPanel';

export interface ClickTestRunnerProps {
  onOpenAudits: () => void;
  onReturnOverview: () => void;
}

export function ClickTestRunner({
  onOpenAudits,
  onReturnOverview,
}: ClickTestRunnerProps) {
  const [sharedSpec, setSharedSpec] = useState<ClickTestSpec | null>(() =>
    typeof window !== 'undefined' ? decodeClickTestHash(window.location.hash) : null,
  );
  const [stage, setStage] = useState<'intro' | 'stage_1' | 'stage_2' | 'done'>('intro');
  const [order] = useState<'AB' | 'BA'>(() => (Math.random() < 0.5 ? 'AB' : 'BA'));
  const [m1, setM1] = useState<ClickTestStageMeasurement | null>(null);
  const [doneResult, setDoneResult] = useState<ClickTestResultEntry | null>(null);
  const t0Ref = useRef<number>(0);

  useEffect(() => {
    const syncHash = () => {
      const decoded = decodeClickTestHash(window.location.hash);
      setSharedSpec(decoded);
      setStage('intro');
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const currentSide = useMemo(() => {
    if (!sharedSpec || (stage !== 'stage_1' && stage !== 'stage_2')) return null;
    const isFirst = stage === 'stage_1';
    const variantId: 'A' | 'B' = isFirst
      ? order === 'AB'
        ? 'A'
        : 'B'
      : order === 'AB'
        ? 'B'
        : 'A';
    return {
      variantId,
      blindedLabel: (isFirst ? 'Option 1' : 'Option 2') as 'Option 1' | 'Option 2',
      img:
        variantId === 'A'
          ? sharedSpec.variantA.imageDataUrl
          : sharedSpec.variantB.imageDataUrl,
    };
  }, [sharedSpec, stage, order]);

  if (!sharedSpec) {
    return (
      <section className="pl-audit-dashboard" aria-labelledby="pl-ct-route-heading">
        <div className="pl-audit-sheet">
          <div className="pl-audit-band pl-audit-hero-band">
            <span className="pl-audit-index">
              PROOFLAB REAL HUMAN CLICK-TEST · ZERO ACCOUNTS NEEDED
            </span>
            <h1 id="pl-ct-route-heading" className="pl-audit-title">
              Ask Real People Which Version Is Clearer
            </h1>
            <p className="pl-audit-lead">
              Drop two screenshots or try our demo mockups, set one plain visitor goal,
              and collect real first-click times and click locations cleanly separated
              from Automated Checks.
            </p>
            <HumanClickTestPanel />
            <div className="pl-ab-actions">
              <button type="button" className="pl-btn pl-btn-secondary" onClick={onOpenAudits}>
                Open Site A/B Auditor
              </button>
              <button type="button" className="pl-btn pl-btn-quiet" onClick={onReturnOverview}>
                Return to Overview
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="pl-audit-dashboard" aria-labelledby="pl-ct-shared-heading">
      <div className="pl-audit-sheet">
        <div className="pl-audit-band pl-audit-hero-band">
          <div className="pl-ab-verdict-badges">
            <span className="pl-badge pl-badge-success">
              Real Human Evidence · Blinded First-Click Test
            </span>
          </div>
          <h1 id="pl-ct-shared-heading" className="pl-audit-title">
            {sharedSpec.visitorGoal}
          </h1>

          {stage === 'intro' && (
            <div className="pl-ab-actions">
              <button
                type="button"
                className="pl-btn pl-btn-primary pl-btn-hero"
                onClick={() => {
                  setStage('stage_1');
                  t0Ref.current = performance.now();
                }}
              >
                Start Blinded Click Test (Option 1 of 2)
              </button>
            </div>
          )}

          {(stage === 'stage_1' || stage === 'stage_2') && currentSide && (
            <div className="pl-ct-runner">
              <p className="pl-ct-goal-banner">
                <strong>{currentSide.blindedLabel} of 2:</strong> Click once on the mockup
                where you would complete this goal.
              </p>
              <div
                className="pl-ct-clickable-frame"
                role="button"
                tabIndex={0}
                aria-label={`${currentSide.blindedLabel}: ${sharedSpec.visitorGoal}`}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const xPct =
                    Math.round(Math.max(0, Math.min(100, ((e.clientX - r.left) / Math.max(1, r.width)) * 100)) * 10) / 10;
                  const yPct =
                    Math.round(Math.max(0, Math.min(100, ((e.clientY - r.top) / Math.max(1, r.height)) * 100)) * 10) / 10;
                  const meas: ClickTestStageMeasurement = {
                    variantId: currentSide.variantId,
                    blindedLabel: currentSide.blindedLabel,
                    timeMs: Math.max(1, Math.round(performance.now() - t0Ref.current)),
                    xPct,
                    yPct,
                    recordedAtIso: new Date().toISOString(),
                  };
                  if (stage === 'stage_1') {
                    setM1(meas);
                    setStage('stage_2');
                    t0Ref.current = performance.now();
                  } else if (m1) {
                    const saved: ClickTestResultEntry = {
                      resultId: `shared-${Date.now().toString(36)}`,
                      testId: sharedSpec.testId,
                      visitorGoal: sharedSpec.visitorGoal,
                      order,
                      preferredVariant: 'tie',
                      stage1: m1,
                      stage2: meas,
                      createdAtIso: new Date().toISOString(),
                    };
                    saveClickTestResult(saved);
                    setDoneResult(saved);
                    setStage('done');
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const meas: ClickTestStageMeasurement = {
                      variantId: currentSide.variantId,
                      blindedLabel: currentSide.blindedLabel,
                      timeMs: Math.max(1, Math.round(performance.now() - t0Ref.current)),
                      xPct: 50,
                      yPct: 50,
                      recordedAtIso: new Date().toISOString(),
                    };
                    if (stage === 'stage_1') {
                      setM1(meas);
                      setStage('stage_2');
                      t0Ref.current = performance.now();
                    } else if (m1) {
                      const saved: ClickTestResultEntry = {
                        resultId: `shared-${Date.now().toString(36)}`,
                        testId: sharedSpec.testId,
                        visitorGoal: sharedSpec.visitorGoal,
                        order,
                        preferredVariant: 'tie',
                        stage1: m1,
                        stage2: meas,
                        createdAtIso: new Date().toISOString(),
                      };
                      saveClickTestResult(saved);
                      setDoneResult(saved);
                      setStage('done');
                    }
                  }
                }}
              >
                <img
                  src={currentSide.img}
                  alt={`${currentSide.blindedLabel} design`}
                  className="pl-audit-shot-img"
                />
              </div>
            </div>
          )}

          {stage === 'done' && doneResult && (
            <div className="pl-ct-results">
              <p className="pl-audit-lead">
                Recorded! Blinded order {doneResult.order} — Version{' '}
                {doneResult.stage1.variantId}: {doneResult.stage1.timeMs} ms, Version{' '}
                {doneResult.stage2.variantId}: {doneResult.stage2.timeMs} ms.
              </p>
              <div className="pl-ab-actions">
                <button type="button" className="pl-btn pl-btn-primary" onClick={onOpenAudits}>
                  Open ProofLab Workbench
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
