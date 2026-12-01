import { useState } from 'react';

export interface AgentSetupPreset {
  id: string;
  name: string;
  configPath: string;
  setupCommand: string;
  mcpSnippet: string;
}

const AGENT_PRESETS: readonly AgentSetupPreset[] = [
  {
    id: 'antigravity',
    name: 'Antigravity',
    configPath: '.antigravity/mcp.json',
    setupCommand:
      'npx prooflab init-agent antigravity --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'cursor',
    name: 'Cursor',
    configPath: '.cursor/mcp.json',
    setupCommand:
      'npx prooflab init-agent cursor --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'claude',
    name: 'Claude Code',
    configPath: '.mcp.json',
    setupCommand:
      'npx prooflab init-agent claude --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'codex',
    name: 'Codex',
    configPath: '.codex/config.toml',
    setupCommand:
      'npx prooflab init-agent codex --install-skill --install-rules --write',
    mcpSnippet: `[mcp_servers.prooflab]
command = "npx"
args = ["-y", "@prooflab/mcp"]`,
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    configPath: 'opencode.json',
    setupCommand:
      'npx prooflab init-agent opencode --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcp": {
    "prooflab": {
      "type": "local",
      "command": ["npx", "-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'vscode',
    name: 'VS Code',
    configPath: '.vscode/mcp.json',
    setupCommand:
      'npx prooflab init-agent vscode --install-skill --install-rules --write',
    mcpSnippet: `{
  "servers": {
    "prooflab": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    configPath: '.windsurf/mcp.json',
    setupCommand:
      'npx prooflab init-agent windsurf --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    configPath: '.gemini/settings.json',
    setupCommand:
      'npx prooflab init-agent gemini --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
  {
    id: 'cline',
    name: 'Cline',
    configPath: '.cline/mcp_settings.json',
    setupCommand:
      'npx prooflab init-agent cline --install-skill --install-rules --write',
    mcpSnippet: `{
  "mcpServers": {
    "prooflab": {
      "command": "npx",
      "args": ["-y", "@prooflab/mcp"]
    }
  }
}`,
  },
];

const DEFAULT_AI_PROMPT =
  'Use ProofLab MCP (compare_ab_urls) to compare Version A (http://localhost:3000) and Version B (http://localhost:3001) of my website for usability, accessibility, and mobile layout issues. Tell me which version is clearer and what to fix first.';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}

export function AuditMcpSetup() {
  const [selectedId, setSelectedId] = useState<string>('antigravity');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selected =
    AGENT_PRESETS.find((preset) => preset.id === selectedId) ?? AGENT_PRESETS[0];

  async function handleCopy(key: string, value: string) {
    await copyText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  }

  return (
    <div
      className="pl-mcp-panel"
      aria-label="Connect ProofLab MCP to your AI coding assistant"
    >
      <div className="pl-mcp-header">
        <div>
          <h2 className="pl-audit-section-title">
            Connect ProofLab MCP to Your AI Builder
          </h2>
          <p className="pl-audit-section-subtext">
            Pick the AI assistant where you are building your website. Once
            connected, your AI can A/B test two local versions in a real Chrome
            browser automatically — no JSON exports or manual steps.
          </p>
        </div>
      </div>

      <div
        className="pl-mcp-agent-grid"
        role="group"
        aria-label="Choose your AI coding assistant"
      >
        {AGENT_PRESETS.map((preset) => {
          const isSelected = preset.id === selected.id;
          return (
            <button
              key={preset.id}
              type="button"
              className={`pl-mcp-agent-pill ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={isSelected}
              onClick={() => setSelectedId(preset.id)}
            >
              {preset.name}
            </button>
          );
        })}
      </div>

      <div className="pl-mcp-steps-grid">
        <div className="pl-mcp-step-card">
          <div className="pl-mcp-step-top">
            <span className="pl-audit-step-num">STEP 01 · ONE-COMMAND SETUP</span>
            <button
              type="button"
              className="pl-btn pl-btn-secondary pl-mcp-copy-btn"
              onClick={() => void handleCopy('cmd', selected.setupCommand)}
            >
              {copiedKey === 'cmd' ? 'Copied' : 'Copy Command'}
            </button>
          </div>
          <h3 className="pl-audit-step-title">
            Add ProofLab to {selected.name}
          </h3>
          <p className="pl-audit-step-body">
            Run this once in your project folder to write{' '}
            <code className="pl-audit-code-inline">{selected.configPath}</code>{' '}
            and install the ProofLab skill automatically:
          </p>
          <pre className="pl-audit-command-block">
            <code>{selected.setupCommand}</code>
          </pre>

          <details className="pl-mcp-manual-details">
            <summary className="pl-mcp-manual-summary">
              Or paste this config manually into {selected.configPath}
            </summary>
            <div className="pl-mcp-manual-body">
              <pre className="pl-audit-command-block">
                <code>{selected.mcpSnippet}</code>
              </pre>
              <button
                type="button"
                className="pl-btn pl-btn-ghost pl-mcp-copy-btn"
                onClick={() => void handleCopy('cfg', selected.mcpSnippet)}
              >
                {copiedKey === 'cfg' ? 'Copied Config' : 'Copy Config'}
              </button>
            </div>
          </details>
        </div>

        <div className="pl-mcp-step-card">
          <div className="pl-mcp-step-top">
            <span className="pl-audit-step-num">STEP 02 · ASK YOUR AI</span>
            <button
              type="button"
              className="pl-btn pl-btn-secondary pl-mcp-copy-btn"
              onClick={() => void handleCopy('prompt', DEFAULT_AI_PROMPT)}
            >
              {copiedKey === 'prompt' ? 'Copied' : 'Copy Prompt'}
            </button>
          </div>
          <h3 className="pl-audit-step-title">
            Tell {selected.name} to A/B Test Your Pages
          </h3>
          <p className="pl-audit-step-body">
            Ask your AI assistant to run ProofLab&apos;s{' '}
            <code className="pl-audit-code-inline">compare_ab_urls</code> MCP
            tool while both versions of your site are running:
          </p>
          <blockquote className="pl-mcp-prompt-quote">
            {DEFAULT_AI_PROMPT}
          </blockquote>
          <p className="pl-audit-step-body">
            Your AI receives exact accessibility, mobile overflow, click-target,
            and load-speed findings — and asks your permission before changing
            any code.
          </p>
        </div>
      </div>

      <div className="pl-mcp-benefits-strip" aria-label="What ProofLab MCP includes">
        <div className="pl-mcp-benefit-cell">
          <span className="pl-audit-kpi-label">Real Browser Engine</span>
          <p className="pl-mcp-benefit-copy">
            Tests live desktop (1440px) and mobile (375px) views in Chromium —
            works on localhost and preview URLs.
          </p>
        </div>
        <div className="pl-mcp-benefit-cell">
          <span className="pl-audit-kpi-label">7 MCP Tools + A/B Prompt</span>
          <p className="pl-mcp-benefit-copy">
            Includes <code className="pl-audit-code-inline">compare_ab_urls</code>,{' '}
            <code className="pl-audit-code-inline">run_ux_audit</code>, and{' '}
            <code className="pl-audit-code-inline">compare_runs</code> with flat
            cross-model schemas.
          </p>
        </div>
        <div className="pl-mcp-benefit-cell">
          <span className="pl-audit-kpi-label">Zero Manual JSON Files</span>
          <p className="pl-mcp-benefit-copy">
            Results stay inside your AI conversation or stream directly into{' '}
            <code className="pl-audit-code-inline">npx prooflab dashboard</code>.
          </p>
        </div>
      </div>

      <span className="pl-sr-only" role="status" aria-live="polite">
        {copiedKey ? 'Copied to clipboard.' : ''}
      </span>
    </div>
  );
}
