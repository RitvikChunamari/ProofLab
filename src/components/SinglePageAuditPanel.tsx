import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';

const endpoint = '/api/prooflab/audit-page';
const priorities = ['critical', 'serious', 'moderate', 'minor', 'info'] as const;
type AuditMode = 'edge-html' | 'local-playwright';
type Finding = {
  id: string; title: string; severity: typeof priorities[number];
  userImpact: string; suggestedFix: string; viewport?: string; selector?: string;
};
type PageReport = {
  mode: AuditMode; page: string; checks: string[]; limitations: string[];
  findings: Finding[]; screenshots: { viewport: string; src: string }[];
};

function isPageReport(value: unknown): value is PageReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<PageReport>;
  return (report.mode === 'edge-html' || report.mode === 'local-playwright') &&
    typeof report.page === 'string' &&
    Array.isArray(report.checks) && report.checks.every((item) => typeof item === 'string') &&
    Array.isArray(report.limitations) && report.limitations.every((item) => typeof item === 'string') &&
    Array.isArray(report.findings) && report.findings.every((item) => item &&
      typeof item.id === 'string' && typeof item.title === 'string' && priorities.includes(item.severity) &&
      typeof item.userImpact === 'string' && typeof item.suggestedFix === 'string' &&
      (item.viewport === undefined || typeof item.viewport === 'string') &&
      (item.selector === undefined || typeof item.selector === 'string')) &&
    Array.isArray(report.screenshots) && report.screenshots.every((item) => item &&
      typeof item.viewport === 'string' && typeof item.src === 'string' &&
      item.src.startsWith('/api/prooflab/artifacts/'));
}

export function SinglePageAuditPanel({ onSetup }: { onSetup: () => void }) {
  const [mode, setMode] = useState<AuditMode>('edge-html');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<PageReport>();
  const active = useRef<AbortController | null>(null);
  const local = mode === 'local-playwright';

  useEffect(() => {
    const probe = new AbortController();
    void fetch(endpoint, { signal: probe.signal }).then(async (response) => {
      if (!response.ok) return;
      const payload = await response.json();
      if (!probe.signal.aborted && (payload?.mode === 'edge-html' || payload?.mode === 'local-playwright')) setMode(payload.mode);
    }).catch(() => { /* The submit request can still retry a temporarily unavailable endpoint. */ });
    return () => { probe.abort(); active.current?.abort(); };
  }, []);

  function changeUrl(value: string) {
    setUrl(value);
    setReport(undefined);
    setError('');
  }

  function dropUrl(event: DragEvent<HTMLInputElement>) {
    event.preventDefault();
    if (busy) return;
    if (event.dataTransfer.files.length) { setError('Drop a web link, not a file.'); return; }
    const text = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain');
    const link = text.split(/\r?\n/).find((line) => line.trim() && !line.startsWith('#'))?.trim();
    if (!link) { setError('Drop a full link starting with https:// or http://.'); return; }
    try {
      const parsed = new URL(link);
      if (!['https:', 'http:'].includes(parsed.protocol) || link.length > 2048) throw new Error();
      changeUrl(link);
    } catch { setError('Drop a full link starting with https:// or http://.'); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    setReport(undefined);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }), signal: controller.signal,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string' ? payload.error : 'The audit could not finish. Please try again.';
        throw new Error(message);
      }
      if (!isPageReport(payload)) throw new Error('No usable report was returned. Try running the audit again.');
      if (!controller.signal.aborted) { setReport(payload); setMode(payload.mode); }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof SyntaxError ? 'The audit service did not return a report. Please try again.' :
        cause instanceof Error ? cause.message : 'The audit could not finish. Please try again.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      active.current = null;
    }
  }

  return <div className="pl-page-audit">
    <div className="pl-page-explainer">
      <h2 className="pl-audit-section-title">No extension needed</h2>
      {local ? <p>Your local dashboard opens this page in a browser and runs Playwright and axe checks. Nothing needs to be installed in your browser.</p> : <>
        <p>Paste or drop a public page link below. Our server fetches that page and checks its HTML for missing titles, image descriptions, button labels, and other page-structure issues.</p>
        <p className="pl-ab-helper">This checks one page, not the whole site. It does not run the page’s JavaScript, test clicks, or measure rendered color contrast. No browser extension is used.</p>
      </>}
    </div>
    <form className="pl-ab-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      <div className="pl-ab-field">
        <label className="pl-ab-label" htmlFor="pl-single-page-url">Page URL</label>
        <div className="pl-page-entry">
          <input id="pl-single-page-url" name="page-url" className="pl-ab-input" type="url" autoComplete="url" maxLength={2048} placeholder={local ? 'http://localhost:3000/contact' : 'https://example.com/contact'} value={url} onChange={(event) => changeUrl(event.target.value)} onDragOver={(event) => event.preventDefault()} onDrop={dropUrl} required disabled={busy} aria-describedby="pl-page-url-hint" />
          <button className="pl-btn pl-btn-primary pl-btn-hero" type="submit" disabled={busy}>{busy ? 'Checking page…' : 'Run page audit'}</button>
        </div>
        <p className="pl-ab-helper" id="pl-page-url-hint">{local ? 'Use localhost or a site allowed in your project settings.' : 'Use a full public link starting with https:// or http://. Private and sign-in-only pages cannot be checked here.'} Avoid links with passwords or private tokens.</p>
      </div>
    </form>
    <div role="status" className="pl-sr-only">{busy ? 'Audit running.' : report ? 'Page audit complete.' : ''}</div>
    {error && <p className="pl-audit-alert" role="alert">{error}</p>}
    {report && <section className="pl-page-report" aria-labelledby="pl-page-report-title">
      <header><h2 id="pl-page-report-title">Page audit results</h2><p className="pl-audit-index">{report.mode === 'edge-html' ? 'Hosted HTML check' : 'Local browser'} · Automated evidence</p><p className="pl-ab-site-url">{report.page}</p></header>
      <div>
        <h3>{report.findings.length ? 'What to fix first' : 'No findings in the checks that ran'}</h3>
        {!report.findings.length && <p>This is not proof that the page has no accessibility or usability problems. Review the limits below.</p>}
        {!!report.findings.length && <ol className="pl-page-findings">
          {[...report.findings].sort((a, b) => priorities.indexOf(a.severity) - priorities.indexOf(b.severity)).map((finding, index) => <li key={`${finding.id}-${index}`}>
            <span className="pl-page-severity" data-severity={finding.severity}>{finding.severity}</span>
            <h4>{finding.title}</h4>
            <p>{finding.userImpact}</p>
            <p><strong>How to fix:</strong> {finding.suggestedFix}</p>
            {(finding.viewport || finding.selector) && <code>{[finding.viewport, finding.selector].filter(Boolean).join(' · ')}</code>}
          </li>)}
        </ol>}
      </div>
      <div className="pl-page-scope"><div><h3>What ran</h3><ul>{report.checks.map((item) => <li key={item}>{item}</li>)}</ul></div><div><h3>What this doesn’t prove</h3><ul>{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul></div></div>
      {!!report.screenshots.length && <div className="pl-audit-shot-grid">{report.screenshots.map(({ src, viewport }) => <figure className="pl-audit-shot-figure" key={src}><figcaption className="pl-audit-shot-caption">{viewport.startsWith('mobile') ? 'Mobile' : 'Desktop'} capture</figcaption><img className="pl-audit-shot-img" src={src} alt={`Audited page at ${viewport}`} loading="lazy" /></figure>)}</div>}
    </section>}
    <div className="pl-page-more"><p>Need to test clicks, keyboard use, and the rendered page?</p><button type="button" className="pl-btn pl-btn-secondary" onClick={onSetup}>Connect an AI assistant</button></div>
  </div>;
}
