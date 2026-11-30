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
2. **Automatic Website Checks for Your Own App (ProofLab 2.0 — Core Engine, MCP, CLI, Portable Skill & `/audits`):**
   - Standalone framework-independent engine (`@prooflab/core` + `@prooflab/adapter-web`) supporting **React, Next.js, Vue, Svelte, Astro, Angular, and Static HTML/CSS/JS** via real-browser Playwright, `@axe-core/playwright`, Web Vitals, and responsive/heuristic checks.
   - Official TypeScript MCP server (`@prooflab/mcp`, stdio + opt-in Streamable HTTP) exposing 6 flat cross-LLM-safe tools (`inspect_project`, `create_test_spec`, `run_ux_audit`, `get_findings`, `compare_runs`, `export_report`), MCP Prompts (`prooflab_audit_app`, `prooflab_verify_fix`), MCP Resources (`prooflab://guide/*`), and automatic MCP Roots / `file://` workspace resolution.
   - CLI fallback (`@prooflab/cli` / `prooflab` including `prooflab doctor`), portable cross-agent skill (`skills/prooflab/SKILL.md`), non-destructive fenced rules (`--install-rules`), and macOS/Linux/Windows harness adapters for **Codex**, **Claude Code**, **Google Antigravity**, **OpenCode**, **Cursor**, **VS Code / GitHub Copilot**, **Windsurf**, **Gemini CLI**, and **Cline / Roo Code** (see [docs/compatibility-matrix.md](docs/compatibility-matrix.md), [docs/local-installation.md](docs/local-installation.md), and [docs/prooflab-2-architecture.md](docs/prooflab-2-architecture.md)).
   - Strictly separates **Automated Task Checks**, **Accessibility Rule Violations**, **Lab Performance Measurements**, **Heuristic UX Observations**, and **Human Usability Evidence** — never making up fake combined UX grades or counting automated runs as real human participants.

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
