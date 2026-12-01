export const PROOFLAB_WORKFLOW_GUIDE = `# ProofLab 3.0 — Universal Agent UX Audit Workflow

ProofLab is a local-first automated UX testing engine. It works identically across Codex, Claude Code, Google Antigravity, OpenCode, Cursor, VS Code Copilot, Windsurf, Gemini CLI, Cline/Roo Code, and CLI fallback.

## Fast Path: Single-Call Fused Audit
- **\`audit_flow\`** — Navigate to your local server or static directory, optionally run lightweight interaction steps (\`click\`, \`fill\`, \`press\`, \`openModal\`, \`expectVisible\`), and capture Axe WCAG 2.2 AA violations, Interactive Behavioral Traps (modal focus traps, hover-only controls, unreachable Tab targets, contradictory offers), desktop/mobile layout checks, A11y tree snapshot, normalized screenshot bounding boxes, and read-only \`file:line\` code fixes in ONE tool turn.
- **\`compare_ab_urls\`** — Audit two URLs (Version A vs. B) side-by-side with full behavioral traps, A11y tree diff (\`added\`, \`removed\`, \`newlyUnlabeled\`, \`fixedLabels\`), bounding boxes, and \`file:line\` fixes.

## Full Repeatable 7-Step Workflow
1. **Inspect** — Call \`inspect_project\` (read-only) to detect framework, routes, static HTML entry points, and running dev-server reachability.
2. **Design Spec** — Call \`create_test_spec\` with concrete user goals, routes, viewports (\`desktop-1440\`, \`tablet-768\`, \`mobile-375\`, \`mobile-320\`), and optional BDD task scenarios.
3. **Run Audit** — Call \`run_ux_audit\` using the \`specId\` (for repeatable before/after comparison).
4. **Retrieve Findings** — Call \`get_findings\` to inspect prioritized plain-language issues, WCAG 2.2 criteria, \`file:line\` candidates, and minimal suggested code fixes.
5. **Approval Gate (Mandatory)** — Present concrete findings and proposed minimal code changes to the user. **NEVER edit target project source files before explicit user approval.** ProofLab tools never edit target source code directly.
6. **Verify Fix** — After the user approves and edits are applied, call \`run_ux_audit\` with the **exact same \`specId\`**, then call \`compare_runs(baselineRunId, candidateRunId)\`.
7. **Export Report** — Call \`export_report\` (\`json\`, \`markdown\`, or \`html\`) to save redacted evidence under \`.prooflab/reports/\`.

## Security & Scope Rules
- Loopback URLs (\`127.0.0.1\`, \`localhost\`, \`::1\`, \`*.localhost\`) are allowed by default.
- Non-loopback targets require explicit allowlisting via \`allowedOrigins\`.
- Only \`platform: "web"\` is currently supported; requesting \`android\` or \`desktop\` returns \`UNSUPPORTED_PLATFORM\` cleanly without fabricating findings.
`;

export const PROOFLAB_EPISTEMIC_GUIDE = `# ProofLab 2.0 — Epistemic Discipline & Separated Evidence Buckets

ProofLab keeps 5 evidence classes strictly separated and sets \`isHumanUsabilityEvidence: false\` on every automated audit:

1. \`automated_task_checks\` — Scripted Playwright BDD step completion, console errors, and network failures. Does NOT prove human comprehension or delight.
2. \`accessibility_rule_violations\` — Deterministic \`axe-core\` WCAG 2.2 AA rule checks. Does NOT replace manual screen-reader or keyboard review.
3. \`performance_measurements\` — Local lab timings (LCP, CLS, INP, DOMContentLoaded, bytes, optional Lighthouse). Does NOT represent real-user field p75 CrUX telemetry.
4. \`heuristic_ux_observations\` — Measurable layout checks (horizontal overflow, unlabelled controls, small mobile tap targets, missing focus styles, reduced-motion respect).
5. \`human_usability_evidence\` — Always \`none_recorded\` (\`sessionCount: 0\`) for automated runs unless externally linked human study sessions exist.

## Non-Negotiable Rules
- NEVER invent a single combined UX score or letter grade.
- NEVER claim an automated audit proves "human usability" or "user-tested".
- Respect the \`300ms\` timing noise floor: lab timing deltas within \`±300ms\` are \`within_noise_floor\`, not improvements or regressions.
- Report \`compare_runs\` verdicts honestly: \`IMPROVED\`, \`REGRESSED\`, \`MIXED\`, \`UNCHANGED\`, or \`INCOMPARABLE\`.
`;

export const PROOFLAB_AGENTS_GUIDE = `# ProofLab 2.0 — Supported Coding Agents Quick Reference

Run \`prooflab init-agent <agent> --scope project --local-bin --install-skill\` (dry-run default) or \`prooflab doctor\` to configure and verify any agent:

- **codex** — \`.codex/config.toml\` (\`[mcp_servers.prooflab]\`), \`.agents/skills/prooflab/\`, \`AGENTS.md\`
- **claude** — \`.mcp.json\` (\`mcpServers.prooflab\`), \`.claude/skills/prooflab/\`, \`CLAUDE.md\`
- **antigravity** — \`.agents/mcp_config.json\` (\`mcpServers.prooflab\`), \`.agents/skills/prooflab/\`, \`AGENTS.md\`
- **opencode** — \`opencode.json\` (\`mcp.prooflab\` or v2 \`mcp.servers.prooflab\`), \`.opencode/skills/prooflab/\`, \`AGENTS.md\`
- **cursor** — \`.cursor/mcp.json\` (\`mcpServers.prooflab\`), \`.cursor/skills/prooflab/\`, \`.cursor/rules/prooflab.mdc\`
- **vscode** — \`.vscode/mcp.json\` (root key \`servers\`, NOT \`mcpServers\`), \`.github/skills/prooflab/\`, \`.github/copilot-instructions.md\`
- **windsurf** — \`~/.codeium/windsurf/mcp_config.json\` (global; \`mcpServers\` / \`serverUrl\`), \`.windsurf/skills/prooflab/\`, \`.windsurf/rules/prooflab.md\`
- **gemini** — \`.gemini/settings.json\` (\`mcpServers.prooflab\` / \`httpUrl\`), \`.gemini/skills/prooflab/\`, \`GEMINI.md\`
- **cline** — \`.roo/mcp.json\` / \`cline_mcp_settings.json\` (\`mcpServers.prooflab\`), \`.clinerules/prooflab/\`, \`.clinerules/prooflab.md\`
- **CLI fallback** — \`prooflab inspect | spec | audit | findings | compare | export | doctor | dashboard\`
`;
