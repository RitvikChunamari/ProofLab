# ProofLab 2.0 — Universal Agent-Native UX Testing Architecture

ProofLab 2.0 extends the existing ProofLab web application into a local-first, framework-independent UX testing and improvement platform callable from **OpenAI Codex**, **Claude Code**, **Google Antigravity**, **OpenCode**, and CLI-only automation environments without rebuilding ProofLab v1.

## 1. Four Complementary Interfaces Around One Shared Engine

| Layer | Location | Responsibility |
|---|---|---|
| **Core Engine** | `packages/core` (`@prooflab/core`) | Framework-agnostic UX engine: read-only project inspection, BDD/SBE spec builder, `TargetPolicyGuard`, `SecretRedactor`, 5-bucket epistemic data model, plain-language explainer, noise-aware before/after `compareRuns`, `.prooflab/runs/` store, JSON/Markdown/HTML exporter, and `TargetPlatformAdapter` registry. |
| **Universal Web Adapter** | `packages/adapter-web` (`@prooflab/adapter-web`) | Browser-level Playwright + `@axe-core/playwright` + `PerformanceObserver` Web Vitals + opt-in lazy Lighthouse + pre-screenshot sensitive DOM masking + loopback static server (`127.0.0.1:0`). Supports React, Next.js, Vue, Svelte, Astro, Angular, and Static HTML/CSS/JS via the rendered browser DOM — zero framework instrumentation injected into target apps. |
| **MCP Server** | `packages/mcp` (`@prooflab/mcp`) | Official `@modelcontextprotocol/sdk` server over local `StdioServerTransport` (default, strict stdout hygiene) and opt-in `StreamableHTTPServerTransport` (loopback-default with Bearer token + Origin validation). Exposes 6 typed tools: `inspect_project`, `create_test_spec`, `run_ux_audit`, `get_findings`, `compare_runs`, `export_report`. |
| **CLI & Harness Adapters** | `packages/cli` (`@prooflab/cli`) | MCP-free fallback (`inspect`, `spec`, `audit`, `findings`, `compare`, `export`, `init-agent`, `dashboard`) with `--json` output matching MCP `structuredContent`, native macOS & Windows config adapters for Codex, Claude Code, Antigravity App, and OpenCode, and localhost dashboard bridge. |
| **Portable Agent Skill** | `skills/prooflab/SKILL.md` | Host-portable skill teaching agents when to invoke ProofLab, how to write BDD/SBE task scenarios, how to separate evidence categories honestly, how to obtain user approval before editing target code, and how to verify before/after improvements. |
| **Heavenly Swiss Dashboard** | `src/` (`/`, `/presentation`, `/results`, `/audits`) | Preserves ProofLab v1 human A/B usability experiments intact (`prooflab.sessions.v1`) and adds an epistemically isolated `/audits` Engineering Audits viewer supporting offline `prooflab-audit-*.json` import and live `prooflab dashboard` screenshot/comparison feeds. |

## 2. Five-Bucket Epistemic Boundary

ProofLab 2.0 **never** merges automated checks into a composite "UX Score" and **never** counts automated browser execution as a human usability participant (`epistemic.isHumanUsabilityEvidence === false`):

1. **`automated_task_checks`** — Deterministic Playwright pointer/keyboard BDD step outcomes, failure step trace, console/network errors, and screenshots.
2. **`accessibility_rule_violations`** — Axe-core WCAG 2.2 AA rule violations (explicitly framed as structural coverage only, not a replacement for manual screen-reader/keyboard audits).
3. **`performance_measurements`** — Lab `LCP`, `CLS`, `INP`, `DOMContentLoaded`, transfer bytes, external request count, and optional Lighthouse lab scores (explicitly labeled `kind: "lab"`, not CrUX field p75).
4. **`heuristic_ux_observations`** — Horizontal overflow with offending selector & pixel delta, missing accessible names, mobile tap targets (`< 24px` / `< 44px`), keyboard focus-ring checks, reduced-motion infinite animation checks, broken images, text clipping, and dead interactions without feedback.
5. **`human_usability_evidence`** — Strictly reserved for real human participant sessions recorded separately via ProofLab v1 A/B studies (`status: "none_recorded"` on automated runs).

## 3. Plugin Adapter Extensibility

`TargetPlatformAdapter` (`packages/core/src/adapters/types.ts`) defines the plugin boundary for future non-web adapters (`android`, `desktop`). In ProofLab 2.0, only `web-playwright` (`platform: 'web'`) is registered as `supported`. Requesting `android` or `desktop` returns a structured `UNSUPPORTED_PLATFORM` error — ProofLab never claims support for platforms that have not been implemented and tested.

## 4. Security & Safe Improvement Loop

- **Read-only project inspection:** `inspect_project` skips `.env*`, `*.pem`, `*.key`, `node_modules`, and `.git`, and enforces workspace path jailing (`PATH_OUTSIDE_WORKSPACE`).
- **Loopback-only target default:** `TargetPolicyGuard` allows `localhost`, `127.0.0.1`, `[::1]`, and jailed loopback static servers by default; external origins require explicit `.prooflab/config.json` `allowedOrigins` allowlisting, and state-mutating actions on non-loopback targets are blocked unless `allowMutations: true` is explicitly approved.
- **Pre-screenshot masking & secret redaction:** `SecretRedactor` masks `input[type="password"]`, credit-card autocomplete inputs, and `[data-sensitive]` elements before every screenshot, and scrubs Bearer tokens, JWTs, API keys, URL credentials, and secret query parameters from logs and reports.
- **No silent edits or global installs:** ProofLab MCP/CLI never edits the target app's source files; coding agents must present plain-language findings and obtain user approval before editing code. `init-agent` / `scripts/setup-agent.mjs` defaults to `--dry-run` and refuses `--scope user --write` without explicit `--confirm-user-scope`.
- **Separate user vs. project configs:** Personal preferences live in `~/.config/prooflab/config.json` (`%APPDATA%\prooflab\config.json` on Windows); project target policies live in `<project>/.prooflab/config.json`.
