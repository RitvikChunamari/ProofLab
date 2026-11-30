# ProofLab 2.0 — Universal Agent Integration Compatibility Matrix

This document records the **evidence-backed compatibility status** of ProofLab 2.0 across all **9 major coding-agent harnesses**, standard **MCP transports & capabilities**, the **standalone CLI**, **portable skills/rules**, **operating systems**, and **web frameworks**.

No client, OS, or platform is marked `SUPPORTED` unless it was actually executed and verified on this host.

## Status Definitions

| Status | Meaning |
|---|---|
| **SUPPORTED** | End-to-end live execution verified with real browser, protocol, or CLI evidence on this machine. |
| **PARTIAL** | Config schema, non-destructive merge, portable skill/rules installation, live MCP server handshake (`tools` + `prompts` + `resources` + clean `stdin` EOF exit), and `prooflab doctor` validation passed; however, the full interactive agent host binary/GUI or external LLM session was not available locally or intentionally not mutated/invoked. |
| **NOT TESTED** | Host OS, browser engine, or client binary was unavailable in this test environment and was not live-executed. |
| **UNSUPPORTED** | Explicitly out of scope in ProofLab 2.0; rejected deterministically with `UNSUPPORTED_PLATFORM`, zero fabricated findings, and zero ghost run folders. |

## Universal MCP Protocol Compatibility Guarantees (`@prooflab/mcp`)

Every MCP-capable agent receives the same hardened server contract:

- **Cross-LLM Flat JSON Schemas:** All 6 tools (`inspect_project`, `create_test_spec`, `run_ux_audit`, `get_findings`, `compare_runs`, `export_report`) emit strictly flat JSON Schemas (**0 `anyOf`**, **0 `oneOf`**, **0 `const`**, ~16.8 KB total vs. ~35.5 KB previously) compatible with Google Gemini / Antigravity / Gemini CLI `FunctionDeclaration`, OpenAI Codex, Anthropic Claude, OpenCode, Cursor, VS Code Copilot, Windsurf, and Cline/Roo, while preserving strict Zod runtime validation.
- **MCP Prompts & Resources Built-In:** Agents without native `SKILL.md` loaders still discover MCP Prompts (`prooflab_audit_app`, `prooflab_verify_fix`) and MCP Resources (`prooflab://guide/workflow`, `prooflab://guide/epistemics`, `prooflab://guide/agents`) over standard MCP.
- **Workspace Auto-Resolution (`MCP Roots`, `file://` URIs, `~/`):** All 6 tools accept optional `projectRoot`, resolving `file://` workspace URIs, `~/` paths, relative paths, or omitted `projectRoot` automatically via the client's `roots/list` capability (with `process.cwd()` fallback).
- **Clean `stdin` EOF Shutdown:** Stdio transport exits cleanly (`code 0`) on `stdin` EOF so editor reloads never leave zombie Node/Chromium processes.
- **Windows `npx` Guard:** When generating `--os windows` configs for `npx`, all 9 harness adapters automatically emit `cmd /c npx ...` to prevent Windows `spawn npx ENOENT`, while `--local-bin` runs `node` directly on every OS.
- **Live Self-Verification (`prooflab doctor`):** Run `./packages/cli/dist/bin.js doctor --project /path/to/app` to run a live Stdio MCP handshake (`tools/list`, `prompts/list`, `resources/list`, schema safety, clean EOF exit), check Playwright Chromium, and validate all 9 agent config/skill/rules setups.

---

## 1. Protocols, CLI, Skill & All 9 Coding Agent Harnesses

*Audit host: macOS `Darwin arm64`, Node `v26.13.1`, npm `11.20.0`, Playwright Chromium. Detected host agents: `opencode v2.1.4` and `/Applications/Antigravity.app`. Global user configs (`~/.codex`, `~/.claude*`, `~/.gemini*`, `~/.config/opencode*`, `~/.cursor*`, `~/.codeium*`) were never mutated.*

| Target | Status | Native Config & Root Key | Skill & Rules Paths (Project) | Verified Evidence & Honest Limits |
|---|---|---|---|---|
| **MCP Stdio (`@prooflab/mcp`)** | **SUPPORTED** | Direct binary (`0755`) | Built-in MCP Prompts & Resources | Live `StdioClientTransport` + `prooflab doctor` handshake (`260ms`), 6 tools, 2 prompts, 3 resources, 0 `anyOf`/`const`, clean EOF exit, real-browser audits. |
| **MCP Streamable HTTP (`--http`)** | **SUPPORTED** | `http://127.0.0.1:4179/mcp` | Built-in MCP Prompts & Resources | Live `StreamableHTTPClientTransport`, schema parity with Stdio, cross-agent equivalence, multi-project isolation, Host/Origin/Bearer checks. |
| **CLI Fallback (`@prooflab/cli`)** | **SUPPORTED** | `./packages/cli/dist/bin.js` | N/A | End-to-end standalone execution (`inspect`, `spec`, `audit`, `findings`, `compare`, `export`, `init-agent`, `doctor`, `dashboard`). |
| **Portable Skill (`skills/prooflab/`)** | **SUPPORTED** | `SKILL.md` + `references/*` | Cross-host standard | Cross-host frontmatter lint (zero Claude-only tokens), all references verified, `--install-skill` tested across all 9 agents. |
| **OpenCode (`opencode v2.1.4`)** | **PARTIAL** | `opencode.json` (`mcp.prooflab` / v2 `mcp.servers.prooflab`) | `.opencode/skills/prooflab/`, `AGENTS.md` | Live `opencode api --standalone GET /api/config` parsed both fresh and merged v2 configs + `.opencode/`; `opencode mcp add` parity + Stdio execution verified. *(External LLM `opencode run` not invoked.)* |
| **Google Antigravity App** | **PARTIAL** | `.agents/mcp_config.json` (`mcpServers`, remote `serverUrl`) | `.agents/skills/prooflab/`, `AGENTS.md` | `/Applications/Antigravity.app` detected; workspace config, skill, rules, and live Stdio/HTTP MCP execution verified. *(GUI global `~/.gemini/config/mcp_config.json` intentionally untouched.)* |
| **OpenAI Codex** | **PARTIAL** | `.codex/config.toml` (`[mcp_servers.prooflab]`, `tool_timeout_sec = 120`) | `.agents/skills/prooflab/`, `AGENTS.md` | TOML merge, `codex mcp add`, `--remote-url`, Windows `cmd /c npx` & backslash escaping, skill/rules, and Stdio execution verified. *(`codex` CLI not installed -> live client **NOT TESTED**.)* |
| **Claude Code** | **PARTIAL** | `.mcp.json` (`mcpServers`, `type: "stdio"` / `"http"`) | `.claude/skills/prooflab/`, `CLAUDE.md` | Non-destructive merge, `claude mcp add`, `--remote-url`, skill/rules, and Stdio execution verified. *(`claude` CLI not installed -> live client **NOT TESTED**.)* |
| **Cursor** | **PARTIAL** | `.cursor/mcp.json` (`mcpServers`, remote `url`) | `.cursor/skills/prooflab/`, `.cursor/rules/prooflab.mdc` | Config merge, valid MDC frontmatter (`alwaysApply: false`), Windows `cmd /c npx`, `doctor` check, and Stdio execution verified. *(Cursor not installed -> live IDE **NOT TESTED**.)* |
| **VS Code / GitHub Copilot** | **PARTIAL** | `.vscode/mcp.json` (**`servers`**, NOT `mcpServers`!) | `.github/skills/prooflab/`, `.github/copilot-instructions.md` | Exact `"servers"` root key, `type: "stdio"`/`"http"`, `doctor` wrong-key detection (`mcpServers` flagged as error), macOS/Linux/Windows paths, and Stdio execution verified. *(VS Code not installed -> live IDE **NOT TESTED**.)* |
| **Windsurf** | **PARTIAL** | `~/.codeium/windsurf/mcp_config.json` (`mcpServers`, remote `serverUrl`) | `.windsurf/skills/prooflab/`, `.windsurf/rules/prooflab.md` | Global + workspace preview `.windsurf/mcp_config.json` merge, `serverUrl`, skill/rules, `doctor` check, and Stdio execution verified. *(Windsurf not installed -> live IDE **NOT TESTED**.)* |
| **Gemini CLI** | **PARTIAL** | `.gemini/settings.json` (`mcpServers`, remote `httpUrl`) | `.gemini/skills/prooflab/`, `GEMINI.md` | Config merge, `gemini mcp add`, flat Gemini-safe tool schemas (0 `anyOf`/`const`), skill/rules, and Stdio execution verified. *(`gemini` CLI not installed -> live client **NOT TESTED**.)* |
| **Cline / Roo Code** | **PARTIAL** | `.roo/mcp.json` / `cline_mcp_settings.json` (`mcpServers`, remote `streamableHttp`) | `.clinerules/skills/prooflab/`, `.clinerules/prooflab.md` | Project & VS Code globalStorage user paths (macOS/Linux/Windows), config merge, skill/rules, `doctor` check, and Stdio execution verified. *(Cline/Roo not installed -> live extension **NOT TESTED**.)* |

---

## 2. Operating Systems, Web Frameworks & Non-Web Platforms

| Category | Target | Status | Evidence / Notes |
|---|---|---|---|
| **OS** | **macOS (`Darwin arm64`)** | **SUPPORTED** | Full live build, executable `0755` bins, Vitest v1 + v2, Playwright Chromium, MCP Stdio + HTTP, CLI, `prooflab doctor`, and OpenCode v2.1.4 verified. |
| **OS** | **Windows (`win32`)** | **NOT TESTED** *(live)* / **PARTIAL** *(config gen)* | `--os windows` `%USERPROFILE%` / `%APPDATA%` paths, `cmd /c npx` wrapping, TOML backslash escaping, and JSON serialization unit-tested on macOS. No Windows machine available locally. |
| **OS** | **Linux** | **NOT TESTED** | `--os linux` paths unit-tested; no Linux host available locally. |
| **Web Frameworks** | **React, Next.js, Vue, Svelte, Astro, Plain HTML** | **SUPPORTED** | All 6 verified live via real Playwright Chromium + axe-core browser audits against representative fixtures (`tests/fixtures/apps/*`). Full bundler dev servers (`next dev`, `astro dev`, `vite`, etc.) are supported via `--url http://127.0.0.1:<port>`. |
| **Web Frameworks** | **Angular** | **NOT TESTED** | Framework detector implemented (`@angular/core`), no Angular browser fixture tested yet. |
| **Non-Web Platforms** | **Android, Desktop** | **UNSUPPORTED** | Verified via BOTH MCP and CLI: returns deterministic `UNSUPPORTED_PLATFORM`, zero fabricated findings, zero ghost `.prooflab/runs/` directories. |

---

## 3. One-Command Setup & Live Diagnostics

Build once in your ProofLab checkout:

```bash
npm install
npm run build:all
```

Preview configs safely (default `--dry-run`, writes nothing):

```bash
node scripts/setup-agent.mjs all --scope project --local-bin --project /path/to/your-app
```

Configure any single agent (or `all`) inside a workspace with MCP config + portable skill + non-destructive fenced rules (`<!-- PROOFLAB:START --> ... <!-- PROOFLAB:END -->`):

```bash
# Choose: codex | claude | antigravity | opencode | cursor | vscode | windsurf | gemini | cline | all
node scripts/setup-agent.mjs cursor --scope project --local-bin --install-skill --install-rules --write --project /path/to/your-app
```

Verify your setup live with `prooflab doctor`:

```bash
./packages/cli/dist/bin.js doctor --project /path/to/your-app
```

For user-global configs (required for Windsurf global MCP or machine-wide setup), review dry-run first and explicitly confirm:

```bash
node scripts/setup-agent.mjs windsurf --scope user --local-bin --install-skill --write --confirm-user-scope
```
