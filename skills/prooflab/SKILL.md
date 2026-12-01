---
name: prooflab
description: Automated real-browser UX, accessibility, responsive layout, keyboard, reduced-motion, and lab performance audits using ProofLab 2.0 MCP tools or CLI fallback. Use for UI/UX audits, WCAG checks, responsive viewport verification, and before/after verification of UI edits.
license: MIT
metadata:
  author: ProofLab
  schema: "2.0"
  harnesses: "codex,claude-code,antigravity,opencode"
---

# ProofLab 2.0 — Engineering UX Audit Skill

ProofLab 2.0 runs real-browser automated UX, accessibility (`axe-core`), responsive viewport, keyboard navigation, reduced-motion, and lab performance audits against local web applications or static builds. ProofLab itself **never edits target project source code** directly; it only inspects workspaces, executes browser checks, and writes structured audit artifacts under `.prooflab/`.

## When to Activate

Use ProofLab whenever a user asks to:
- Audit a web app or page for UI/UX quality, usability friction, or broken interactive workflows.
- Verify accessibility (`axe-core` WCAG rules, accessible names, labels, landmarks, color contrast, keyboard focus).
- Check responsive layouts across desktop (`1440x900`), tablet (`768x1024`), and mobile (`375x812`, `320x568`) viewports for horizontal overflow, overlapping controls, or cramped touch targets.
- Measure lab performance metrics (LCP, CLS, INP, DOMContentLoaded, transfer bytes) or run an opt-in Lighthouse check.
- Verify whether recent UI edits actually fixed reported issues without introducing regressions (before/after comparison).

> **Host Triggering Caveat:** Automatic skill invocation depends on each coding-agent host's skill-matching implementation and is **not guaranteed on every client**. If your host does not trigger this skill automatically, invoke it explicitly or call the ProofLab MCP tools / CLI directly.

## Tool Priority: MCP First, Seamless CLI Fallback

### 1. Preferred Path — ProofLab MCP Tools

When the `prooflab` MCP server is connected, choose either the **1-call fast path** or the **repeatable before/after workflow** (8 flat, cross-LLM-safe tools):

**Fast Single-Call / A/B Comparison:**
- `audit_flow` — Single-call fused audit combining navigation, optional lightweight interaction steps (`click`, `fill`, `press`, `openModal`, `expectVisible`), Axe WCAG 2.2 AA rules, Interactive Behavioral Trap Probes (modal focus traps, hover-only controls, unreachable Tab targets, contradictory promo claims), desktop/mobile layout, structured A11y tree snapshot, normalized screenshot bounding boxes, and read-only `file:line` copy-paste fixes in ONE turn.
- `compare_ab_urls` — Side-by-side Version A vs. Version B real-browser audit with interactive traps, A11y tree diff (`added`, `removed`, `newlyUnlabeled`, `fixedLabels`), bounding boxes, WCAG 2.2 links, and `file:line` fixes.

**Full Repeatable Before/After Workflow:**
1. `inspect_project` — Read-only workspace inspection (framework, routes, dev commands, static entry, server reachability).
2. `create_test_spec` — Author and persist a repeatable BDD/SBE audit spec under `.prooflab/specs/`.
3. `run_ux_audit` — Execute the real-browser audit against a local dev server URL or static directory.
4. `get_findings` — Retrieve prioritized, plain-language findings (with WCAG 2.2 links, `file:line` candidates, `codeFix`, and `caughtBeyondStaticScanners` flags).
5. `compare_runs` — Compare baseline and post-fix runs executed against the same `specId` (including `a11yTreeDiff`).
6. `export_report` — Export a redacted JSON, Markdown, or HTML report under `.prooflab/reports/`.

### 2. CLI Fallback (When MCP Is Unavailable)

If MCP tools are unavailable in the active host, execute the exact same workflow via the JSON CLI:

```bash
npx prooflab flow --project "$(pwd)" --url http://127.0.0.1:5173 --route / --json
npx prooflab ab --project "$(pwd)" --url-a http://127.0.0.1:5173 --url-b http://127.0.0.1:5174 --json
npx prooflab inspect --project "$(pwd)" --url http://127.0.0.1:5173 --json
npx prooflab spec --project "$(pwd)" --title "Primary Flow UX Audit" --goal "Complete primary form flow" --route / --url http://127.0.0.1:5173 --json
npx prooflab audit --project "$(pwd)" --spec <specId> --json
npx prooflab findings --project "$(pwd)" --run <runId> --json
npx prooflab compare --project "$(pwd)" --baseline <baselineRunId> --candidate <candidateRunId> --json
npx prooflab export --project "$(pwd)" --run <candidateRunId> --compare <baselineRunId> --format markdown --json
```

For static HTML sites without a running dev server, replace `--url ...` with `--static-dir .` (or `--static-dir dist`).

## Core Audit & Verification Workflow

1. **Inspect first (read-only):** Run `inspect_project` to identify framework, routes, and whether a loopback dev server or static directory is ready. Never probe unapproved remote/production URLs.
2. **Design task-oriented BDD/SBE scenarios:** Run `create_test_spec` with concrete user goals (`Given / When / Then`) and multi-step interactive flows (`goto`, `click`, `fill`, `select`, `press`, `expectVisible`, `expectText`, `expectUrl`) across desktop, tablet, and mobile viewports. Save the `specId` so before/after runs execute identical checks.
3. **Run baseline audit:** Call `run_ux_audit` with the saved `specId`. Keep `allowMutations: false` on any non-loopback target unless the user explicitly authorizes staging mutations.
4. **Retrieve and explain findings in plain language:** Call `get_findings`. Group findings clearly by evidence bucket and severity, quoting exact routes, viewports, selectors, measured values, and user impact in plain English rather than raw tool dumps.
5. **Propose minimal, targeted fixes:** Map each high-impact finding to the smallest code change that solves the root cause (for example, adding a missing `<label>`, fixing contrast tokens, removing fixed-width mobile overflow, or restoring visible `:focus-visible` outlines).
6. **Obtain explicit user approval BEFORE editing target code:** ProofLab never modifies target project source files. Present the findings summary and proposed minimal patch plan to the user, and **wait for explicit user approval before editing any application source file**.
7. **Re-run identical spec and compare:** Once approved edits are applied, call `run_ux_audit` with the **same `specId`**, then call `compare_runs` with `baselineRunId` and `candidateRunId`. Report resolved findings, any new regressions, persisting issues, task deltas, and noise-floor-filtered lab performance deltas honestly.
8. **Export shareable evidence (optional):** Call `export_report` (`markdown`, `json`, or `html`) when the user wants a redacted artifact for review or dashboard import.

## Epistemic Honesty Rules (Mandatory)

Always preserve ProofLab's 5 separated evidence buckets:

1. `automated_task_checks` — Deterministic pass/fail/blocked outcomes of scripted BDD/SBE task steps.
2. `accessibility_rule_violations` — Automated `axe-core` rule violations.
3. `performance_measurements` — **Lab** browser metrics (LCP, CLS, INP, transfer bytes), not real-user field p75 CrUX telemetry.
4. `heuristic_ux_observations` — Automated layout, overflow, touch-target, keyboard-focus, and reduced-motion checks.
5. `human_usability_evidence` — Always `none_recorded` (`sessionCount: 0`) for automated ProofLab runs unless separate human usability sessions are explicitly linked.

Strict prohibitions:
- **NEVER** claim an automated AI or Playwright browser run counts as human usability testing or human participant evidence (`isHumanUsabilityEvidence` is always `false`).
- **NEVER** invent or compute a composite/synthetic UX score (such as "86/100 UX score"). Report each evidence bucket separately.
- **NEVER** claim zero `axe-core` violations proves full WCAG 2.2 AA compliance; state that manual keyboard and screen-reader verification is still required.
- **NEVER** treat small lab timing fluctuations below the noise floor (default `300ms`) as real performance improvements or regressions.

## Anti-Patterns

- Editing target application files immediately after `run_ux_audit` without showing findings and obtaining explicit user approval.
- Running `compare_runs` across mismatched specs without calling out `specMatch: false` and `verdict: "INCOMPARABLE"`.
- Pointing `run_ux_audit` at unapproved external or production URLs instead of a loopback dev server or approved staging origin.
- Overwriting existing user harness configs (`~/.codex`, `~/.claude.json`, `~/.gemini`, `~/.config/opencode`) without explicit dry-run review and confirmation.

## References

- Detailed BDD/SBE authoring, evidence bucket interpretation, and epistemic boundaries: `references/workflow-and-epistemics.md`
- Native MCP & skill setup for macOS/Linux and Windows (Codex, Claude Code, Antigravity App, OpenCode): `references/harness-setup.md`
