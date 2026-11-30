# ProofLab — Sharing, Privacy, and Static Deployment Guide

ProofLab is built as a privacy-first static single-page web application. By default, **zero outbound network requests** leave the participant's browser: all fonts are self-hosted in the static bundle, and all session telemetry is stored strictly inside the participant's browser under `localStorage` key `prooflab.sessions.v1` (with automatic quarantine recovery on corrupted JSON and an in-memory per-tab fallback if storage is blocked or full).

If you only need single-browser testing or local cohort exports (`prooflab-results-v1.json`), no backend is required. If you want **multi-participant cross-device aggregation**, you must explicitly provision a backend API and database and configure an optional shared collection endpoint.

---

## 1. Building and Deploying the Static Web App

### Build Output

```bash
npm ci
npm run typecheck
npm test
npm run build
```

`npm run build` outputs the production static bundle to `dist/`. Every JavaScript, CSS, and font asset is self-contained inside `dist/` with no runtime dependencies on third-party CDNs or analytics scripts.

### Hosting Options

#### GitHub Pages
- Deploy the contents of `dist/` to the `gh-pages` branch or via the official `actions/deploy-pages` GitHub Actions workflow.
- If serving from a repository subpath (for example `https://username.github.io/ProofLab/`), build with the matching Vite `--base=/ProofLab/` path so asset URLs resolve accurately.

#### Cloudflare Pages
- Framework preset: `Vite` (or `None`).
- Build command: `npm run build`
- Build output directory: `dist`

#### Netlify
- Build command: `npm run build`
- Publish directory: `dist`
- Optionally set strict security headers in `_headers` (e.g., `Content-Security-Policy` restricting `connect-src` to `'self'` plus your optional shared endpoint origin if enabled).

#### Static Nginx
Serve `dist/` directly as static files with cache headers on hashed `/assets/*` files and `no-cache` on `index.html`:

```nginx
server {
  listen 443 ssl http2;
  server_name prooflab.example.org;

  root /var/www/prooflab/dist;
  index index.html;

  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files $uri =404;
  }

  location / {
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /index.html;
  }
}
```

---

## 2. Honest Note on Multi-Participant Cross-Device Aggregation

ProofLab's static client **never fakes or simulates cross-device aggregation**. When `endpointUrl` is unset:

- `getSharedCollectionStatus()` reports `configured: false` and `endpointOrigin: null`.
- `submitSessionToSharedBackend()` returns `{ submitted: false, mode: 'local_only', ... }` without issuing any network call.
- The Results cohort summary reflects **only** sessions recorded in the current browser (`localStorage`, or current tab memory during `memory_fallback`).

To collect and aggregate sessions across separate participants, browsers, or devices, you must provision a dedicated backend API and durable data store (for example, Cloudflare Workers + D1, Fastify + Postgres, or an internal collection service) implementing the contract below.

---

## 3. Optional Privacy-Conscious Shared Backend Contract

ProofLab includes `src/storage/sharedBackendAdapter.ts`, which sends minimal, de-identified session aggregates only when a valid endpoint is explicitly configured via `SharedBackendConfig.endpointUrl`.

### Allowed Endpoint Protocols

To protect participant telemetry in transit, `validateEndpointUrl` enforces:

- `https://...` for all remote endpoints, **or**
- `http://localhost...` / `http://127.0.0.1...` strictly for local development and integration testing.
- Remote `http://`, `ftp://`, malformed URLs, or URLs containing embedded `username:password@` credentials are rejected locally without issuing a network request (`mode: 'shared_endpoint_error'`).

### Request Format

- **Method:** `POST`
- **Headers:** `Content-Type: application/json`
- **Credentials mode:** `credentials: 'omit'` (never transmits browser cookies or HTTP auth)
- **Body (`SharedSubmissionPayload`):**

```json
{
  "schemaVersion": 1,
  "studyId": "vespera-espresso-v1",
  "sessionId": "exp-001",
  "presentationOrder": "AB",
  "variantA": {
    "status": "completed",
    "elapsedMs": 12400,
    "incorrectClickCount": 3,
    "testedFirst": true
  },
  "variantB": {
    "status": "completed",
    "elapsedMs": 3150,
    "incorrectClickCount": 0,
    "testedFirst": false
  }
}
```

### Privacy Minimization Guarantees

Before sending, `submitSessionToSharedBackend` strips:
- All raw ISO wall-clock timestamps (`createdAtIso`, `startedAtIso`, `endedAtIso`)
- Individual click trace arrays (`incorrectClicks`) and element labels/reasons
- Any browser fingerprint, cookie, or personal metadata

### Server Response Contract

- **`2xx` (e.g. `200 OK`, `201 Created`, `202 Accepted`):** Client returns `{ submitted: true, mode: 'shared_endpoint', statusCode }`.
- **Non-`2xx` or network/CORS error:** Client never fakes success; it catches errors gracefully and returns `{ submitted: false, mode: 'shared_endpoint_error', reason }`.

### Required Backend Security & Privacy Controls

Any endpoint receiving ProofLab submissions should enforce:

1. **TLS Termination:** Serve exclusively over HTTPS in production (HSTS recommended).
2. **Strict CORS Policy:** Allow only your deployed ProofLab origin via `Access-Control-Allow-Origin: https://your-prooflab-origin.example`, allow `POST` and `OPTIONS`, allow `Content-Type` header, and do **not** enable `Access-Control-Allow-Credentials: true`.
3. **No Cookies or IP/UA Logging:** Do not set `Set-Cookie` headers, and configure reverse proxies/API handlers not to persist raw client IP addresses or `User-Agent` strings alongside `sessionId`.
4. **Rate Limiting & Payload Validation:** Apply per-IP burst rate limiting at the edge/reverse proxy, reject payloads larger than a small size cap (e.g., `4 KB`), and validate `schemaVersion === 1`, finite non-negative `elapsedMs`, integer `incorrectClickCount >= 0`, and enum fields server-side before writing to storage.
5. **No Secrets in Client Bundles:** Never place API keys, write tokens, or bearer secrets in client-side Vite environment variables (`VITE_*`) or static assets; client bundles are public to every browser visitor. Use origin checks, rate limiting, and schema validation (or signed single-study participant links issued out-of-band if restricted access is needed).

---

## 4. Ready-to-Use Free Hosting Configurations Included in Repo

ProofLab ships pre-configured SPA fallback routes and security headers so deep links (`/presentation`, `/results`) work directly on free static hosts:

- **[`public/_redirects`](../public/_redirects)** (Cloudflare Pages & Netlify): rewrites all routes (`/*`) cleanly to `/index.html` with status `200`, automatically copied into `dist/_redirects` during `npm run build`.
- **[`public/_headers`](../public/_headers)** (Cloudflare Pages & Netlify): sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and immutable caching for hashed `/assets/*` files.
- **[`vercel.json`](../vercel.json)** (Vercel): configures client-side SPA rewrites (`/(.*) -> /index.html`).

---

## 5. Running a Small Real-World Experiment with Classmates

Two zero-backend workflows work well for classroom or peer usability sessions:

1. **Sequential Counterbalanced Laptop / Kiosk Mode:**
   - Have each classmate sit at the same browser, click **"Start an experiment"** from Overview, complete both blinded stages (`Interface 01` and `Interface 02`), and optionally save their subjective impression in **"Participant Opinion"**.
   - ProofLab automatically alternates `A -> B` and `B -> A` across consecutive stored sessions (`priorSessionCount % 2`) and updates the local cohort summary.
   - At the end of class, click **"Export JSON"** to save `prooflab-results-v1.json` containing all objective session timings, click attributions, and optional participant reflections.

2. **Hosted Static Link + Individual JSON Export:**
   - Deploy `dist/` to Cloudflare Pages, Netlify, or Vercel using the included routing configs above.
   - Share the live link with classmates (optionally sending `?order=AB` to half the group and `?order=BA` to the other half so balance is preserved even across separate browsers).
   - Ask each classmate to save their subjective reflection on `/results`, click **"Export JSON"**, and send you their `prooflab-results-v1.json` file.

