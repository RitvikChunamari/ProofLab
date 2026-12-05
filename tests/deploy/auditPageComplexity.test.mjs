import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const workerUrl = new URL('../../deploy/pages-worker.template.mjs', import.meta.url).href;
const probe = `
import worker from ${JSON.stringify(workerUrl)};
const kind = process.argv[1];
const attacks = {
  comment: '<!--' + '<'.repeat(500000) + '-->',
  angles: '<'.repeat(500000),
  buttons: '<button>'.repeat(60000),
  titles: '<title>'.repeat(60000),
  scripts: '<script>'.repeat(60000),
  styles: '<style>'.repeat(60000),
  heads: '<head>'.repeat(60000),
  attributes: '<div role=' + ' '.repeat(500000),
  quotes: '<div data-value="' + '<button>'.repeat(60000),
  roles: '<div ' + 'role= '.repeat(80000) + '>',
  dense: '<span>x</span>'.repeat(40000),
};
const html = '<!doctype html><html><body>Content' + attacks[kind] + '</body></html>';
const saved = globalThis.fetch;
globalThis.fetch = async () => new Response(html, {headers:{'Content-Type':'text/html'}});
try {
 const start = performance.now();
 const response = await worker.fetch(new Request('https://prooflab.pages.dev/api/prooflab/audit-page', {
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://public.example.net/'})
 }), {}, {});
 const result = await response.json();
 console.log(JSON.stringify({kind, status:response.status, ms:performance.now()-start, mode:result.mode, findings:result.findings?.length}));
} finally { globalThis.fetch = saved; }
`;

// An OS-enforced subprocess cutoff catches synchronous stalls that cannot be
// interrupted by AbortController/setTimeout inside the Worker event loop.
for (const kind of ['comment', 'angles', 'buttons', 'titles', 'scripts', 'styles', 'heads', 'attributes', 'quotes', 'roles', 'dense']) {
  test(`bounded source inspection: adversarial ${kind}`, () => {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', probe, kind], {
      encoding: 'utf8', timeout: 2000, killSignal: 'SIGKILL',
    });
    assert.equal(child.error, undefined, `${kind} exceeded subprocess cutoff: ${child.error?.code}`);
    assert.equal(child.status, 0, child.stderr);
    const result = JSON.parse(child.stdout);
    assert.equal(result.status, 200, 'bounded but usable source remains auditable');
    assert.equal(result.mode, 'edge-html');
    assert(result.ms < 1000, `source inspection took ${result.ms} ms`);
    console.log(JSON.stringify(result));
  });
}
