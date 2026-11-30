Feature: Privacy and storage resilience
  As a privacy-conscious visitor
  I want all telemetry to remain local in my browser and recover cleanly if storage is corrupted or blocked
  So that my experiment data stays private and the app never crashes or loses my active session

  Scenario: Privacy disclosure and zero outbound telemetry requests
    Given a participant opens ProofLab
    Then the overview displays a clear notice that all experiment data stays in this browser
    When the participant completes a full experiment
    Then zero outbound network requests to external tracking or analytics endpoints occur

  Scenario: Corrupted localStorage payload recovers cleanly with an honest warning
    Given browser localStorage key "prooflab.sessions.v1" contains "{corrupted-json"
    When ProofLab loads
    Then the application renders without an unhandled error
    And the results view displays the honest empty state
    And a non-blocking warning banner explains that unreadable stored results were quarantined

  Scenario: QuotaExceededError or SecurityError falls back to in-memory storage
    Given browser localStorage throws a storage write error when saving
    When a participant completes a two-stage experiment
    Then the completed session is preserved in an in-memory session store for the current tab
    And the results view displays the session comparison immediately
    And a warning banner informs the participant that results will not persist after closing the tab

  Scenario: Participant can export and permanently clear all local experiment data
    Given 2 completed sessions are stored in localStorage
    When the participant opens Results and clicks "Export JSON"
    Then a JSON file containing the 2 sessions is prepared for download
    When the participant clicks "Clear All Results" and confirms deletion
    Then localStorage key "prooflab.sessions.v1" is cleared
    And the results view immediately transitions to the honest empty state
