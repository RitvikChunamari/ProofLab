# ProofLab

**See if pretty websites are actually easy to use.**

**Live Website:** [https://prooflab.pages.dev](https://prooflab.pages.dev)

AI can generate a flashy website in seconds — but flashy pages often hide the buttons real people need. ProofLab gives anyone a quick 2-minute live comparison of two coffee shops right in the browser, and gives developers automatic real-browser usability, accessibility, and mobile checks for their own web apps across 9 coding assistants or the CLI.

---

## What ProofLab Does

ProofLab combines two strictly separated, privacy-first modes under one clean interface:

1. **Live 2-Minute Website Usability Test (`/`, `/results`):**
   - Compares two versions of the exact same coffee shop (*Version A — Aura Brew*, a flashy AI-style design, vs. *Version B — Vespera Index*, a clear direct layout) using one simple goal: buy a single 250g bag of coffee as a one-time purchase.
   - Hides website names during the test (`Interface 01` and `Interface 02`), alternates order (`AB` / `BA`) for fairness, and separates both halves with a short untimed break.
   - Measures real completion status, exact seconds taken (`performance.now()`), mouse vs. keyboard use, and wrong clicks (`Decoy Control` vs. `Dead Surface`).
   - Saves everything locally in your browser (`prooflab.sessions.v1`, zero accounts, zero tracking) and lets you export `prooflab-results-v1.json`.
2. **ProofLab 3.0 A/B Site Auditor & Blinded Click-Test Workbench (`/audits`, `/click-test`, MCP, CLI):**
   - **Interactive Behavioral Trap Probes ("Catches What Lighthouse 100 & Axe Miss"):** Real Chromium probes detect modal/drawer keyboard traps, `Escape` dismissal failures, focus-not-restored bugs, hover-only controls that break on touch, unreachable `tabindex="-1"` / hidden Tab targets, competing primary CTA overload, and contradictory discount claims (e.g. `"Save 50%"` vs `"60% OFF"`).
   - **Live Accessibility Tree Snapshot & A/B Diff:** Captures compact semantic role/name/state snapshots per route and viewport and computes `added`, `removed`, `newlyUnlabeled`, and `fixedLabels` diffs inside `compare_ab_urls` and `compare_runs`.
   - **Exact `file:line` Source Mapper + WCAG 2.2 Criterion Links + Copy-Paste Fixes:** Path-jailed read-only workspace mapper links findings back to candidate `filePath:line`, W3C WCAG 2.2 Understanding criteria, and minimal code fixes.
   - **Fused Single-Call MCP Tool (`audit_flow`) & Upgraded `compare_ab_urls`:** Official `@modelcontextprotocol/sdk` MCP server exposing **8 flat cross-LLM-safe tools** (`inspect_project`, `create_test_spec`, `run_ux_audit`, `audit_flow`, `get_findings`, `compare_runs`, `compare_ab_urls`, `export_report`), **4 MCP Prompts** (`prooflab_audit_app`, `prooflab_audit_flow`, `prooflab_verify_fix`, `prooflab_ab_test_urls`), and MCP Resources across **Antigravity, Cursor, Claude Code, Codex, OpenCode, VS Code / GitHub Copilot, Windsurf, Gemini CLI, and Cline**.
   - **Clickable Numbered Screenshot Pins & 1-Click Shareable Proof Card (PNG + Markdown PR Summary):** Side-by-side Version A/B screenshots render interactive numbered pins synced bi-directionally with finding cards, plus client-side AMOLED Proof Card PNG export and GitHub PR Markdown comparison copy.
   - **Shareable Blinded Human Click-Test (`/click-test` & 3rd tab on `/audits`):** Drop 2 mockups (or try demo mockups), write one visitor goal, run a blinded counterbalanced (`AB`/`BA`) first-click test or download a standalone HTML test package — stored strictly separately under `prooflab.clicktests.v1` and labeled `Real Human Evidence (N=...)`.
   - Strictly separates automated findings from real human test evidence — never making up fake combined letter grades and never editing target project source code directly.

## Why I Am Building It

AI UI generators make it easy to create dramatic landing screens—glassmorphic overlays, dark gradients, poetic labels like *"Initiate Ritual"*, and recurring subscription panels—that perform poorly when a visitor tries to complete a straightforward task.

ProofLab builds on [RC's Frontend Skill](https://github.com/RitvikChunamari/rcs-frontend-skill) principles:

- *"Functional truth over demos."*
- *"Distinctiveness never overrides task success or measurable responsiveness."*
- *"Effects on engagement, task completion and performance must be tested for the actual product and audience."*

Rather than debating visual polish by opinion alone, ProofLab provides a simple benchmark instrument for comparing interfaces on real task behavior.

## How to Run It

Prerequisites: Node.js 22+ and npm 10+.

```bash
npm install
npm run build:all
npm run dev
```

Open `http://localhost:4173/` (or `/audits` for the Engineering Audits dashboard). To build and preview the production static bundle locally:

```bash
npm run build
npm run preview
```

To run ProofLab 2.0 via CLI, MCP, or local dashboard against any local web app, see [docs/local-installation.md](docs/local-installation.md):

```bash
# Preview cross-agent setup (dry-run default — never writes global configs silently)
node scripts/setup-agent.mjs all --scope project --os macos

# Audit a locally running app via CLI fallback
node packages/cli/dist/bin.js audit --project /path/to/app --url http://127.0.0.1:5173 --json

# Open the visual dashboard connected to .prooflab/runs/
node packages/cli/dist/bin.js dashboard --project /path/to/app --port 4180
```

## How to Test It

ProofLab uses Specification by Example (`docs/examples.md`) and Gherkin acceptance scenarios (`features/*.feature`):

```bash
# Unit and component BDD tests (Vitest + Testing Library)
npm test

# ProofLab 2.0 Core, Web Adapter, MCP, CLI, Skill & BDD Examples A-H suites
npm run test:v2

# Strict TypeScript checks (web app + all workspace packages)
npm run typecheck && npm run typecheck:v2

# End-to-end browser, mobile (375x812 & 320x568), reduced-motion, and WCAG 2.2 AA audit (Playwright + axe-core)
npm run test:e2e
```

## Known Limitations

- **Web-only adapter tested in v2.0:** `TargetPlatformAdapter` defines a plugin contract for future Android and Desktop adapters, but only `@prooflab/adapter-web` is implemented and tested today.
- **Automated runs are not human usability evidence:** Playwright, axe-core, and lab Web Vitals detect real engineering defects, but cannot replace human participants, manual screen-reader evaluation, or real-user CrUX field performance.
- **Optional Lighthouse dependency:** Full Lighthouse audits (`includeLighthouse: true`) lazily load the optional `lighthouse` package; if not installed locally, ProofLab reports browser `PerformanceObserver` lab metrics and notes Lighthouse is unavailable rather than fabricating scores.
- **Local-only collection by default:** Cross-device multi-participant aggregation is disabled unless `VITE_PROOFLAB_COLLECTION_ENDPOINT` is provisioned per [docs/sharing-and-deployment.md](docs/sharing-and-deployment.md).
- **Client & OS smoke coverage:** Full live verification on macOS (`Darwin arm64`) covers `@prooflab/mcp` (Stdio & Streamable HTTP), `@prooflab/cli`, `skills/prooflab/`, 6 web framework fixtures (React, Next.js, Vue, Svelte, Astro, Plain HTML), and live OpenCode `v2.1.4` config discovery (`opencode api --standalone GET /api/config`). Codex CLI, Claude Code CLI, Antigravity GUI global registration, and live Windows runtime were not live-tested on this host — see [docs/compatibility-matrix.md](docs/compatibility-matrix.md) for the full evidence table.

## Future Directions

- **Tier 2 Owned-Site SDK:** Lightweight `postMessage` bridge for external apps you control.
- **Tier 3 Playwright CLI Proxy:** Automated local runner for comparing arbitrary third-party URLs outside iframe restrictions.
- **Study Template Registry:** Load additional task pairs beyond the built-in `VESPERA-01` study.
- **Optional Cohort Collector:** Minimal HTTPS ingestion endpoint (e.g., Cloudflare Workers + D1) implementing the de-identified payload contract in [src/storage/sharedBackendAdapter.ts](src/storage/sharedBackendAdapter.ts).
