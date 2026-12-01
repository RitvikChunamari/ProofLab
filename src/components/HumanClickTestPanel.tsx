import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  buildDemoClickTestMockups,
  buildStandaloneClickTestHtml,
  clearClickTestResults,
  encodeClickTestHash,
  loadClickTestResults,
  saveClickTestResult,
  type ClickTestResultEntry,
  type ClickTestSpec,
  type ClickTestStageMeasurement,
} from '../utils/clickTestCodec';
import { PrecisionMetricValue } from './PrecisionMetricValue';

type RunnerPhase = 'setup' | 'stage_1' | 'stage_2' | 'done';

function createClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

async function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Please choose a valid PNG, JPG, WebP, or SVG screenshot.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function HumanClickTestPanel() {
  const [visitorGoal, setVisitorGoal] = useState(
    'Click where you would switch to annual billing',
  );
  const [labelA, setLabelA] = useState('Version A');
  const [labelB, setLabelB] = useState('Version B');
  const [imageA, setImageA] = useState('');
  const [imageB, setImageB] = useState('');
  const [phase, setPhase] = useState<RunnerPhase>('setup');
  const [order, setOrder] = useState<'AB' | 'BA'>('AB');
  const [stage1Measurement, setStage1Measurement] =
    useState<ClickTestStageMeasurement | null>(null);
  const [latestEntry, setLatestEntry] = useState<ClickTestResultEntry | null>(null);
  const [savedResults, setSavedResults] = useState<ClickTestResultEntry[]>(() =>
    loadClickTestResults(),
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stageStartedAtRef = useRef<number>(0);

  useEffect(() => {
    setSavedResults(loadClickTestResults());
  }, []);

  const currentSpec = useMemo<ClickTestSpec | null>(() => {
    if (!imageA || !imageB || !visitorGoal.trim()) return null;
    return {
      testId: `ct-${visitorGoal.trim().slice(0, 12).replace(/[^a-z0-9]/gi, '').toLowerCase() || 'test'}`,
      createdAtIso: new Date().toISOString(),
      visitorGoal: visitorGoal.trim(),
      variantA: { id: 'A', label: labelA.trim() || 'Version A', imageDataUrl: imageA },
      variantB: { id: 'B', label: labelB.trim() || 'Version B', imageDataUrl: imageB },
    };
  }, [imageA, imageB, labelA, labelB, visitorGoal]);

  function handleLoadDemo() {
    const demo = buildDemoClickTestMockups();
    setVisitorGoal(demo.visitorGoal);
    setLabelA('Version A');
    setLabelB('Version B');
    setImageA(demo.imageADataUrl);
    setImageB(demo.imageBDataUrl);
    setErrorMsg(null);
    setStatusNote('Loaded demo billing mockups ready for blinded click testing.');
  }

  async function handleFileChange(
    side: 'A' | 'B',
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setErrorMsg(null);
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      if (side === 'A') setImageA(dataUrl);
      else setImageB(dataUrl);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load screenshot.');
    }
  }

  function startBlindedTest() {
    if (!currentSpec) {
      setErrorMsg('Add both screenshots and a visitor goal first (or click Try Demo Mockups).');
      return;
    }
    setErrorMsg(null);
    setStatusNote(null);
    const chosenOrder: 'AB' | 'BA' = savedResults.length % 2 === 0 ? 'AB' : 'BA';
    setOrder(chosenOrder);
    setStage1Measurement(null);
    setLatestEntry(null);
    setPhase('stage_1');
    stageStartedAtRef.current = performance.now();
  }

  const activeStageMeta = useMemo(() => {
    if (phase !== 'stage_1' && phase !== 'stage_2') return null;
    const variantId: 'A' | 'B' =
      phase === 'stage_1'
        ? order === 'AB'
          ? 'A'
          : 'B'
        : order === 'AB'
          ? 'B'
          : 'A';
    return {
      variantId,
      blindedLabel: (phase === 'stage_1' ? 'Option 1' : 'Option 2') as
        | 'Option 1'
        | 'Option 2',
      imageSrc: variantId === 'A' ? imageA : imageB,
    };
  }, [phase, order, imageA, imageB]);

  function handleStageImageClick(xPct: number, yPct: number) {
    if (!activeStageMeta || !currentSpec) return;
    const elapsed = Math.max(1, Math.round(performance.now() - stageStartedAtRef.current));
    const measurement: ClickTestStageMeasurement = {
      variantId: activeStageMeta.variantId,
      blindedLabel: activeStageMeta.blindedLabel,
      timeMs: elapsed,
      xPct,
      yPct,
      recordedAtIso: new Date().toISOString(),
    };

    if (phase === 'stage_1') {
      setStage1Measurement(measurement);
      setPhase('stage_2');
      stageStartedAtRef.current = performance.now();
      return;
    }

    if (phase === 'stage_2' && stage1Measurement) {
      const entry: ClickTestResultEntry = {
        resultId: createClientId('hc'),
        testId: currentSpec.testId,
        visitorGoal: currentSpec.visitorGoal,
        order,
        preferredVariant: 'tie',
        stage1: stage1Measurement,
        stage2: measurement,
        createdAtIso: new Date().toISOString(),
      };
      const updated = saveClickTestResult(entry);
      setSavedResults(updated);
      setLatestEntry(entry);
      setPhase('done');
    }
  }

  function handlePreference(pref: 'A' | 'B' | 'tie') {
    if (!latestEntry) return;
    const updatedEntry: ClickTestResultEntry = { ...latestEntry, preferredVariant: pref };
    const next = savedResults.map((item) =>
      item.resultId === updatedEntry.resultId ? updatedEntry : item,
    );
    setSavedResults(next);
    setLatestEntry(updatedEntry);
    try {
      window.localStorage?.setItem('prooflab.clicktests.v1', JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  async function handleCopyShareLink() {
    if (!currentSpec) return;
    const encoded = encodeClickTestHash(currentSpec);
    if (encoded.tooLongForUrl) {
      setStatusNote(
        'Those screenshots are large for a URL hash — use Download Standalone HTML Test instead (no size limits!).',
      );
      return;
    }
    const shareUrl = `${window.location.origin}/click-test${encoded.hash}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatusNote('Copied shareable /click-test link to clipboard.');
    } catch {
      setStatusNote(`Share link ready: ${shareUrl}`);
    }
  }

  function handleDownloadHtmlPackage() {
    if (!currentSpec) return;
    const html = buildStandaloneClickTestHtml(currentSpec);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prooflab-click-test-${currentSpec.testId}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote('Downloaded standalone HTML test package (works offline & anywhere).');
  }

  const aggregateA = useMemo(() => {
    const entriesA = savedResults.map((r) =>
      r.stage1.variantId === 'A' ? r.stage1 : r.stage2,
    );
    const entriesB = savedResults.map((r) =>
      r.stage1.variantId === 'B' ? r.stage1 : r.stage2,
    );
    const avg = (arr: ClickTestStageMeasurement[]) =>
      arr.length === 0
        ? null
        : Math.round(arr.reduce((s, x) => s + x.timeMs, 0) / arr.length);
    return {
      n: savedResults.length,
      avgAMs: avg(entriesA),
      avgBMs: avg(entriesB),
      pinsA: entriesA,
      pinsB: entriesB,
    };
  }, [savedResults]);

  return (
    <div className="pl-clicktest-panel" data-testid="human-click-test-panel">
      <div className="pl-ab-verdict-badges">
        <span className="pl-badge pl-badge-success">
          Real Human Evidence (N={aggregateA.n})
        </span>
        <span className="pl-badge">Isolated from Automated Checks</span>
      </div>

      {phase === 'setup' && (
        <div className="pl-clicktest-setup">
          <div className="pl-ab-field">
            <label htmlFor="pl-ct-goal" className="pl-ab-label">
              One plain-English visitor goal
            </label>
            <input
              id="pl-ct-goal"
              type="text"
              className="pl-ab-input"
              value={visitorGoal}
              onChange={(e) => setVisitorGoal(e.target.value)}
              placeholder="e.g., Click where you would switch to annual billing"
            />
          </div>

          <div className="pl-ab-inputs-grid">
            <div className="pl-ab-field">
              <label htmlFor="pl-ct-upload-a" className="pl-ab-label">
                Version A Screenshot / Mockup
              </label>
              <input
                id="pl-ct-label-a"
                type="text"
                className="pl-ab-input"
                value={labelA}
                onChange={(e) => setLabelA(e.target.value)}
                aria-label="Version A display label"
              />
              <input
                id="pl-ct-upload-a"
                type="file"
                accept="image/*"
                className="pl-ct-file-input"
                onChange={(e) => {
                  void handleFileChange('A', e);
                }}
              />
              {imageA && (
                <img
                  src={imageA}
                  alt="Version A uploaded preview"
                  className="pl-ct-preview-thumb"
                />
              )}
            </div>

            <div className="pl-ab-field">
              <label htmlFor="pl-ct-upload-b" className="pl-ab-label">
                Version B Screenshot / Mockup
              </label>
              <input
                id="pl-ct-label-b"
                type="text"
                className="pl-ab-input"
                value={labelB}
                onChange={(e) => setLabelB(e.target.value)}
                aria-label="Version B display label"
              />
              <input
                id="pl-ct-upload-b"
                type="file"
                accept="image/*"
                className="pl-ct-file-input"
                onChange={(e) => {
                  void handleFileChange('B', e);
                }}
              />
              {imageB && (
                <img
                  src={imageB}
                  alt="Version B uploaded preview"
                  className="pl-ct-preview-thumb"
                />
              )}
            </div>
          </div>

          <div className="pl-ab-actions">
            <button
              type="button"
              className="pl-btn pl-btn-primary pl-btn-hero"
              onClick={startBlindedTest}
            >
              Run Blinded Click Test Now
            </button>
            <button
              type="button"
              className="pl-btn pl-btn-secondary"
              onClick={handleLoadDemo}
            >
              Try Demo Mockups
            </button>
            <button
              type="button"
              className="pl-btn pl-btn-secondary"
              disabled={!currentSpec}
              onClick={() => {
                void handleCopyShareLink();
              }}
            >
              Copy Shareable Test Link
            </button>
            <button
              type="button"
              className="pl-btn pl-btn-quiet"
              disabled={!currentSpec}
              onClick={handleDownloadHtmlPackage}
            >
              Download Standalone HTML Test
            </button>
          </div>
        </div>
      )}

      {(phase === 'stage_1' || phase === 'stage_2') && activeStageMeta && (
        <div className="pl-ct-runner" data-testid="human-click-stage">
          <div className="pl-ct-stage-bar">
            <span className="pl-badge pl-badge-accent">
              {activeStageMeta.blindedLabel} of 2 · Blinded ({order})
            </span>
            <p className="pl-ct-goal-banner">
              <strong>Goal:</strong> {visitorGoal} — Click directly where you would go first.
            </p>
          </div>

          <div
            className="pl-ct-clickable-frame"
            role="button"
            tabIndex={0}
            aria-label={`${activeStageMeta.blindedLabel}: ${visitorGoal}`}
            data-testid={`click-stage-surface-${phase}`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const xPct =
                Math.round(
                  Math.max(
                    0,
                    Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100),
                  ) * 10,
                ) / 10;
              const yPct =
                Math.round(
                  Math.max(
                    0,
                    Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100),
                  ) * 10,
                ) / 10;
              handleStageImageClick(xPct, yPct);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStageImageClick(50, 50);
              }
            }}
          >
            <img
              src={activeStageMeta.imageSrc}
              alt={`${activeStageMeta.blindedLabel} blinded screen`}
              className="pl-audit-shot-img"
            />
          </div>
        </div>
      )}

      {phase === 'done' && latestEntry && (
        <div className="pl-ct-results" data-testid="human-click-results">
          <div className="pl-ab-verdict-banner">
            <h2 className="pl-ab-verdict-headline">
              First-Click Results (Real Human Evidence · N={aggregateA.n})
            </h2>
            <p className="pl-ab-verdict-summary">
              Goal: {latestEntry.visitorGoal} · Counterbalanced Order: {latestEntry.order}
            </p>
          </div>

          <div className="pl-ab-cards-grid">
            {(['A', 'B'] as const).map((side) => {
              const measurement =
                latestEntry.stage1.variantId === side
                  ? latestEntry.stage1
                  : latestEntry.stage2;
              const allPins = side === 'A' ? aggregateA.pinsA : aggregateA.pinsB;
              const avgMs = side === 'A' ? aggregateA.avgAMs : aggregateA.avgBMs;
              return (
                <article key={side} className="pl-ab-site-card">
                  <div className="pl-ab-site-header">
                    <span className="pl-audit-step-num">
                      {side === 'A' ? labelA : labelB}
                    </span>
                    <span className="pl-badge pl-badge-mono">
                      Latest: {measurement.timeMs} ms
                    </span>
                  </div>
                  <dl className="pl-ab-metrics-grid">
                    <div className="pl-ab-metric-cell">
                      <dt className="pl-audit-kpi-label">Avg First-Click (N={aggregateA.n})</dt>
                      <dd className="pl-ab-metric-val">
                        <PrecisionMetricValue
                          value={avgMs !== null ? `${avgMs} ms` : '—'}
                          transitionKey={`ct-avg-${side}-${aggregateA.n}`}
                        />
                      </dd>
                    </div>
                    <div className="pl-ab-metric-cell">
                      <dt className="pl-audit-kpi-label">Click Location</dt>
                      <dd className="pl-ab-metric-val pl-mono-num">
                        {measurement.xPct}%, {measurement.yPct}%
                      </dd>
                    </div>
                  </dl>
                  <div className="pl-pinned-stage">
                    <img
                      src={side === 'A' ? imageA : imageB}
                      alt={`${side === 'A' ? labelA : labelB} click heat pins`}
                      className="pl-audit-shot-img"
                    />
                    {allPins.map((pin, idx) => (
                      <span
                        key={`${side}-${pin.recordedAtIso}-${idx}`}
                        className="pl-ct-heat-pin"
                        style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                        title={`${pin.timeMs} ms at ${pin.xPct}%, ${pin.yPct}%`}
                      >
                        {idx + 1}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>

          <div className="pl-ab-actions">
            <span className="pl-ab-label">Which version felt clearer?</span>
            {(['A', 'B', 'tie'] as const).map((pref) => (
              <button
                key={pref}
                type="button"
                className={`pl-mcp-agent-pill ${latestEntry.preferredVariant === pref ? 'is-selected' : ''}`}
                aria-pressed={latestEntry.preferredVariant === pref}
                onClick={() => handlePreference(pref)}
              >
                {pref === 'A' ? `Prefer ${labelA}` : pref === 'B' ? `Prefer ${labelB}` : 'Equal'}
              </button>
            ))}
            <button
              type="button"
              className="pl-btn pl-btn-secondary"
              onClick={() => setPhase('setup')}
            >
              Run Another Person / Edit Mockups
            </button>
            {savedResults.length > 0 && (
              <button
                type="button"
                className="pl-btn pl-btn-quiet"
                onClick={() => {
                  clearClickTestResults();
                  setSavedResults([]);
                  setPhase('setup');
                }}
              >
                Clear Click-Test History
              </button>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="pl-audit-alert">
          <p className="pl-audit-alert-text">{errorMsg}</p>
        </div>
      )}
      {statusNote && (
        <p role="status" aria-live="polite" className="pl-ab-helper">
          {statusNote}
        </p>
      )}
    </div>
  );
}
