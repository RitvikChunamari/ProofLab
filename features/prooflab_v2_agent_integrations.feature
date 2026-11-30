Feature: ProofLab 2.0 Universal Agent Integration Release Readiness
  As a developer working in Codex, Claude Code, Antigravity App, OpenCode, or a terminal CLI
  I want ProofLab to operate as one shared, trustworthy UX testing engine
  So that every supported agent discovers identical tools, isolates projects cleanly, never edits source files without approval, and reports honest evidence.

  Scenario: Agent discovers ProofLab
    Given ProofLab is configured for a supported coding agent via generated harness config and portable skill
    When the agent connects to the ProofLab MCP server over Stdio or Streamable HTTP
    Then it discovers all 6 stable ProofLab tools with identical JSON input schemas
    And it can run a supported real-browser web UX audit end to end

  Scenario: Two agents test the same application
    Given two distinct agent clients (MCP Stdio and MCP Streamable HTTP) and the standalone CLI fallback
    When each client runs the same AuditSpec against the same running web application
    Then all three runs invoke the same ProofLab core engine and emit schemaVersion "2.0" results
    And all three runs report equivalent deterministic accessibility, task, and heuristic findings
    And compare_runs documents any lab timing deltas cleanly without claiming false regressions

  Scenario: Developer requests an improvement
    Given ProofLab detects a reproducible accessibility issue in a fixture web application
    When ProofLab completes inspection, spec creation, audit execution, finding retrieval, and report export
    Then zero target project source files are modified without developer approval
    When the developer approves and applies the minimal fix and reruns the original specId
    Then compare_runs reports verdict "IMPROVED" with the resolved issue and before/after evidence

  Scenario: Unsupported platform
    Given a user or agent requests an audit for an unsupported platform such as "android" or "desktop"
    When the request is sent via MCP run_ux_audit or CLI prooflab audit --platform
    Then ProofLab returns a structured UNSUPPORTED_PLATFORM error
    And ProofLab fabricates zero findings and creates zero ghost run directories

  Scenario: Multi-project isolation prevents cross-project data leakage
    Given one shared live ProofLab MCP server serving two separate workspaces Project Alpha and Project Beta
    When each workspace runs its own audit
    Then findings, specs, screenshots, and reports remain strictly isolated under each workspace's .prooflab directory
    And cross-project runId lookups return RUN_NOT_FOUND and path-traversal exports return PATH_OUTSIDE_WORKSPACE

  Scenario: Multi-framework web compatibility matrix
    Given representative web fixtures for React, Next.js, Vue, Svelte, Astro, and plain HTML
    When ProofLab inspects and audits each fixture through the real browser adapter
    Then each fixture's framework is detected accurately and real browser evidence, screenshots, and lab timings are captured
