import { useMemo, useRef, useState, type FormEvent } from 'react';
import { PrecisionMetricValue } from './PrecisionMetricValue';
import {
  PinnedScreenshot,
  type ScreenshotBoundingBoxPct,
  type ScreenshotPinItem,
} from './PinnedScreenshot';
import {
  buildMarkdownPrSummary,
  downloadProofCardPng,
} from '../utils/proofCardExport';

export interface AbFindingWcagCriterion {
  id: string;
  title: string;
  level: 'A' | 'AA' | 'AAA' | 'Best Practice';
  url: string;
}

export interface AbFindingSourceLocation {
  filePath: string;
  line: number;
  matchReason: string;
}

export interface AbAuditFinding {
  id: string;
  ruleId?: string;
  severity: 'critical' | 'serious' | 'moderate' | 'minor';
  category: 'accessibility' | 'mobile' | 'clarity' | 'performance';
  title: string;
  whyItMatters: string;
  howToFix: string;
  detail?: string;
  viewport?: string;
  selector?: string;
  boundingBox?: ScreenshotBoundingBoxPct;
  sourceLocation?: AbFindingSourceLocation;
  wcagCriterion?: AbFindingWcagCriterion;
  codeFix?: string;
  caughtBeyondStaticScanners?: boolean;
}

export interface AbSiteResult {
  label: string;
  url: string;
  runId?: string;
  screenshotUrl?: string;
  mobileScreenshotUrl?: string;
  statusCode?: number;
  responseMs: number | null;
  pageBytes: number | null;
  accessibilityIssueCount: number;
  uxIssueCount: number;
  caughtBeyondStaticScannersCount?: number;
  totalIssueCount: number;
  highlights: string[];
  findings: AbAuditFinding[];
}

export interface AbA11yTreeDiffSummary {
  added: Array<{ role: string; name: string; viewport: string }>;
  removed: Array<{ role: string; name: string; viewport: string }>;
  newlyUnlabeled: Array<{ role: string; name: string; viewport: string }>;
  fixedLabels: Array<{ role: string; name: string; viewport: string }>;
  summary: string;
}

export interface AbUrlAuditResponse {
  schemaVersion: '2.0';
  auditMode: 'local-playwright' | 'edge-html';
  auditModeLabel: string;
  comparedAtIso: string;
  userGoal?: string;
  verdict: 'A_FEWER_ISSUES' | 'B_FEWER_ISSUES' | 'MIXED' | 'TIED';
  verdictHeadline: string;
  verdictSummary: string;
  epistemicNote: string;
  a11yTreeDiff?: AbA11yTreeDiffSummary;
  siteA: AbSiteResult;
  siteB: AbSiteResult;
}

export interface AbUrlAuditPanelProps {
  bridgeConnected: boolean;
  onSwitchToMcp: () => void;
  onAuditComplete?: () => void;
}

type IssueSideFilter = 'all' | 'A' | 'B';

function formatBytesCompact(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatMsCompact(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

function severityBadgeClass(severity: AbAuditFinding['severity']): string {
  if (severity === 'critical' || severity === 'serious') return 'pl-badge-error';
  if (severity === 'moderate') return 'pl-badge-warning';
  return '';
}

function categoryLabel(category: AbAuditFinding['category']): string {
  switch (category) {
    case 'accessibility':
      return 'Accessibility';
    case 'mobile':
      return 'Mobile & Layout';
    case 'performance':
      return 'Speed & Size';
    default:
      return 'Clarity & UX';
  }
}

export function AbUrlAuditPanel({
  bridgeConnected,
  onSwitchToMcp,
  onAuditComplete,
}: AbUrlAuditPanelProps) {
  const [urlA, setUrlA] = useState('');
  const [urlB, setUrlB] = useState('');
  const [userGoal, setUserGoal] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<AbUrlAuditResponse | null>(null);
  const [sideFilter, setSideFilter] = useState<IssueSideFilter>('all');
  const [activePinKey, setActivePinKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [copiedFixKey, setCopiedFixKey] = useState<string | null>(null);
  const findingRefs = useRef<Record<string, HTMLLIElement | null>>({});

  function handleFillExample() {
    setUrlA('https://example.com');
    setUrlB('https://prooflab.pages.dev');
    setUserGoal('Understand what the website offers and click the main button');
    setErrorMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const normalizedA = normalizeUrlInput(urlA);
    const normalizedB = normalizeUrlInput(urlB);

    if (!normalizedA || !normalizedB) {
      setErrorMessage(
        'Please paste both website links (Version A and Version B) before starting the comparison.',
      );
      return;
    }

    try {
      const parsedA = new URL(normalizedA);
      const parsedB = new URL(normalizedB);
      if (
        (parsedA.protocol !== 'http:' && parsedA.protocol !== 'https:') ||
        (parsedB.protocol !== 'http:' && parsedB.protocol !== 'https:')
      ) {
        setErrorMessage('Both website links must start with https:// or http://.');
        return;
      }
    } catch {
      setErrorMessage(
        'One of those links does not look like a valid web address. Example: https://my-site-v1.vercel.app',
      );
      return;
    }

    setIsRunning(true);
    try {
      const response = await fetch('/api/prooflab/audit-ab', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          urlA: normalizedA,
          urlB: normalizedB,
          labelA: 'Version A',
          labelB: 'Version B',
          userGoal: userGoal.trim() || undefined,
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error(
          'Live URL audit service is unavailable in this static preview. Connect ProofLab MCP to your AI assistant or run `npx prooflab dashboard` locally.',
        );
      }

      const payload = (await response.json()) as Partial<AbUrlAuditResponse> & {
        error?: string;
        hint?: string;
      };

      if (!response.ok || !payload.siteA || !payload.siteB) {
        const msg =
          payload.error ||
          `Could not check those URLs (HTTP ${response.status}).`;
        throw new Error(payload.hint ? `${msg} ${payload.hint}` : msg);
      }

      setResult(payload as AbUrlAuditResponse);
      setSideFilter('all');
      onAuditComplete?.();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not reach those websites. Check that both links are online and publicly accessible.',
      );
    } finally {
      setIsRunning(false);
    }
  }

  const combinedFindings = useMemo(() => {
    if (!result) return [];
    const list: Array<{
      side: 'A' | 'B';
      sideLabel: string;
      pinKey: string;
      pinNumber: number | null;
      finding: AbAuditFinding;
    }> = [];
    let pinCounterA = 0;
    let pinCounterB = 0;

    if (sideFilter === 'all' || sideFilter === 'A') {
      for (const finding of result.siteA.findings) {
        if (finding.boundingBox) pinCounterA += 1;
        list.push({
          side: 'A',
          sideLabel: result.siteA.label,
          pinKey: `A-${finding.id}`,
          pinNumber: finding.boundingBox ? pinCounterA : null,
          finding,
        });
      }
    }
    if (sideFilter === 'all' || sideFilter === 'B') {
      for (const finding of result.siteB.findings) {
        if (finding.boundingBox) pinCounterB += 1;
        list.push({
          side: 'B',
          sideLabel: result.siteB.label,
          pinKey: `B-${finding.id}`,
          pinNumber: finding.boundingBox ? pinCounterB : null,
          finding,
        });
      }
    }
    return list;
  }, [result, sideFilter]);

  const pinsA = useMemo<ScreenshotPinItem[]>(() => {
    if (!result) return [];
    let num = 0;
    const out: ScreenshotPinItem[] = [];
    for (const f of result.siteA.findings) {
      if (!f.boundingBox) continue;
      num += 1;
      out.push({
        id: `A-${f.id}`,
        pinNumber: num,
        title: f.title,
        severity: f.severity,
        boundingBox: f.boundingBox,
      });
    }
    return out;
  }, [result]);

  const pinsB = useMemo<ScreenshotPinItem[]>(() => {
    if (!result) return [];
    let num = 0;
    const out: ScreenshotPinItem[] = [];
    for (const f of result.siteB.findings) {
      if (!f.boundingBox) continue;
      num += 1;
      out.push({
        id: `B-${f.id}`,
        pinNumber: num,
        title: f.title,
        severity: f.severity,
        boundingBox: f.boundingBox,
      });
    }
    return out;
  }, [result]);

  function buildProofCardInput() {
    if (!result) return null;
    return {
      auditModeLabel: result.auditModeLabel,
      verdictHeadline: result.verdictHeadline,
      verdictSummary: result.verdictSummary,
      userGoal: result.userGoal,
      a11yTreeSummary: result.a11yTreeDiff?.summary,
      siteA: {
        label: result.siteA.label,
        url: result.siteA.url,
        totalIssueCount: result.siteA.totalIssueCount,
        accessibilityIssueCount: result.siteA.accessibilityIssueCount,
        uxIssueCount: result.siteA.uxIssueCount,
        caughtBeyondCount:
          result.siteA.caughtBeyondStaticScannersCount ??
          result.siteA.findings.filter((f) => f.caughtBeyondStaticScanners).length,
        responseMs: result.siteA.responseMs,
        pageBytes: result.siteA.pageBytes,
        screenshotUrl: result.siteA.screenshotUrl,
      },
      siteB: {
        label: result.siteB.label,
        url: result.siteB.url,
        totalIssueCount: result.siteB.totalIssueCount,
        accessibilityIssueCount: result.siteB.accessibilityIssueCount,
        uxIssueCount: result.siteB.uxIssueCount,
        caughtBeyondCount:
          result.siteB.caughtBeyondStaticScannersCount ??
          result.siteB.findings.filter((f) => f.caughtBeyondStaticScanners).length,
        responseMs: result.siteB.responseMs,
        pageBytes: result.siteB.pageBytes,
        screenshotUrl: result.siteB.screenshotUrl,
      },
      findings: [
        ...result.siteA.findings.map((f) => ({
          side: 'A' as const,
          sideLabel: result.siteA.label,
          severity: f.severity,
          title: f.title,
          wcagId: f.wcagCriterion?.id,
          wcagTitle: f.wcagCriterion?.title,
          wcagUrl: f.wcagCriterion?.url,
          fileLine: f.sourceLocation
            ? `${f.sourceLocation.filePath}:${f.sourceLocation.line}`
            : undefined,
          codeFix: f.codeFix,
          caughtBeyondStaticScanners: f.caughtBeyondStaticScanners,
        })),
        ...result.siteB.findings.map((f) => ({
          side: 'B' as const,
          sideLabel: result.siteB.label,
          severity: f.severity,
          title: f.title,
          wcagId: f.wcagCriterion?.id,
          wcagTitle: f.wcagCriterion?.title,
          wcagUrl: f.wcagCriterion?.url,
          fileLine: f.sourceLocation
            ? `${f.sourceLocation.filePath}:${f.sourceLocation.line}`
            : undefined,
          codeFix: f.codeFix,
          caughtBeyondStaticScanners: f.caughtBeyondStaticScanners,
        })),
      ],
    };
  }

  async function handleCopyMarkdownPr() {
    const payload = buildProofCardInput();
    if (!payload) return;
    const markdown = buildMarkdownPrSummary(payload);
    try {
      await navigator.clipboard.writeText(markdown);
      setShareFeedback('Copied Markdown PR summary with WCAG criteria and fixes.');
    } catch {
      setShareFeedback('Markdown PR summary ready in clipboard fallback.');
    }
  }

  async function handleDownloadProofCard() {
    const payload = buildProofCardInput();
    if (!payload) return;
    try {
      await downloadProofCardPng(payload);
      setShareFeedback('Downloaded AMOLED Proof Card (PNG).');
    } catch (err: unknown) {
      setShareFeedback(
        err instanceof Error ? err.message : 'Could not render Proof Card PNG.',
      );
    }
  }

  function handleSelectScreenshotPin(pinKey: string) {
    setActivePinKey(pinKey);
    const side = pinKey.startsWith('A-') ? 'A' : 'B';
    if (sideFilter !== 'all' && sideFilter !== side) {
      setSideFilter('all');
    }
    window.setTimeout(() => {
      const targetEl = findingRefs.current[pinKey];
      targetEl?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  }

  return (
    <div className="pl-ab-panel">
      <form
        className="pl-ab-form"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        noValidate
      >
        <div className="pl-ab-inputs-grid">
          <div className="pl-ab-field">
            <label htmlFor="pl-ab-url-a" className="pl-ab-label">
              Version A URL
            </label>
            <input
              id="pl-ab-url-a"
              type="url"
              inputMode="url"
              autoComplete="url"
              className="pl-ab-input"
              placeholder="https://version-a.yoursite.com"
              value={urlA}
              onChange={(e) => setUrlA(e.target.value)}
              aria-describedby="pl-ab-url-hint"
              required
            />
          </div>

          <div className="pl-ab-field">
            <label htmlFor="pl-ab-url-b" className="pl-ab-label">
              Version B URL
            </label>
            <input
              id="pl-ab-url-b"
              type="url"
              inputMode="url"
              autoComplete="url"
              className="pl-ab-input"
              placeholder="https://version-b.yoursite.com"
              value={urlB}
              onChange={(e) => setUrlB(e.target.value)}
              aria-describedby="pl-ab-url-hint"
              required
            />
          </div>
        </div>

        <div className="pl-ab-field">
          <label htmlFor="pl-ab-goal" className="pl-ab-label">
            What should visitors try to do?{' '}
            <span className="pl-ab-optional">(Optional)</span>
          </label>
          <input
            id="pl-ab-goal"
            type="text"
            className="pl-ab-input"
            placeholder="e.g., Sign up for a free trial or buy one product"
            value={userGoal}
            onChange={(e) => setUserGoal(e.target.value)}
          />
        </div>

        <p id="pl-ab-url-hint" className="pl-ab-helper">
          {bridgeConnected
            ? 'Connected to your local ProofLab browser engine — supports localhost links and public websites with full Playwright + WCAG 2.2 AA Axe checks.'
            : 'Paste any two public https:// links for an instant accessibility, mobile-readiness, clarity, and speed comparison. Testing localhost? Switch to Connect Your AI Assistant (MCP).'}
        </p>

        <div className="pl-ab-actions">
          <button
            type="submit"
            className="pl-btn pl-btn-primary pl-btn-hero"
            disabled={isRunning}
            aria-busy={isRunning}
          >
            {isRunning
              ? 'Checking Version A & Version B…'
              : 'Compare Version A vs. B'}
          </button>

          <button
            type="button"
            className="pl-btn pl-btn-secondary"
            onClick={handleFillExample}
            disabled={isRunning}
          >
            Try Example Links
          </button>

          {!bridgeConnected && (
            <button
              type="button"
              className="pl-btn pl-btn-quiet"
              onClick={onSwitchToMcp}
            >
              Need localhost or AI auto-testing? Use MCP
            </button>
          )}
        </div>

        <div className="pl-sr-only" role="status" aria-live="polite">
          {isRunning
            ? 'Auditing Version A and Version B now. Please wait.'
            : result
              ? `Comparison finished. ${result.verdictHeadline}.`
              : ''}
        </div>
      </form>

      {errorMessage && (
        <div role="alert" className="pl-audit-alert">
          <p className="pl-audit-alert-text">{errorMessage}</p>
          <button
            type="button"
            className="pl-btn pl-btn-secondary"
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {result && (
        <div
          className="pl-ab-results"
          data-testid="ab-url-results"
          aria-label="Side-by-side Version A and Version B comparison results"
        >
          <div className="pl-ab-verdict-banner">
            <div className="pl-ab-verdict-badges">
              <span
                className={`pl-badge ${
                  result.verdict === 'B_FEWER_ISSUES' ||
                  result.verdict === 'A_FEWER_ISSUES'
                    ? 'pl-badge-success'
                    : 'pl-badge-accent'
                }`}
              >
                {result.auditModeLabel}
              </span>
              <span className="pl-badge">Automated Check · Not Human Testing</span>
            </div>
            <h2 className="pl-ab-verdict-headline">{result.verdictHeadline}</h2>
            <p className="pl-ab-verdict-summary">{result.verdictSummary}</p>
            <p className="pl-ab-verdict-note">{result.epistemicNote}</p>

            <div className="pl-proof-share-bar">
              <button
                type="button"
                className="pl-btn pl-btn-primary"
                onClick={() => {
                  void handleDownloadProofCard();
                }}
              >
                Download Proof Card (PNG)
              </button>
              <button
                type="button"
                className="pl-btn pl-btn-secondary"
                onClick={() => {
                  void handleCopyMarkdownPr();
                }}
              >
                Copy Markdown PR Summary
              </button>
              {shareFeedback && (
                <span role="status" aria-live="polite" className="pl-ab-helper">
                  {shareFeedback}
                </span>
              )}
            </div>
          </div>

          {(result.siteA.screenshotUrl || result.siteB.screenshotUrl) && (
            <div className="pl-audit-shot-grid" data-testid="ab-pinned-screenshots">
              <PinnedScreenshot
                src={result.siteA.screenshotUrl}
                alt={`Captured screenshot for ${result.siteA.label}`}
                caption={`${result.siteA.label} Screenshot`}
                pins={pinsA}
                activePinId={activePinKey}
                onSelectPin={handleSelectScreenshotPin}
              />
              <PinnedScreenshot
                src={result.siteB.screenshotUrl}
                alt={`Captured screenshot for ${result.siteB.label}`}
                caption={`${result.siteB.label} Screenshot`}
                pins={pinsB}
                activePinId={activePinKey}
                onSelectPin={handleSelectScreenshotPin}
              />
            </div>
          )}

          {result.a11yTreeDiff && (
            <div className="pl-a11y-diff-strip" data-testid="ab-a11y-tree-diff">
              <span className="pl-audit-step-num">ACCESSIBILITY TREE DIFF</span>
              <p className="pl-ab-verdict-summary">{result.a11yTreeDiff.summary}</p>
            </div>
          )}

          <div className="pl-ab-cards-grid">
            {[
              { side: 'A' as const, site: result.siteA },
              { side: 'B' as const, site: result.siteB },
            ].map(({ side, site }) => (
              <article
                key={side}
                className="pl-ab-site-card"
                data-testid={`ab-site-card-${side}`}
              >
                <div className="pl-ab-site-header">
                  <span className="pl-audit-step-num">VERSION {side}</span>
                  {site.statusCode !== undefined && (
                    <span className="pl-badge pl-badge-mono">
                      HTTP {site.statusCode}
                    </span>
                  )}
                </div>
                <h3 className="pl-ab-site-title">{site.label}</h3>
                <p className="pl-ab-site-url">{site.url}</p>

                <dl className="pl-ab-metrics-grid">
                  <div className="pl-ab-metric-cell">
                    <dt className="pl-audit-kpi-label">Issues Found</dt>
                    <dd className="pl-ab-metric-val">
                      <PrecisionMetricValue
                        value={String(site.totalIssueCount)}
                        transitionKey={`${result.comparedAtIso}-${side}-total`}
                      />
                    </dd>
                  </div>
                  <div className="pl-ab-metric-cell">
                    <dt className="pl-audit-kpi-label">Accessibility</dt>
                    <dd className="pl-ab-metric-val">
                      <PrecisionMetricValue
                        value={String(site.accessibilityIssueCount)}
                        transitionKey={`${result.comparedAtIso}-${side}-a11y`}
                      />
                    </dd>
                  </div>
                  <div className="pl-ab-metric-cell">
                    <dt className="pl-audit-kpi-label">Response Time</dt>
                    <dd className="pl-ab-metric-val pl-mono-num">
                      {formatMsCompact(site.responseMs)}
                    </dd>
                  </div>
                  <div className="pl-ab-metric-cell">
                    <dt className="pl-audit-kpi-label">Page Size</dt>
                    <dd className="pl-ab-metric-val pl-mono-num">
                      {formatBytesCompact(site.pageBytes)}
                    </dd>
                  </div>
                </dl>

                {site.highlights.length > 0 && (
                  <ul className="pl-ab-highlights">
                    {site.highlights.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>

          <div className="pl-ab-findings-section">
            <div className="pl-ab-findings-header">
              <h3 className="pl-audit-section-title">What ProofLab Found</h3>
              <div
                className="pl-ab-filter-group"
                role="group"
                aria-label="Filter issues by website version"
              >
                {(
                  [
                    {
                      id: 'all',
                      label: `All (${result.siteA.findings.length + result.siteB.findings.length})`,
                    },
                    {
                      id: 'A',
                      label: `Version A (${result.siteA.findings.length})`,
                    },
                    {
                      id: 'B',
                      label: `Version B (${result.siteB.findings.length})`,
                    },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`pl-mcp-agent-pill ${sideFilter === option.id ? 'is-selected' : ''}`}
                    aria-pressed={sideFilter === option.id}
                    onClick={() => setSideFilter(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {combinedFindings.length === 0 ? (
              <div className="pl-ab-clean-state">
                <p className="pl-audit-section-subtext">
                  0 automated issues detected for this view. Remember to test
                  real user tasks or connect ProofLab MCP for full interactive
                  Chrome checks.
                </p>
              </div>
            ) : (
              <ol className="pl-audit-findings-list">
                {combinedFindings.map(({ sideLabel, pinKey, pinNumber, finding }) => {
                  const isHighlighted = activePinKey === pinKey;
                  return (
                    <li
                      key={pinKey}
                      ref={(el) => {
                        findingRefs.current[pinKey] = el;
                      }}
                      className={`pl-audit-finding-card ${isHighlighted ? 'is-pin-active' : ''}`}
                      onClick={() => {
                        if (finding.boundingBox) setActivePinKey(pinKey);
                      }}
                    >
                      <div className="pl-audit-finding-head">
                        <div className="pl-audit-finding-badges">
                          {pinNumber !== null && (
                            <span className="pl-badge pl-badge-accent pl-badge-mono">
                              Pin #{pinNumber}
                            </span>
                          )}
                          <span className="pl-badge pl-badge-accent">
                            {sideLabel}
                          </span>
                          <span
                            className={`pl-badge ${severityBadgeClass(finding.severity)}`}
                          >
                            {finding.severity}
                          </span>
                          <span className="pl-badge">
                            {categoryLabel(finding.category)}
                          </span>
                          {finding.caughtBeyondStaticScanners && (
                            <span className="pl-badge pl-badge-warning">
                              Caught Beyond Lighthouse/Axe
                            </span>
                          )}
                          {finding.wcagCriterion && (
                            <a
                              href={finding.wcagCriterion.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="pl-badge pl-badge-mono pl-audit-ext-link"
                              onClick={(e) => e.stopPropagation()}
                            >
                              WCAG 2.2 · {finding.wcagCriterion.id}
                            </a>
                          )}
                          {finding.sourceLocation && (
                            <span className="pl-badge pl-badge-mono">
                              {finding.sourceLocation.filePath}:{finding.sourceLocation.line}
                            </span>
                          )}
                        </div>
                        {finding.detail && (
                          <span className="pl-audit-finding-meta pl-mono-num">
                            {finding.detail}
                          </span>
                        )}
                      </div>
                      <h4 className="pl-audit-finding-title">{finding.title}</h4>
                      <p className="pl-audit-finding-summary">
                        <strong>Why it matters:</strong> {finding.whyItMatters}
                      </p>
                      <p className="pl-audit-finding-fix">
                        <strong>How to fix:</strong> {finding.howToFix}
                      </p>
                      {finding.codeFix && (
                        <div className="pl-code-fix-wrap">
                          <div className="pl-code-fix-bar">
                            <span className="pl-audit-step-num">SUGGESTED CODE FIX</span>
                            <button
                              type="button"
                              className="pl-btn pl-btn-quiet"
                              onClick={(e) => {
                                e.stopPropagation();
                                void navigator.clipboard
                                  ?.writeText(finding.codeFix ?? '')
                                  .catch(() => {});
                                setCopiedFixKey(pinKey);
                                window.setTimeout(() => setCopiedFixKey(null), 1800);
                              }}
                            >
                              {copiedFixKey === pinKey ? 'Copied' : 'Copy fix'}
                            </button>
                          </div>
                          <pre className="pl-code-fix-pre">
                            <code>{finding.codeFix}</code>
                          </pre>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
