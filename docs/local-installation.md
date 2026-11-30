# ProofLab 2.0 — Local Installation & Cross-Agent Setup Guide (macOS & Windows)

ProofLab 2.0 runs **100% locally** with zero paid AI APIs and zero external telemetry. Follow these steps to build ProofLab locally and connect it to **OpenAI Codex**, **Claude Code**, **Google Antigravity**, **OpenCode**, or CLI-only agents.

> **Consent Guardrail:** ProofLab setup scripts default to `--dry-run` (preview only). They never modify global user agent configs (`~/.codex`, `~/.claude.json`, `~/.gemini/config/mcp_config.json`, `~/.config/opencode/opencode.json`) unless you explicitly pass `--write --scope user --confirm-user-scope`.

---

## 1. Prerequisites & Local Build

- **Node.js 22+** and **npm 10+**
- Playwright Chromium browser (`npx playwright install chromium` if not already installed)

```bash
npm install
npm run build:all
```

Verify both the CLI and MCP binaries boot cleanly:

```bash
node packages/cli/dist/bin.js --help
node packages/mcp/dist/bin.js --help
```

---

## 2. Previewing Harness Configs Safely (Dry-Run Default)

Use the consent-gated setup helper to preview exact configuration files for **macOS/Linux** or **Windows** without touching disk:

```bash
# Preview all 9 harnesses for macOS/Linux with local checkout paths (project scope)
node scripts/setup-agent.mjs all --scope project --os macos --local-bin

# Preview all 9 harnesses for Windows (auto-wraps npx with cmd /c npx)
node scripts/setup-agent.mjs all --scope project --os windows

# Write project-scoped config + portable skill + non-destructive rules for any supported agent
# Agents: codex | claude | antigravity | opencode | cursor | vscode | windsurf | gemini | cline | all
node scripts/setup-agent.mjs opencode --scope project --local-bin --install-skill --install-rules --write --project /path/to/your-app

# Run live MCP handshake, schema safety, Playwright, and 9-agent config verification
./packages/cli/dist/bin.js doctor --project /path/to/your-app
```

> **Verified Compatibility Matrix:** See [docs/compatibility-matrix.md](compatibility-matrix.md) for exact `SUPPORTED / PARTIAL / NOT TESTED / UNSUPPORTED` status across all 9 agents (Codex, Claude Code, Antigravity, OpenCode, Cursor, VS Code Copilot, Windsurf, Gemini CLI, Cline/Roo), OSes, frameworks, and platforms.

> **Local Monorepo Tip:** While ProofLab packages are unpublished/local, replace `["npx", "-y", "@prooflab/mcp"]` (or `"command": "npx", "args": ["-y", "@prooflab/mcp"]`) with your absolute local path:
> - **macOS/Linux:** `"command": "node"`, `"args": ["/absolute/path/to/ProofLab/packages/mcp/dist/bin.js"]`
> - **Windows:** `"command": "node"`, `"args": ["C:\\path\\to\\ProofLab\\packages\\mcp\\dist\\bin.js"]`

---

## 3. Native Agent Configurations (macOS & Windows)

### A. OpenAI Codex

| Scope | macOS / Linux | Windows |
|---|---|---|
| Project MCP Config | `<project>/.codex/config.toml` | `<project>\.codex\config.toml` |
| User MCP Config | `~/.codex/config.toml` | `%USERPROFILE%\.codex\config.toml` |
| Project Skill | `<project>/.agents/skills/prooflab/SKILL.md` | `<project>\.agents\skills\prooflab\SKILL.md` |

```toml
[mcp_servers.prooflab]
command = "node"
args = ["/absolute/path/to/ProofLab/packages/mcp/dist/bin.js"]
tool_timeout_sec = 120
```

### B. Claude Code

| Scope | macOS / Linux | Windows |
|---|---|---|
| Project MCP Config | `<project>/.mcp.json` | `<project>\.mcp.json` |
| User MCP Config | `~/.claude.json` | `%USERPROFILE%\.claude.json` |
| Project Skill | `<project>/.claude/skills/prooflab/SKILL.md` | `<project>\.claude\skills\prooflab\SKILL.md` |

```json
{
  "mcpServers": {
    "prooflab": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/ProofLab/packages/mcp/dist/bin.js"],
      "env": {}
    }
  }
}
```

### C. Google Antigravity App

| Scope | macOS / Linux | Windows |
|---|---|---|
| Workspace MCP Config | `<project>/.agents/mcp_config.json` | `<project>\.agents\mcp_config.json` |
| User MCP Config | `~/.gemini/config/mcp_config.json` | `%USERPROFILE%\.gemini\config\mcp_config.json` |
| Workspace / User Skill | `<project>/.agents/skills/prooflab/SKILL.md` or `~/.gemini/config/skills/prooflab/SKILL.md` | `<project>\.agents\skills\prooflab\SKILL.md` or `%USERPROFILE%\.gemini\config\skills\prooflab\SKILL.md` |

```json
{
  "mcpServers": {
    "prooflab": {
      "command": "node",
      "args": ["/absolute/path/to/ProofLab/packages/mcp/dist/bin.js"]
    }
  }
}
```

*(For optional Streamable HTTP transport: start `node packages/mcp/dist/bin.js --http --host 127.0.0.1 --port 4179` and configure `"serverUrl": "http://127.0.0.1:4179/mcp"`.)*

### D. OpenCode

| Scope | macOS / Linux | Windows |
|---|---|---|
| Project MCP Config | `<project>/opencode.json` | `<project>\opencode.json` |
| User MCP Config | `~/.config/opencode/opencode.json` | `%USERPROFILE%\.config\opencode\opencode.json` |
| Project Skill | `<project>/.opencode/skills/prooflab/SKILL.md` | `<project>\.opencode\skills\prooflab\SKILL.md` |

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "prooflab": {
      "type": "local",
      "command": ["node", "/absolute/path/to/ProofLab/packages/mcp/dist/bin.js"],
      "enabled": true,
      "environment": {}
    }
  }
}
```

> **Automatic Skill Discovery Note:** Copying `skills/prooflab/` into a host's skill directory lets compatible hosts activate ProofLab automatically on UI/UX requests, but automatic skill triggering depends on the host client and is not guaranteed everywhere.

---

## 4. CLI-Only Fallback (Agents & CI Without MCP)

```bash
# 1. Inspect project read-only
node packages/cli/dist/bin.js inspect --project /path/to/app --url http://127.0.0.1:5173 --json

# 2. Run a browser UX/accessibility/responsive/performance audit
node packages/cli/dist/bin.js audit --project /path/to/app --url http://127.0.0.1:5173 --json

# 3. Inspect plain-language findings & fix recommendations
node packages/cli/dist/bin.js findings --project /path/to/app --run <runId> --json

# 4. After approving and applying fixes, rerun and compare
node packages/cli/dist/bin.js compare --project /path/to/app --baseline <run1> --candidate <run2> --json

# 5. Export JSON (importable into ProofLab /audits) or Markdown/HTML
node packages/cli/dist/bin.js export --project /path/to/app --run <run2> --compare <run1> --format json

# 6. Launch the ProofLab visual dashboard connected to .prooflab/runs/
node packages/cli/dist/bin.js dashboard --project /path/to/app --port 4180
```
