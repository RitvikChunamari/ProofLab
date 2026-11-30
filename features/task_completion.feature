Feature: Task completion
  As a usability study participant using ProofLab
  I want my task completion, elapsed time, and incorrect clicks to be recorded accurately
  So that the interface's actual usability can be measured objectively

  Background:
    Given ProofLab is loaded with the "vespera-espresso-v1" study
    And the shared task instruction is:
      """
      You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order.
      """

  Scenario: Participant successfully completes a task
    Given a participant starts an experiment
    And they begin the task on "Interface 01"
    When they click the correct target
    Then the task is marked successful
    And elapsed time is recorded
    And when they complete "Interface 02" the result appears in the comparison

  Scenario: Participant clicks an incorrect element
    Given a task is active on "Interface 01"
    When the participant clicks an incorrect target
    Then an incorrect click is recorded
    And the experiment continues

  Scenario Outline: Incorrect clicks classify competing decoys and dead surfaces separately
    Given a task is active on Version A
    When the participant clicks the "<elementLabel>" element of type "<elementKind>"
    Then an incorrect click is recorded with category "<expectedCategory>"
    And the incorrect click label is "<elementLabel>"
    And the task remains active without resetting the timer

    Examples:
      | elementLabel     | elementKind      | expectedCategory |
      | Initiate Ritual  | decoy-button     | decoy            |
      | Subscribe & Save | decoy-button     | decoy            |
      | Roast Level 02   | decorative-badge | dead-surface     |
      | Direct Trade     | decorative-badge | dead-surface     |

  Scenario: Participant abandons a task
    Given a task is active on "Interface 01"
    And the participant has recorded 2 incorrect clicks
    When the participant chooses to abandon it and confirms abandonment
    Then the task is marked incomplete
    And it is not counted as a success
    And the 2 incorrect clicks remain preserved on the incomplete run

  Scenario: Rapid double-click on the correct target is idempotent
    Given a task is active on "Interface 01"
    When the participant double-clicks the correct target within 40 ms
    Then exactly one completion event is recorded for "Interface 01"
    And the experiment advances cleanly to the intermission stage

  Scenario: Intermission pause time is excluded from task elapsed time
    Given the participant completed "Interface 01" in 4200 ms
    And the participant waits 45000 ms on the intermission screen
    When the participant begins and completes "Interface 02" in 3100 ms
    Then "Interface 01" elapsed time is recorded as 4200 ms
    And "Interface 02" elapsed time is recorded as 3100 ms
