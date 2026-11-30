Feature: Experiment ordering and fairness
  As a UX researcher using ProofLab
  I want both versions to share the exact same task and be presented in balanced, blinded order
  So that order bias and expectation bias do not distort comparison results

  Scenario: Identical task prompt is used across both interface stages
    Given a participant starts a new experiment
    When they view the briefing, Stage 1 ("Interface 01"), the intermission, and Stage 2 ("Interface 02")
    Then the displayed task prompt is identical across every stage

  Scenario: Variant identities remain blinded during active experiment execution
    Given a participant starts an experiment
    When they interact with "Interface 01" and "Interface 02"
    Then the ProofLab HUD labels the stages only as "Interface 01" and "Interface 02"
    And neither "Aura Brew" nor "Vespera Index" appears in the HUD before results unblinding

  Scenario Outline: Counterbalanced presentation alternates A->B and B->A across consecutive sessions
    Given <priorSessions> prior sessions exist in local storage
    When a participant starts a new experiment without an order override
    Then the assigned presentation order is "<expectedOrder>"
    And "Interface 01" renders Variant "<firstVariant>"
    And "Interface 02" renders Variant "<secondVariant>"

    Examples:
      | priorSessions | expectedOrder | firstVariant | secondVariant |
      | 0             | AB            | A            | B             |
      | 1             | BA            | B            | A             |
      | 2             | AB            | A            | B             |
      | 3             | BA            | B            | A             |

  Scenario: Explicit query parameter overrides presentation order deterministically
    Given 0 prior sessions exist in local storage
    When the participant opens ProofLab with "?order=BA" and starts an experiment
    Then the assigned presentation order is "BA"
    And "Interface 01" renders Variant "B"
    And "Interface 02" renders Variant "A"

  Scenario: Invalid order query parameter falls back safely to counterbalanced parity
    Given 1 prior session exists in local storage
    When the participant opens ProofLab with "?order=INVALID" and starts an experiment
    Then the assigned presentation order is "BA"
