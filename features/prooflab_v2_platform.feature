Feature: ProofLab 2.0 Universal Agent-Native UX Testing Platform
  As a developer working with Codex, Claude Code, Google Antigravity, OpenCode, or CLI automation
  I want ProofLab to inspect any browser-based web app, run real automated UX/accessibility/responsive/performance checks, and verify fixes before and after approval
  So that I receive grounded evidence without fabricated UX scores or fake human participant claims

  Scenario: Example A — React app with a working primary flow
    Given a minimal React application fixture with an accessible primary order flow
    When ProofLab inspects the project, creates a BDD test spec, and executes a browser audit via MCP
    Then the detected framework is "react"
    And the primary task scenario passes
    And zero critical or serious automated accessibility violations are reported
    And zero horizontal overflow findings are reported
    And the report explicitly states isHumanUsabilityEvidence is false

  Scenario: Example B — Static HTML site with missing button labels
    Given a static HTML directory containing an icon-only button without visible text or aria-label
    When ProofLab audits the static directory over its loopback ephemeral server
    Then the detected framework is "static-html"
    And ProofLab reports an axe "button-name" violation and a "missing_accessible_name" heuristic finding
    And plain-language recommendations explain the user impact and suggest adding an accessible label
    And a redacted screenshot artifact is saved on disk

  Scenario: Example C — Responsive app with mobile overflow
    Given a Vue application fixture whose wide table fits at 1440px but overflows at 375px and 320px
    When ProofLab audits across desktop (1440x900) and mobile (375x812, 320x568) viewports
    Then desktop reports zero horizontal overflow
    And both mobile viewports report a "horizontal_overflow" finding identifying the offending selector and overflow pixels

  Scenario: Example D — App with a broken multi-step form
    Given a Svelte multi-step form fixture where Step 2 stalls with a runtime error and no visible feedback
    When ProofLab executes a 3-step task scenario against the form
    Then the automated task fails at Step 2 with captured console error and failure screenshot
    And ProofLab flags a "dead_interaction_no_feedback" heuristic observation

  Scenario: Example E — App with no running server
    Given a project configured to point at an unreachable local port
    When an agent inspects the project and attempts to run an audit
    Then inspect_project reports serverStatus "unreachable" along with the detected dev command
    And run_ux_audit returns a structured error with code "TARGET_UNREACHABLE" without auto-spawning processes or hanging

  Scenario: Example F — Agent without MCP support (CLI fallback parity)
    Given an automation environment without MCP support invoking the prooflab CLI with --json
    When the agent runs inspect, spec, audit, findings, compare, and export via CLI
    Then every command exits cleanly and emits schemaVersion "2.0" JSON matching the MCP structured output contracts

  Scenario: Example G — Repeated audit with no code changes
    Given the same application audited twice consecutively without modifying any source code
    When ProofLab compares Run 1 and Run 2
    Then the comparison verdict is "UNCHANGED"
    And lab timing differences within the 300ms noise floor are classified as "within_noise_floor"

  Scenario: Example H — Audit before and after an approved fix
    Given a baseline audit detecting an unlabelled button and mobile overflow on a temporary project copy
    When the developer approves and applies the targeted fixes and ProofLab reruns the identical spec
    Then compare_runs returns verdict "IMPROVED" with the exact findings resolved and zero new regressions
    And before/after screenshot pairs are linked in the exported v2 report
    And the epistemic note clarifies that automated verification does not replace human usability testing
