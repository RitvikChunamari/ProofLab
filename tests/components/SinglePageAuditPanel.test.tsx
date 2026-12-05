import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SinglePageAuditPanel } from '../../src/components/SinglePageAuditPanel';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const edgeReport = {
  mode: 'edge-html', page: 'https://example.org/contact',
  checks: ['Page title and language attributes'],
  limitations: ['JavaScript was not run. This is not a full browser audit.'],
  screenshots: [], findings: [{ id: 'missing-title', title: 'Page title is missing', severity: 'serious', userImpact: 'People cannot identify this browser tab.', suggestedFix: 'Add a clear page title.' }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Single page hosted URL audit', () => {
  it('shows a usable public URL field and an honest no-extension explanation on the hosted site', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ mode: 'edge-html' })));
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run page audit' })).toBeEnabled());
    expect(screen.getByLabelText('Page URL')).toBeVisible();
    expect(screen.getByText(/No extension needed/i)).toBeVisible();
    expect(screen.getByText(/our server fetches/i)).toBeVisible();
    expect(screen.getByText(/does not run.*JavaScript/i)).toBeVisible();
    expect(screen.queryByText('Check one page with your AI assistant')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('accepts a dropped web link and submits a single URL to the hosted endpoint', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => json(init?.method === 'POST' ? edgeReport : { mode: 'edge-html' }));
    vi.stubGlobal('fetch', fetcher);
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    const input = screen.getByLabelText('Page URL');
    fireEvent.drop(input, { dataTransfer: { files: [], getData: (type: string) => type === 'text/uri-list' ? '# A browser link\r\nhttps://example.org/contact' : '' } });
    expect(input).toHaveValue('https://example.org/contact');
    await user.click(screen.getByRole('button', { name: 'Run page audit' }));
    expect(await screen.findByRole('heading', { name: 'Page audit results' })).toBeVisible();
    expect(screen.getByText('Hosted HTML check · Automated evidence')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Page title is missing' })).toBeVisible();
    expect(screen.getByText(/JavaScript was not run/)).toBeVisible();
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'POST' && init.body === JSON.stringify({ url: 'https://example.org/contact' }))).toBe(true);
  });

  it('keeps pasted text and allows retry after a server error without claiming results', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'POST' ? json({ error: 'This page blocked the request. Try another public page.' }, 502) : json({ mode: 'edge-html' })));
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    await user.type(screen.getByLabelText('Page URL'), 'https://example.org/contact');
    await user.click(screen.getByRole('button', { name: 'Run page audit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This page blocked the request.');
    expect(screen.getByLabelText('Page URL')).toHaveValue('https://example.org/contact');
    expect(screen.getByRole('button', { name: 'Run page audit' })).toBeEnabled();
    expect(screen.queryByRole('heading', { name: 'Page audit results' })).not.toBeInTheDocument();
  });

  it('preserves reports from a local Playwright-capable dashboard', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => json(init?.method === 'POST' ? { ...edgeReport, mode: 'local-playwright' } : { mode: 'local-playwright' })));
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    await user.type(screen.getByLabelText('Page URL'), 'http://localhost:3000/contact');
    await user.click(screen.getByRole('button', { name: 'Run page audit' }));
    expect(await screen.findByText('Local browser · Automated evidence')).toBeVisible();
  });

  it('rejects a malformed report rather than rendering a fake successful audit', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => json(init?.method === 'POST' ? { ...edgeReport, findings: [null] } : { mode: 'edge-html' })));
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    await user.type(screen.getByLabelText('Page URL'), 'https://example.org/contact');
    await user.click(screen.getByRole('button', { name: 'Run page audit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No usable report');
    expect(screen.queryByRole('heading', { name: 'Page audit results' })).not.toBeInTheDocument();
  });

  it('rejects file drops and keeps the URL field for links only', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ mode: 'edge-html' })));
    render(<SinglePageAuditPanel onSetup={() => {}} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run page audit' })).toBeEnabled());
    fireEvent.drop(screen.getByLabelText('Page URL'), { dataTransfer: { files: [new File(['x'], 'page.html')], getData: () => '' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Drop a web link, not a file.');
  });
});
