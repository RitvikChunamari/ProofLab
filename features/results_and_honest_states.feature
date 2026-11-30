Feature: Results comparison and honest states
  As a builder evaluating AI-generated interfaces
  I want honest, unfabricated comparison metrics and element-level error explanations
  So that I know which version performed better and why

  Scenario: No experiment results exist
    Given no participant has completed an experiment
    When the results page opens
    Then it displays an honest empty state
    And no fabricated statistics appear

  Scenario: Side-by-side comparison shows which version performed better and why
    Given a completed session in "AB" order where:
      | variant | status    | elapsedMs | incorrectClicks                                                        |
      | A       | completed | 12400     | decoy:Initiate Ritual, decoy:Subscribe & Save, dead:Roast Level 02     |
      | B       | completed | 3150      |                                                                        |
    When the results page opens
    Then the comparison declares Version B performed better
    And the speed delta shows Version B was 9.25s faster
    And the error delta shows Version B had 3 fewer incorrect clicks
    And the diagnostic breakdown lists "Initiate Ritual", "Subscribe & Save", and "Roast Level 02" as causes on Version A
    And the unblinded header discloses presentation order "A -> B"

  Scenario: Incomplete comparison when one version is abandoned does not fabricate a speed winner
    Given a completed session in "BA" order where:
      | variant | status    | elapsedMs | incorrectClicks |
      | B       | completed | 3800      |                 |
      | A       | abandoned | 18200     | decoy:Initiate Ritual, decoy:Unlock Reserve Club, dead:Roast Level 02, dead:Direct Trade |
    When the results page opens
    Then Version A is labeled "Incomplete (Abandoned)"
    And Version B is declared better on task completion
    And the speed delta displays "N/A (Version A incomplete — speed cannot be compared)"

  Scenario: Both versions abandoned produces an incomplete comparison state
    Given a session where both Version A and Version B have status "abandoned"
    When the results page opens
    Then the comparison outcome is "Incomplete comparison — neither interface achieved task completion"
    And no winner is declared

  Scenario: Conflicting speed and error signals produce inconclusive evidence rather than declaring a winner
    Given a completed session in "AB" order where:
      | variant | status    | elapsedMs | incorrectClicks                     |
      | A       | completed | 4100      | decoy:Initiate Ritual               |
      | B       | completed | 6400      |                                     |
    When the results page opens
    Then the comparison outcome is "Inconclusive evidence — trade-off between speed and click accuracy"
    And no variant is declared objectively better
    And the methodological scope notice states that behavioral metrics do not capture all of UX quality

  Scenario: Multi-session cohort metrics exclude abandoned times from mean completion time
    Given the following local sessions exist:
      | sessionId | order | aStatus   | aMs   | aErrors | bStatus   | bMs  | bErrors |
      | exp-001   | AB    | completed | 12400 | 3       | completed | 3150 | 0       |
      | exp-002   | BA    | abandoned | 18200 | 4       | completed | 3800 | 0       |
      | exp-003   | AB    | completed | 9600  | 2       | completed | 2950 | 1       |
    When the results page opens
    Then the cohort summary displays 3 total sessions
    And Version A completion rate is "66.7% (2/3)" with mean completion time "11.00s"
    And Version B completion rate is "100.0% (3/3)" with mean completion time "3.30s"

  Scenario: Interactive Comparative Attribution Lens links version outcomes to causes without distorting values
    Given a completed session in "AB" order where Version A recorded 2 Decoy clicks and 1 Dead Surface click in 12.40s and Version B recorded 0 errors in 3.15s
    When the participant activates "Inspect Version A" in the Comparative Lens
    Then "Inspect Version A" has aria-pressed "true"
    And the results layout highlights Version A across the speed comparator, variant card, and diagnostic attribution panel
    And the attribution lens summarizes the exact measured breakdown for Version A without distorting time or error values
