# Hosted one-page URL audit

## What was wrong

The public page's one-page tab called `/api/prooflab/audit-page`, but the deployed Worker did not handle that route. It returned the SPA HTML fallback, not a JSON capability or report. The component accepted only `local-playwright`, so it replaced the field with local/MCP setup. Two-URL audits already had a real `/api/prooflab/audit-ab` hosted HTML endpoint.

## This change

The public one-page tab accepts a pasted or dropped HTTP(S) link. The hosted Worker fetches the exact public page and uses the same HTML inspection rules as A/B comparison. It returns plain-language findings, user impact, fixes, checks run, and limitations with `mode: edge-html`. Local browser-capable dashboards can still return `mode: local-playwright`; their reports stay labeled separately. No browser extension is installed or used.

The explanation above the field describes server-side HTML fetching. This is one page, not a site crawl. It does not run the target JavaScript, check the rendered page, measure color contrast or Core Web Vitals, take screenshots, prove keyboard behavior, or replace human testing. HTTP access failures, recognized bot challenges, empty JavaScript-only shells, and non-HTML resources are errors rather than successful audits. It cannot sign in: if a server returns an ordinary HTTP-200 login page, that public login HTML may be inspected instead of the protected page. Challenge detection is heuristic, not a guarantee. A client-rendered app's initial HTML may have very little content to inspect.

## Boundaries

Do not import the separate unfinished local-dashboard backend changes from the old implementation workspace. Do not modify the presentation, video, sacred v1 paths, MCP schemas, or storage. Keep the existing A/B response contract and static deployment architecture. Publish a reviewed source commit plus a commit-pinned `pages-dist` bundle; preview and live tests must use the actual endpoint, not only UI mocks.

## Verification plan

- Red/green component regressions cover the URL field, no-extension/scope copy, dropped links, request payload, edge/local modes, server errors, malformed reports and rejected files.
- Worker contract tests cover the missing route, actual HTML rule output, validation, redirects, resource bounds, API errors, and A/B compatibility.
- Browser tests cover 320/375/768/1440 widths, report rendering, retry, MCP navigation and zero axe violations in the checked states.
- Production smoke checks submit a real public HTML URL, reject a non-HTML URL and a private target, and confirm A/B still works.
