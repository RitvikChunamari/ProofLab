import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';

const originalSha = '9e912cb949dabc636f24d6adde40f376ef01316a';
const buildScript = new URL('../../deploy/build-pages-worker.mjs', import.meta.url);
const build = (sha) => execFileSync(process.execPath, [buildScript.pathname, sha], { encoding: 'utf8' });

test('preserves the exact previously deployed edge service when using its original bundle pin', () => {
  assert.equal(createHash('sha256').update(build(originalSha)).digest('hex'),
    'bc5f73250151cbaa5e4fe94972b09c84a1ab8c51f4528297d5dd79a0ba59cfa8');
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
