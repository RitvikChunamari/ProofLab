# ProofLab 2.0 — Workflow Design & Epistemic Guardrails

## 1. Designing Task-Oriented BDD/SBE Scenarios

A strong ProofLab `AuditSpec` tests what real users actually try to accomplish rather than merely loading a homepage.

### Scenario Structure (`TaskScenario`)

Each scenario requires:
- `id`: Stable kebab-case identifier (e.g., `submit-signup-form`).
- `name`: Concise task title.
- `userGoal`: What the user is trying to achieve in plain language.
- `given`, `when`, `then`: Gherkin-style preconditions, interaction, and observable outcome.
- `route`: Route path relative to the target origin (e.g., `/`, `/checkout`).
- `viewport`: Optional specific viewport preset name (`desktop-1440`, `tablet-768`, `mobile-375`, `mobile-320`).
- `steps`: Ordered list (1–25 steps) using supported actions:
  - `{ action: "goto", url: "/pricing" }`
  - `{ action: "click", selector: "button[type='submit']", inputMethod: "pointer" | "keyboard" }`
  - `{ action: "fill", selector: "input[name='email']", value: "test@example.com" }`
  - `{ action: "select", selector: "select[name='plan']", value: "pro" }`
  - `{ action: "press", key: "Enter", selector: "input[name='email']" }`
  - `{ action: "expectVisible", selector: "[role='status']", timeoutMs: 3000 }`
  - `{ action: "expectText", selector: "h1", contains: "Confirmation" }`
  - `{ action: "expectUrl", contains: "/thanks" }`

### Mutation Safety Policy

- Loopback targets (`127.0.0.1`, `localhost`, `::1`, `*.localhost`) allow interactive test flows by default.
- Non-loopback targets are **blocked by default** unless explicitly added to `.prooflab/config.json` (`allowedOrigins`) or passed via `allowedOrigins`.
- Even on allowlisted non-loopback origins, steps marked `mutating: true` or matching destructive selectors (`delete`, `checkout`, `pay`, `purchase`, `unsubscribe`, etc.) are blocked unless `allowMutations: true` is explicitly opted into.

## 2. Interpreting the 5 Separated Evidence Buckets

ProofLab deliberately keeps five evidence classes separate so coding agents and stakeholders never conflate automated signals with human research:

| Bucket | What It Measures | What It Does NOT Prove |
|---|---|---|
| `automated_task_checks` | Scripted BDD/SBE step completion, console errors, and network failures | That human users find the flow intuitive, trustworthy, or understandable |
| `accessibility_rule_violations` | Deterministic `axe-core` DOM/ARIA/contrast rule checks | Complete WCAG 2.2 AA conformance (manual screen-reader & keyboard review still required) |
| `performance_measurements` | Local lab timings (LCP, CLS, INP, DOMContentLoaded, bytes, optional Lighthouse) | Real-user field p75 Core Web Vitals (CrUX / RUM) across diverse devices & networks |
| `heuristic_ux_observations` | Measurable layout checks (horizontal overflow, tiny tap targets, invisible focus, reduced-motion respect) | Visual taste, brand alignment, or qualitative comprehension |
| `human_usability_evidence` | Count and IDs of externally linked human usability study sessions | Always `none_recorded` (`sessionCount: 0`) for automated ProofLab runs |

### Non-Negotiable Epistemic Rules

1. Never summarize an automated audit as "tested with users" or "validated usability." Always preserve `isHumanUsabilityEvidence: false`.
2. Never invent a single combined "UX Score" or letter grade. Summarize concrete counts and findings per bucket.
3. Respect `timingNoiseFloorMs` (default `300ms`). Any lab timing delta within the noise floor must be reported as `within_noise_floor`, not an improvement or regression.

## 3. Explaining Findings & Approval-Gated Fixes

When presenting results from `get_findings` to a user:
1. Lead with critical and serious issues that block task completion, break accessibility, or cause mobile overflow.
2. Explain **what is broken**, **where it happens** (route, viewport, selector, measured value), and **how it impacts a real user** in plain language.
3. Propose a minimal, targeted code change for each issue—avoid unrelated refactors.
4. **Stop and ask for explicit user approval before modifying any file in the target project.**
5. After applying approved changes, rerun `run_ux_audit` with the exact same `specId` and call `compare_runs(baselineRunId, candidateRunId)`.

## 4. Reading `compare_runs` Verdicts Honestly

- `IMPROVED`: Same spec (`specMatch: true`), at least one resolved finding or fixed task, and zero new findings or task regressions.
- `REGRESSED`: Same spec, at least one new finding or regressed task, and zero resolved findings or fixed tasks.
- `MIXED`: Same spec, with both improvements and regressions—present both sides transparently.
- `UNCHANGED`: Same spec, zero finding or task changes (note any noise-floor lab timing deltas honestly).
- `INCOMPARABLE`: Different `specId` (`specMatch: false`). Re-run with the same `specId` rather than claiming before/after proof.
