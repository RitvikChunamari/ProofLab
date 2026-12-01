import { useMemo, useState, type FormEvent } from 'react';
import { PrecisionMetricValue } from './PrecisionMetricValue';

export interface AbAuditFinding {
  id: string;
  severity: 'critical' | 'serious' | 'moderate' | 'minor';
  category: 'accessibility' | 'mobile' | 'clarity' | 'performance';
  title: string;
  whyItMatters: string;
  howToFix: string;
  detail?: string;
}

export interface AbSiteResult {
  label: string;
  url: string;
  statusCode?: number;
  responseMs: number | null;
  pageBytes: number | null;
  accessibilityIssueCount: number;
  uxIssueCount: number;
  totalIssueCount: number;
  highlights: string[];
  findings: AbAuditFinding[];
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
    const list: Array<{ side: 'A' | 'B'; sideLabel: string; finding: AbAuditFinding }> = [];
    if (sideFilter === 'all' || sideFilter === 'A') {
      for (const finding of result.siteA.findings) {
        list.push({ side: 'A', sideLabel: result.siteA.label, finding });
      }
    }
    if (sideFilter === 'all' || sideFilter === 'B') {
      for (const finding of result.siteB.findings) {
        list.push({ side: 'B', sideLabel: result.siteB.label, finding });
      }
    }
    return list;
  }, [result, sideFilter]);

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
          </div>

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
                {combinedFindings.map(({ side, sideLabel, finding }) => (
                  <li
                    key={`${side}-${finding.id}`}
                    className="pl-audit-finding-card"
                  >
                    <div className="pl-audit-finding-head">
                      <div className="pl-audit-finding-badges">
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
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
