# Website-only release — December 4, 2026

## Scope

This release publishes the approved pink/white/black redesign and Public Sans typography. It preserves the blinded test specimens, domain, runner, storage, MCP tools, and existing hosted A/B HTML audit service. The single-page tab offers MCP setup when a local browser endpoint is unavailable; it does not claim to run Playwright on Cloudflare.

The separate `single-page-audit` development workspace contains unfinished local-backend changes. Those `packages/*` changes and their failing regression test are **not in this release**. A successful website deployment must not be described as a release of that backend.

## Deployment architecture

The existing Pages project is `prooflab`, production branch `main`. It is a Direct Upload project, not an automatic Git build. Pushing GitHub alone does not update production.

- `main`: reviewed source.
- `pages-dist`: production Vite output, excluding source maps, with ordinary fast-forward commits.
- Pages Worker: exact prior deployed worker, recovered from the full deployment record, with only its `PAGES_SHA` pin replaced. It proxies immutable built assets from that exact GitHub commit and retains `/api/prooflab/audit-ab` and `/api/prooflab/audits`.
- `deploy/pages-worker.template.mjs`: preserved Worker template.
- `node deploy/build-pages-worker.mjs <40-character-pages-dist-SHA>`: emits the deployment module; rejects malformed or abbreviated pins.
- `node --test tests/deploy/pagesWorker.test.mjs`: verifies historical byte parity, exact pinning, deep routes, asset types/caching, and existing private-target rejection.

Do not replace this Worker with a static-only upload. No Cloudflare credentials belong in this repository. Use the authenticated Cloudflare connection and multipart deployment API. Explicit fields: `manifest={}`, a preview or production `branch`, exact source `commit_hash`, `commit_dirty=false`, and `_worker.js` with module content type. Read the deployment back, verify the preview in a real browser, then deploy the same Worker to production and verify `https://prooflab.pages.dev`.

## Verification

Run `npm ci --ignore-scripts`, `npm run build:all`, `npm run test:all`, `npm run typecheck:v2`, `PROOFLAB_PORT=4192 npm run test:e2e`, the deployment tests, and secret/diff checks. Use an isolated release worktree so unfinished backend files cannot leak into the commit or build. Confirm no diff in `src/specimens`, `src/styles/specimens.css`, `src/domain`, `src/runner`, `src/storage`, or `packages`.

Known inherited dependency advisories remain: `npm ci` reports four (one moderate, one high, two critical); production-dependency audit reports one high in Zod. This theme release does not silently make a breaking Zod upgrade or claim a clean dependency audit. Local Playwright tests and browser checks do not certify full accessibility or human usability.
