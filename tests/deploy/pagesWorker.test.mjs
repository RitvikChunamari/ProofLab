import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';

const originalSha = '9e912cb949dabc636f24d6adde40f376ef01316a';
const buildScript = new URL('../../deploy/build-pages-worker.mjs', import.meta.url);
const build = (sha) => execFileSync(process.execPath, [buildScript.pathname, sha], { encoding: 'utf8' });

test('preserves the hosted A/B HTML engine and v2 response contract with a new endpoint present', async () => {
  const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(build(originalSha)).toString('base64')}`);
  const originalFetch = globalThis.fetch;
  const requested = [];
  const bad = '<html><body><button></button><img src="x"><div role="dialog"></div><p>Save 20% and get 30%</p></body></html>';
  const good = '<html lang="en"><head><title>Good</title><meta name="viewport" content="width=device-width"></head><body><a href="#main">Skip to main content</a><main id="main"><h1>Good</h1><button>Continue</button><img alt="Example" src="x"></main></body></html>';
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(String(url).includes('/version-a') ? bad : good, { headers: { 'Content-Type': 'text/html' } });
  };
  try {
    const response = await worker.fetch(new Request('https://prooflab.pages.dev/api/prooflab/audit-ab', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urlA: 'https://public.example.net/version-a', urlB: 'https://public.example.net/version-b', labelA: 'Before', labelB: 'After', userGoal: 'Compare markup' }),
    }), {}, {});
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.schemaVersion, '2.0');
    assert.equal(body.auditMode, 'edge-html');
    assert.equal(body.verdict, 'B_FEWER_ISSUES');
    assert.equal(body.userGoal, 'Compare markup');
    assert.equal(body.siteA.label, 'Before');
    assert.equal(body.siteB.label, 'After');
    assert.deepEqual(body.siteA.findings.map((finding) => finding.id), [
      'edge-html-lang', 'edge-doc-title', 'edge-mobile-viewport', 'edge-main-landmark',
      'edge-skip-link', 'edge-missing-h1', 'edge-unlabeled-buttons', 'edge-missing-alt',
      'edge-modal-markup', 'edge-contradictory-copy',
    ]);
    assert.equal(body.siteA.totalIssueCount, body.siteA.findings.length);
    assert.equal(body.siteA.accessibilityIssueCount + body.siteA.uxIssueCount, body.siteA.totalIssueCount);
    assert.equal(body.siteA.caughtBeyondStaticScannersCount, 2);
    assert.equal(body.siteB.totalIssueCount, 0);
    for (const finding of body.siteA.findings) {
      for (const key of ['ruleId', 'severity', 'category', 'title', 'whyItMatters', 'howToFix', 'codeFix']) assert.equal(typeof finding[key], 'string');
      assert.equal(typeof finding.wcagCriterion.id, 'string');
    }
    assert.deepEqual(requested, ['https://public.example.net/version-a', 'https://public.example.net/version-b']);
  } finally { globalThis.fetch = originalFetch; }
});

test('rejects missing, abbreviated, or malformed pins', () => {
  for (const sha of ['', '9e912cb', '../main', 'Z'.repeat(40)]) {
    assert.notEqual(spawnSync(process.execPath, [buildScript.pathname, sha]).status, 0);
  }
});

test('serves deep links and typed assets using only the exact new commit', async () => {
  const sha = 'a'.repeat(40);
  const source = build(sha);
  const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const requested = [];
  const cacheKeys = [];
  const pending = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(String(url).endsWith('.css') ? 'body{}' : '<html>ProofLab</html>');
  };
  globalThis.caches = { default: {
    match: async (url) => { cacheKeys.push(String(url)); return undefined; },
    put: async () => {},
  } };
  try {
    const ctx = { waitUntil: (p) => pending.push(p) };
    const page = await worker.fetch(new Request('https://prooflab.pages.dev/audits'), {}, ctx);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const css = await worker.fetch(new Request('https://prooflab.pages.dev/assets/example.css'), {}, ctx);
    assert.match(css.headers.get('content-type'), /text\/css/);
    assert.match(css.headers.get('cache-control'), /immutable/);
    assert.deepEqual(requested, [
      `https://raw.githubusercontent.com/RitvikChunamari/ProofLab/${sha}/index.html`,
      `https://raw.githubusercontent.com/RitvikChunamari/ProofLab/${sha}/assets/example.css`,
    ]);
    assert(cacheKeys.every((url) => url.includes(`/__edge_v5/${sha.slice(0, 8)}/`)));
    const audits = await worker.fetch(new Request('https://prooflab.pages.dev/api/prooflab/audits'), {}, ctx);
    assert.equal((await audits.json()).mode, 'public-edge');
    const blocked = await worker.fetch(new Request('https://prooflab.pages.dev/api/prooflab/audit-ab', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urlA: 'http://127.0.0.1:8000', urlB: 'https://prooflab.pages.dev' }),
    }), {}, ctx);
    assert.equal(blocked.status, 400);
    assert.equal(requested.length, 2, 'private target never fetched');
    await Promise.all(pending);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) delete globalThis.caches;
    else globalThis.caches = originalCaches;
  }
});
