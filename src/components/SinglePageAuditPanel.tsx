import { useEffect, useRef, useState, type FormEvent } from 'react';

const endpoint = '/api/prooflab/audit-page';
const priorities = ['critical', 'serious', 'moderate', 'minor', 'info'] as const;

type Finding = {
  id: string; title: string; severity: typeof priorities[number];
  userImpact: string; suggestedFix: string; viewport?: string; selector?: string;
};
type PageReport = {
  mode: 'local-playwright'; page: string; checks: string[]; limitations: string[];
  findings: Finding[]; screenshots: { viewport: string; src: string }[];
};

export function SinglePageAuditPanel({ onSetup }: { onSetup: () => void }) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<PageReport>();
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const probe = new AbortController();
    void fetch(endpoint, { signal: probe.signal }).then(async (response) => {
      if (!response.ok) return false;
      return (await response.json())?.mode === 'local-playwright';
    }).then((value) => { if (!probe.signal.aborted) setAvailable(value); })
      .catch(() => { if (!probe.signal.aborted) setAvailable(false); });
    return () => { probe.abort(); active.current?.abort(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || active.current) return;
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
      const payload = await response.json();
      if (!response.ok) throw new Error(typeof payload?.error === 'string' ? payload.error : 'The audit could not finish.');
      if (payload?.mode !== 'local-playwright' || !Array.isArray(payload.findings) ||
          !Array.isArray(payload.screenshots) || !Array.isArray(payload.checks) || !Array.isArray(payload.limitations)) {
        throw new Error('No usable report was returned. Try running the audit again.');
      }
      if (!controller.signal.aborted) setReport(payload);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof SyntaxError ? 'The local dashboard did not return a report.' :
        cause instanceof Error ? cause.message : 'The audit could not finish.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      active.current = null;
    }
  }

  return <div className="pl-page-audit">
    {available === false ? <div className="pl-page-setup">
      <h2 className="pl-audit-section-title">Check one page with your AI assistant</h2>
      <p>One-page browser audits do not run on the hosted site. Connect ProofLab to your AI assistant and ask it to audit the exact page URL. The assistant runs the browser checks locally and returns automated evidence, not human test results.</p>
      <button type="button" className="pl-btn pl-btn-secondary" onClick={onSetup}>Set up an AI assistant instead</button>
    </div> : <form className="pl-ab-form" onSubmit={(event) => void submit(event)}>
      <div className="pl-ab-field">
        <label className="pl-ab-label" htmlFor="pl-single-page-url">Page URL</label>
        <div className="pl-page-entry">
          <input id="pl-single-page-url" className="pl-ab-input" type="url" autoComplete="url" placeholder="http://localhost:3000/contact" value={url} onChange={(event) => setUrl(event.target.value)} required disabled={!available || busy} aria-describedby="pl-page-url-hint" />
          <button className="pl-btn pl-btn-primary pl-btn-hero" type="submit" disabled={!available || busy}>{busy ? 'Checking page…' : 'Run page audit'}</button>
        </div>
        <p className="pl-ab-helper" id="pl-page-url-hint">Paste a full link to one page. Use localhost or a site allowed in your ProofLab project settings. Avoid links with private tokens.</p>
      </div>
    </form>}
    <div role="status" className="pl-sr-only">{available === null ? 'Checking for the local dashboard.' : busy ? 'Audit running.' : report ? 'Page audit complete.' : ''}</div>
    {error && <p className="pl-audit-alert" role="alert">{error}</p>}
    {report && <section className="pl-page-report" aria-labelledby="pl-page-report-title">
      <header><h2 id="pl-page-report-title">Page audit results</h2><p className="pl-audit-index">Local browser · Automated evidence</p><p className="pl-ab-site-url">{report.page}</p></header>
      <div>
        <h3>{report.findings.length ? 'What to fix first' : 'No automated findings in this run'}</h3>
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
  </div>;
}
