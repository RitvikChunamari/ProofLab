import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import worker from '../../deploy/pages-worker.template.mjs';

const origin = 'https://prooflab.pages.dev';
const fixture = '<!doctype html><html><head></head><body><h1>Fixture</h1><img src="hero.png"><button></button></body></html>';
const htmlResponse = (html = fixture, init = {}) => new Response(html, {
  ...init, headers: { 'Content-Type': 'text/html; charset=utf-8', ...init.headers },
});
const request = (body, init = {}) => new Request(`${origin}/api/prooflab/audit-page`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body), ...init,
});
async function withFetch(mock, run) {
  const saved = globalThis.fetch;
  const savedCaches = globalThis.caches;
  globalThis.fetch = mock;
  globalThis.caches = { default: { match: async () => htmlResponse('SPA fallback'), put: async () => {} } };
  try { return await run(); } finally {
    globalThis.fetch = saved;
    if (savedCaches === undefined) delete globalThis.caches;
    else globalThis.caches = savedCaches;
  }
}

test('rejects unsafe URLs and malformed input before any network request', async () => {
  const unsafe = [
    undefined, null, 12, {}, [], '', '/relative', 'not a URL', 'ftp://public.example.net/file',
    'https://user:secret@public.example.net/', 'https://public.example.net:8443/',
    'http://localhost/', 'http://localhost./', 'http://a.localhost/', 'http://app.local/',
    'http://metadata.google.internal/', 'http://intranet/', 'http://router.lan/',
    'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f000001/',
    'http://0177.0.0.1/', 'http://0.0.0.0/', 'http://10.1.2.3/', 'http://172.16.2.3/',
    'http://192.168.1.1/', 'http://169.254.169.254/', 'http://100.64.1.1/',
    'http://192.0.0.1/', 'http://192.0.2.1/', 'http://192.88.99.1/',
    'http://198.18.1.1/', 'http://198.51.100.1/', 'http://203.0.113.1/',
    'http://224.0.0.1/', 'http://240.0.0.1/', 'http://255.255.255.255/',
    'http://[::]/', 'http://[::1]/', 'http://[fc00::1]/', 'http://[febf::1]/',
    'http://[ff02::1]/', 'http://[2001:db8::1]/', 'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/', 'http://[0:0:0:0:0:ffff:a00:1]/',
  ];
  let calls = 0;
  await withFetch(async () => { calls++; return htmlResponse(); }, async () => {
    for (const url of unsafe) {
      const res = await worker.fetch(request({ url }), {}, {});
      assert.equal(res.status, 400, `blocked ${JSON.stringify(url)}`);
      const error = await res.json();
      assert.equal(typeof error.error, 'string');
      assert(!('findings' in error));
      assert(!JSON.stringify(error).includes('secret'));
    }
    assert.equal(calls, 0);
  });
});

test('rejects invalid JSON, wrong media types and oversized request streams', async () => {
  await withFetch(() => { throw new Error('No target fetch expected'); }, async () => {
    const cases = [
      [request({}, { body: '{bad' }), 400],
      [request({}, { body: 'null' }), 400],
      [request({}, { body: '[]' }), 400],
      [request({}, { headers: { 'Content-Type': 'text/plain' } }), 415],
      [request({}, { body: JSON.stringify({ url: 'https://public.example.net', extra: 'a'.repeat(8192) }) }), 413],
      [request({}, { headers: { 'Content-Type': 'application/json', 'Content-Length': '8193' } }), 413],
    ];
    let cancelled = false;
    let sent = 0;
    const stream = new ReadableStream({
      pull(controller) { sent++; controller.enqueue(new Uint8Array(4096).fill(32)); },
      cancel() { cancelled = true; },
    });
    cases.push([new Request(`${origin}/api/prooflab/audit-page`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': '2' },
      body: stream, duplex: 'half',
    }), 413]);
    for (const [req, expected] of cases) {
      const res = await worker.fetch(req, {}, {});
      assert.equal(res.status, expected);
      assert.equal(typeof (await res.json()).error, 'string');
    }
    assert(cancelled, 'oversized input is cancelled rather than buffered fully');
    assert(sent <= 4, 'bounded stream consumption');
  });
});

test('follows at most three validated redirects and returns the final exact page', async () => {
  const seen = [];
  await withFetch(async (url, options) => {
    seen.push(String(url));
    assert.equal(options.redirect, 'manual');
    return seen.length <= 3
      ? htmlResponse('', { status: 302, headers: { Location: `/step${seen.length}?q=kept#discard` } })
      : htmlResponse();
  }, async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/start' }), {}, {});
    assert.equal(res.status, 200);
    assert.equal((await res.json()).page, 'https://public.example.net/step3?q=kept');
    assert.equal(seen.length, 4);
  });
});

test('blocks unsafe redirect destinations before fetching them and caps redirect chains', async () => {
  for (const destination of ['http://127.1/', 'http://[::ffff:7f00:1]/', 'http://metadata.google.internal/',
    'https://name:secret@public.example.net/', 'https://public.example.net:9999/', 'file:///etc/passwd']) {
    let calls = 0;
    await withFetch(async () => { calls++; return htmlResponse('', { status: 302, headers: { Location: destination } }); }, async () => {
      const res = await worker.fetch(request({ url: 'https://public.example.net/start' }), {}, {});
      assert.equal(res.status, 400);
      const body = await res.json();
      assert(!('findings' in body));
      assert(!JSON.stringify(body).includes('secret'));
      assert.equal(calls, 1);
    });
  }
  let calls = 0;
  await withFetch(async () => { calls++; return htmlResponse('', { status: 301, headers: { Location: '/loop' } }); }, async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/start' }), {}, {});
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /redirect/i);
    assert.equal(calls, 4, 'no more than three redirects followed');
  });
});

test('rejects failed, non-HTML, bot challenge, empty and JavaScript-only responses without findings', async () => {
  const cases = [
    [htmlResponse('<html><body>Not found</body></html>', { status: 404 }), /HTTP|status/i],
    [htmlResponse('<html><body>Unavailable</body></html>', { status: 503 }), /HTTP|status/i],
    [new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }), /HTML/i],
    [new Response('{"result":1}', { headers: { 'Content-Type': 'application/json' } }), /HTML/i],
    [new Response(fixture), /HTML/i],
    [htmlResponse('%PDF-1.4'), /HTML/i],
    [htmlResponse('{"result":1}'), /HTML/i],
    [htmlResponse('<html><title>Just a moment...</title><body>Checking your browser</body></html>'), /challenge|bot/i],
    [htmlResponse('<html><body>Verify you are human</body></html>'), /challenge|bot/i],
    [htmlResponse(''), /empty|HTML/i],
    [htmlResponse('<html><head><title>App</title></head><body><div id="root"></div><script src="app.js"></script></body></html>'), /empty|JavaScript/i],
    [htmlResponse('', { status: 302 }), /redirect/i],
  ];
  for (const [response, errorPattern] of cases) {
    await withFetch(async () => response, async () => {
      const res = await worker.fetch(request({ url: 'https://public.example.net/?token=never-echo' }), {}, {});
      assert(res.status >= 400, `must fail for ${response.status} ${response.headers.get('content-type')}`);
      const body = await res.json();
      assert.match(body.error, errorPattern);
      assert(!('findings' in body));
      assert(!JSON.stringify(body).includes('never-echo'));
    });
  }
});

test('bounds HTML bytes while reading and cancels rather than truncating into a success', async () => {
  let sent = 0;
  let cancelled = false;
  const response = new Response(new ReadableStream({
    pull(controller) {
      if (sent === 20) return controller.close();
      sent++; controller.enqueue(new Uint8Array(100000).fill(65));
    },
    cancel() { cancelled = true; },
  }), { headers: { 'Content-Type': 'text/html', 'Content-Length': '1' } });
  await withFetch(async () => response, async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/' }), {}, {});
    assert.equal(res.status, 422);
    assert.match((await res.json()).error, /large|limit/i);
    assert(cancelled);
    assert(sent <= 8, 'at most limit plus one stream chunk/prefetch');
  });
  await withFetch(async () => htmlResponse(fixture, { headers: { 'Content-Length': '600001' } }), async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/' }), {}, {});
    assert.equal(res.status, 422);
  });
});

test('unknown API routes and unsupported methods return JSON, never SPA HTML', async () => {
  await withFetch(() => { throw new Error('No network'); }, async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD']) {
      const res = await worker.fetch(new Request(`${origin}/api/prooflab/audit-page`, { method }), {}, {});
      assert.equal(res.status, 405);
      assert.equal(typeof (await res.json()).error, 'string');
    }
    for (const path of ['/api/prooflab/not-real', '/api/prooflab/audit-page/']) {
      const res = await worker.fetch(new Request(`${origin}${path}`), {}, {});
      assert.equal(res.status, 404);
      assert.match(res.headers.get('content-type'), /application\/json/);
      assert.equal(typeof (await res.json()).error, 'string');
    }
  });
});

async function withDeadlineClock(run) {
  const savedSet = globalThis.setTimeout;
  const savedClear = globalThis.clearTimeout;
  const timers = [];
  const cleared = [];
  globalThis.setTimeout = (callback, delay) => { const timer = { callback, delay }; timers.push(timer); return timer; };
  globalThis.clearTimeout = (timer) => cleared.push(timer);
  try { return await run({ timers, cleared }); } finally {
    globalThis.setTimeout = savedSet;
    globalThis.clearTimeout = savedClear;
  }
}

test('one 8-second deadline covers request input, target headers and streamed HTML; cancels on timeout', async () => {
  for (const stage of ['request', 'fetch', 'response']) {
    let cancelled = false;
    let fetchCalls = 0;
    let signal;
    const stream = new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode(stage === 'request' ? '{"url":' : '<html><body>Partial')); },
      cancel() { cancelled = true; },
    });
    const req = stage === 'request' ? request({}, { body: stream, duplex: 'half' }) : request({ url: 'https://public.example.net/' });
    await withFetch(async (_url, options) => {
      fetchCalls++; signal = options.signal;
      return stage === 'fetch' ? new Promise(() => {}) : new Response(stream, { headers: { 'Content-Type': 'text/html' } });
    }, async () => withDeadlineClock(async ({ timers, cleared }) => {
      const pending = worker.fetch(req, {}, {});
      await setImmediate();
      assert.equal(timers.length, 1, `${stage} has a single overall deadline`);
      assert.equal(timers[0].delay, 8000);
      timers[0].callback();
      const res = await pending;
      assert.equal(res.status, 504);
      assert.match((await res.json()).error, /8.second|timed out/i);
      assert.deepEqual(cleared, [timers[0]]);
      if (stage === 'request') assert.equal(fetchCalls, 0);
      else assert.equal(signal.aborted, true);
      if (stage !== 'fetch') assert(cancelled, `${stage} stream cancelled`);
    }));
  }
});

test('redirects share a deadline and successful requests clear it', async () => {
  let calls = 0;
  await withFetch(async () => ++calls === 1 ? htmlResponse('', { status: 307, headers: { Location: '/final' } }) : htmlResponse(), async () => {
    await withDeadlineClock(async ({ timers, cleared }) => {
      const res = await worker.fetch(request({ url: 'https://public.example.net/start' }), {}, {});
      assert.equal(res.status, 200);
      assert.equal(timers.length, 1, 'deadline is not reset at redirects');
      assert.deepEqual(cleared, [timers[0]]);
    });
  });
});

test('network errors never echo raw errors, stack traces or URL secrets', async () => {
  await withFetch(async () => { throw new Error('secret-token https://name:password@public.example.net/?token=sensitive'); }, async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/?token=sensitive' }), {}, {});
    assert.equal(res.status, 502);
    const text = await res.text();
    assert(!/secret-token|password|sensitive|stack/.test(text));
    assert.equal(typeof JSON.parse(text).error, 'string');
  });
});

test('best-effort isolate limiter caps per-IP requests and expires its bounded buckets', async () => {
  const { default: limitedWorker } = await import('../../deploy/pages-worker.template.mjs?limiter-contract');
  const savedNow = Date.now;
  let now = 100000;
  Date.now = () => now;
  let calls = 0;
  const req = (ip) => request({ url: 'https://public.example.net/' }, {
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
  });
  try {
    await withFetch(async () => { calls++; return htmlResponse(); }, async () => {
      for (let i = 0; i < 10; i++) assert.equal((await limitedWorker.fetch(req('198.51.100.50'), {}, {})).status, 200);
      const blocked = await limitedWorker.fetch(req('198.51.100.50'), {}, {});
      assert.equal(blocked.status, 429);
      assert.match((await blocked.json()).error, /too many|try again/i);
      assert.equal(calls, 10, 'rate-limited request never fetches');
      assert.equal((await limitedWorker.fetch(req('198.51.100.51'), {}, {})).status, 200);
      now += 60001;
      assert.equal((await limitedWorker.fetch(req('198.51.100.50'), {}, {})).status, 200);
      const capability = await limitedWorker.fetch(new Request(`${origin}/api/prooflab/audit-page`), {}, {});
      assert.equal(capability.status, 200);
    });
  } finally { Date.now = savedNow; }
});

test('limiter map refuses new buckets at capacity rather than growing without bound', async () => {
  const { default: limitedWorker } = await import('../../deploy/pages-worker.template.mjs?limiter-capacity');
  const req = (ip) => request({}, { headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip } });
  await withFetch(() => { throw new Error('Invalid inputs never fetched'); }, async () => {
    for (let i = 0; i < 1024; i++) assert.equal((await limitedWorker.fetch(req(`client-${i}`), {}, {})).status, 400);
    assert.equal((await limitedWorker.fetch(req('one-too-many'), {}, {})).status, 429);
    assert.equal((await limitedWorker.fetch(req('client-0'), {}, {})).status, 400, 'existing buckets are retained');
  });
});

test('same-origin URLs fetch the exact path and never forward request credentials', async () => {
  const calls = [];
  await withFetch(async (url, options) => { calls.push([String(url), options]); return htmlResponse(); }, async () => {
    const res = await worker.fetch(request({ url: `${origin}/results?view=one` }, {
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer never-forward', Cookie: 'session=private' },
    }), {}, {});
    assert.equal(res.status, 200);
    assert.equal((await res.json()).page, `${origin}/results?view=one`);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], `${origin}/results?view=one`);
    const headers = new Headers(calls[0][1].headers);
    assert.equal(headers.has('authorization'), false);
    assert.equal(headers.has('cookie'), false);
    assert.equal(headers.has('referer'), false);
    assert.equal(calls[0][1].credentials, 'omit');
  });
});

test('accepts public default-port HTTP(S), XHTML, and a clean HTML page with zero observations', async () => {
  const clean = '<html lang="en"><head><title>Clean</title><meta name="viewport" content="width=device-width"></head><body><a href="#main">Skip to main</a><main id="main"><h1>Clean</h1></main></body></html>';
  for (const url of ['http://public.example.net:80/page', 'https://public.example.net:443/page', 'https://8.8.8.8/page']) {
    await withFetch(async () => new Response(clean, { headers: { 'Content-Type': 'application/xhtml+xml; charset=utf-8' } }), async () => {
      const res = await worker.fetch(request({ url }), {}, {});
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.findings, []);
      assert.deepEqual(body.screenshots, []);
      assert.equal(body.page, new URL(url).toString());
    });
  }
});

test('linear one-page inspection preserves ordinary legacy rule outputs and explanations', async () => {
  const samples = [
    '<html><body><button></button><img src="x"><div role="dialog"></div><p>Save 20% and get 30%</p></body></html>',
    '<html lang="en"><head><title>Good</title><meta name="viewport" content="width=device-width"></head><body><a href="#main">Skip to main content</a><main id="main"><h1>Good</h1><button>Continue</button><img alt="Example" src="x"></main></body></html>',
    '<!DOCTYPE html><HTML lang="en"><head><title>Dialogs</title><style>body { color: black }</style><script>const ready = true;</script></head><body><main><h1>Dialogs</h1><dialog aria-label="Named">Content</dialog><div role="alertdialog" aria-modal="true" aria-labelledby="name">Named</div><button aria-label="Open"><svg></svg></button><button><span>Continue</span></button><img alt=""></main></body></HTML>',
  ];
  for (const html of samples) {
    await withFetch(async () => htmlResponse(html), async () => {
      const single = await worker.fetch(request({ url: 'https://public.example.net/' }), {}, {});
      assert.equal(single.status, 200);
      const singleBody = await single.json();
      const ab = await worker.fetch(new Request(`${origin}/api/prooflab/audit-ab`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urlA: 'https://public.example.net/', urlB: 'https://public.example.net/' }),
      }), {}, {});
      assert.equal(ab.status, 200);
      const legacy = (await ab.json()).siteA.findings.filter((finding) => finding.category !== 'performance');
      assert.deepEqual(singleBody.findings, legacy.map((finding) => ({
        id: finding.id, title: 'HTML observation: ' + finding.title, severity: finding.severity,
        userImpact: finding.whyItMatters, suggestedFix: finding.howToFix,
      })));
    });
  }
});

// Top-level tests run serially: each fetch injection is restored, never live DNS.
test('single-page route advertises HTML-only capability without fetching', async () => {
  await withFetch(() => { throw new Error('Must not fetch assets or target'); }, async () => {
    const res = await worker.fetch(new Request(`${origin}/api/prooflab/audit-page`), {}, {});
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal((await res.json()).mode, 'edge-html');
  });
});

test('single-page POST maps real HTML observations into UI contract, not browser evidence', async () => {
  const calls = [];
  await withFetch(async (url, options) => { calls.push([String(url), options]); return htmlResponse(); }, async () => {
    const res = await worker.fetch(request({ url: 'https://public.example.net/path#section' }), {}, {});
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.mode, 'edge-html');
    assert.equal(body.page, 'https://public.example.net/path');
    assert.deepEqual(body.screenshots, []);
    assert(body.checks.length > 0 && body.checks.every((item) => typeof item === 'string'));
    const limitations = body.limitations.join(' ');
    for (const pattern of [/HTML/i, /JavaScript/i, /keyboard/i, /contrast/i, /screenshot/i, /human/i, /one.*URL/i, /extension/i, /WCAG/i]) {
      assert.match(limitations, pattern);
    }
    assert(body.findings.length > 0);
    const lang = body.findings.find((finding) => finding.id === 'edge-html-lang');
    assert.match(lang.userImpact, /Screen readers/);
    assert.match(lang.suggestedFix, /lang=/);
    for (const finding of body.findings) {
      for (const key of ['id', 'title', 'severity', 'userImpact', 'suggestedFix']) assert.equal(typeof finding[key], 'string');
      for (const key of ['screenshot', 'screenshotPath', 'caughtBeyondStaticScanners', 'verified', 'wcagCriterion']) assert.equal(key in finding, false);
    }
    assert.equal(calls.length, 1, 'one exact URL; no crawl, asset fetch or browser');
    assert.equal(calls[0][0], body.page);
    assert.equal(calls[0][1].redirect, 'manual');
  });
});
