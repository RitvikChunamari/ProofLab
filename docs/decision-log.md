# ProofLab — Architecture & Product Decision Log

This log documents the key architectural, experimental-methodology, and design decisions made during ProofLab specification and planning.

---

## ADR-001: Within-Subjects Counterbalanced Protocol with Blinded Variant Labels
- **Status:** Accepted
- **Context:** Participants comparing two interfaces sequentially experience learning effects (faster on the second site because they already understand the task) and expectation bias (guessing which site is "the AI slop version").
- **Decision:** Every experiment uses a within-subjects protocol where one participant completes the exact same task on both designs (`Interface 01` and `Interface 02`). Presentation order alternates deterministically (`AB` vs. `BA` based on local session count parity, overridable via `?order=AB|BA` for reproducible testing). Variant identities (`Aura Brew` vs. `Vespera Index`) remain blinded until the Results view.
- **Consequences:** Enables individual session comparisons on a single participant while mitigating order and framing bias across multi-session cohorts.

## ADR-002: Same-Origin Declarative Specimen Harness for MVP (No Arbitrary External Iframes)
- **Status:** Accepted
- **Context:** Users may expect to paste two arbitrary URLs into `<iframe>` elements and track clicks. Browser security controls (`X-Frame-Options`, CSP `frame-ancestors`, Same-Origin Policy `SecurityError`, and storage partitioning) block DOM event inspection and timing across third-party origins.
- **Decision:** MVP evaluates two original, locally hosted React/DOM specimens (`VariantAuraBrew` and `VariantVesperaIndex`) inside a same-origin `SpecimenStage` wrapper instrumented via declarative `data-prooflab-*` attributes. Future external integration is honestly scoped as Tier 2 (opt-in `postMessage` bridge script for user-owned previews) and Tier 3 (local Playwright CLI instrumentation proxy).
- **Consequences:** 100% deterministic pointer, touch, and keyboard telemetry with zero browser security workarounds or broken frames.

## ADR-003: Semantic Categorization of Incorrect Clicks (`decoy` vs. `dead-surface`)
- **Status:** Accepted
- **Context:** Raw error click counts or generic visual heatmaps show *where* someone clicked, not *why* an AI-generated interface misled them.
- **Decision:** Every non-target click inside `SpecimenStage` is classified via `classifySpecimenInteraction` into either `decoy` (interactive controls with ambiguous labels, competing CTAs, or dark-pattern defaults) or `dead-surface` (non-interactive decorative badges/cards styled like clickable controls), storing the human-readable element label and UX failure reason.
- **Consequences:** Results explain *which* design won and *why* in concrete, actionable UX terms rather than raw telemetry alone.

## ADR-004: Honest Handling of Empty and Abandoned States
- **Status:** Accepted
- **Context:** Automated dashboards often display synthetic sample data when empty, or average incomplete/abandoned timings together with successful completions—producing deceptive "speed winners."
- **Decision:**
  1. Zero sessions render an explicit empty state with zero fake stats or placeholder charts.
  2. Abandoned tasks (`status: 'abandoned'`) record `succeeded: false`, preserve their incorrect clicks, never count toward completion rate, and are excluded from mean completion times.
  3. Whenever either variant is abandoned in a session, `timeDeltaMs` is `null` and the UI explicitly states that speed cannot be compared between an abandoned and a completed run.
- **Consequences:** Every metric shown on the Results view is mathematically defensible and transparent.

## ADR-005: Swiss-Editorial Metrological Aesthetic & Quiet Timing HUD
- **Status:** Accepted
- **Context:** ProofLab evaluates whether flashy interfaces hurt usability; ProofLab's own interface must exemplify clarity and restraint consistent with [RC's Frontend Skill](https://github.com/RitvikChunamari/rcs-frontend-skill).
- **Decision:** Adopt a **Swiss / International Typographic Style** paired with **Human Editorial** diagnostic commentary (`#F8F9FA` archival paper, `#FFFFFF` specimen surface, `#111315` carbon ink, `#0F52BA` metrological cobalt, `#C92A2A` vermilion signals, `IBM Plex Sans`, `Newsreader`, and `IBM Plex Mono`). Omit ticking timers or continuous decorative motion during active tasks; reserve the 320ms signature transition for Results comparative delta bars (collapsing to 0ms under `prefers-reduced-motion: reduce`).
- **Consequences:** Zero visual interference with tested specimens; strong WCAG 2.2 AA contrast and low cognitive load.

## ADR-006: Local-First Storage (`prooflab.sessions.v1`) with Corruption Quarantine & Memory Fallback
- **Status:** Accepted
- **Context:** ProofLab requires zero accounts, zero servers, and zero paid APIs, yet `localStorage` can be manually edited, corrupted, full (`QuotaExceededError`), or blocked in private windows (`SecurityError`).
- **Decision:** Store versioned JSON under `prooflab.sessions.v1`, validate every parsed entry at boot, quarantine invalid payloads into a clean empty state with a non-blocking warning banner, and fall back seamlessly to an in-memory session array when writes fail. Provide one-click `"Export JSON"` and confirmed `"Clear All Results"`.
- **Consequences:** Data never leaves the visitor's browser, and storage failures never crash or lose an active tab's test session.

## ADR-007: SBE -> Gherkin -> Vitest/Playwright -> Axe-Core Verification Loop
- **Status:** Accepted
- **Context:** Usability metrics are invalidated if the testing harness itself introduces keyboard traps, mobile overflow, or timing bugs.
- **Decision:** Follow `Example -> Gherkin scenario -> Failing test -> Implementation -> Passing test -> Browser verification` for every milestone using Vitest (pure domain, reducer, storage, component telemetry) and Playwright + `@axe-core/playwright` (real desktop `1280×800`, mobile `375×812`, keyboard-only flow, reduced motion, and WCAG 2.2 AA scans).
- **Consequences:** High confidence in behavioral correctness, timing fidelity, accessibility, and responsive layout before shipping.
