# ProofLab 2.0 — Cross-Agent Harness Setup (All 9 Agents, macOS/Linux & Windows)

ProofLab works across **OpenAI Codex**, **Claude Code**, **Google Antigravity App**, **OpenCode**, **Cursor**, **VS Code / GitHub Copilot**, **Windsurf**, **Gemini CLI**, and **Cline / Roo Code** using one shared MCP server (`@prooflab/mcp`), built-in MCP Prompts & Resources, the portable skill (`skills/prooflab/`), and optional non-destructive fenced rules (`<!-- PROOFLAB:START -->`).

## Consent-Gated Setup Script & Doctor (Recommended)

Always preview exact paths and merged configs first (`--dry-run` is the default and writes nothing):

```bash
# Preview all 9 harnesses for macOS/Linux with local checkout paths (default dry-run)
node scripts/setup-agent.mjs all --scope project --os macos --local-bin

# Preview all 9 harnesses for Windows paths (auto-wraps npx with cmd /c npx)
node scripts/setup-agent.mjs all --scope project --os windows

# Write project-scoped MCP config + portable skill + non-destructive rules (example: VS Code)
node scripts/setup-agent.mjs vscode --scope project --local-bin --install-skill --install-rules --write --project /path/to/app

# Verify live MCP handshake, flat cross-LLM schemas, Playwright, and agent configs
./packages/cli/dist/bin.js doctor --project /path/to/app

# User-scoped writes are REFUSED unless --confirm-user-scope is explicitly passed
node scripts/setup-agent.mjs codex --scope user --local-bin --install-skill --write --confirm-user-scope
```

---

## Quick Reference Table (All 9 Harnesses)

| Agent | Project Config | User Config (macOS / Windows) | Root Key | Remote HTTP Key | Project Rules (`--install-rules`) |
|---|---|---|---|---|---|
| **codex** | `.codex/config.toml` | `~/.codex/config.toml` / `%USERPROFILE%\.codex\config.toml` | `[mcp_servers.prooflab]` | `url = "..."` | `AGENTS.md` |
| **claude** | `.mcp.json` | `~/.claude.json` / `%USERPROFILE%\.claude.json` | `mcpServers` | `type: "http", url` | `CLAUDE.md` |
| **antigravity** | `.agents/mcp_config.json` | `~/.gemini/config/mcp_config.json` / `%USERPROFILE%\.gemini\config\mcp_config.json` | `mcpServers` | `serverUrl` | `AGENTS.md` |
| **opencode** | `opencode.json` | `~/.config/opencode/opencode.json` / `%USERPROFILE%\.config\opencode\opencode.json` | `mcp` (or v2 `mcp.servers`) | `type: "remote", url` | `AGENTS.md` |
| **cursor** | `.cursor/mcp.json` | `~/.cursor/mcp.json` / `%USERPROFILE%\.cursor\mcp.json` | `mcpServers` | `url` | `.cursor/rules/prooflab.mdc` |
| **vscode** | `.vscode/mcp.json` | `~/Library/Application Support/Code/User/mcp.json` / `%APPDATA%\Code\User\mcp.json` | **`servers`** *(NOT `mcpServers`)* | `type: "http", url` | `.github/copilot-instructions.md` |
| **windsurf** | `.windsurf/mcp_config.json` *(reference)* | `~/.codeium/windsurf/mcp_config.json` / `%USERPROFILE%\.codeium\windsurf\mcp_config.json` | `mcpServers` | `serverUrl` | `.windsurf/rules/prooflab.md` |
| **gemini** | `.gemini/settings.json` | `~/.gemini/settings.json` / `%USERPROFILE%\.gemini\settings.json` | `mcpServers` | `httpUrl` | `GEMINI.md` |
| **cline** | `.roo/mcp.json` | VS Code globalStorage `cline_mcp_settings.json` | `mcpServers` | `type: "streamableHttp", url` | `.clinerules/prooflab.md` |

> **Windows Note:** When using published `npx` on Windows, `init-agent --os windows` automatically wraps `"command": "cmd"`, `"args": ["/c", "npx", "-y", "@prooflab/mcp"]` to avoid `spawn npx ENOENT`. When using `--local-bin`, `node` runs directly without a shell wrapper.
>
> **OpenCode Schema Note:** Generated `opencode.json` files include `"$schema": "https://opencode.ai/config.json"`, `"type": "local"`, a single `"command"` array, and `"environment"` (not `"env"`), while preserving existing OpenCode v2 `mcp.servers` maps cleanly.

---

## Native CLI Alternatives

```bash
# OpenAI Codex
codex mcp add prooflab -- npx -y @prooflab/mcp

# Claude Code
claude mcp add --transport stdio --scope project prooflab -- npx -y @prooflab/mcp

# OpenCode (v2+)
opencode mcp add prooflab -- npx -y @prooflab/mcp

# Gemini CLI
gemini mcp add --scope project prooflab npx -y @prooflab/mcp
```

For full status evidence (`SUPPORTED / PARTIAL / NOT TESTED / UNSUPPORTED`), see `docs/compatibility-matrix.md`.
