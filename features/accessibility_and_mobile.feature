Feature: Keyboard accessibility and mobile usability
  As any participant regardless of input device or viewport size
  I want ProofLab and both tested interfaces to be keyboard navigable, mobile-responsive, and reduced-motion safe
  So that measurement artifacts from inaccessible tooling do not invalidate usability findings

  Scenario: Participant completes the full two-stage experiment using keyboard only
    Given a participant opens ProofLab using keyboard navigation
    When they press Tab and Enter to start the experiment and begin "Interface 01"
    And they Tab through the specimen controls and press Enter on the primary goal button
    And they repeat the keyboard flow for "Interface 02"
    Then both stages record status "completed" with inputMethod "keyboard"
    And the results comparison opens with visible keyboard focus on the heading or primary summary action

  Scenario: Keyboard activation of a decoy button records an incorrect click without trapping focus
    Given a task is active on Version A
    When the participant tabs to "Initiate Ritual" and presses Enter
    Then an incorrect click with category "decoy" is recorded
    And keyboard focus remains valid so the participant can continue tabbing to the primary goal button

  Scenario: Abandon confirmation dialog enforces focus management and Escape cancellation
    Given a task is active on "Interface 01"
    When the participant activates "Abandon Task"
    Then an accessible modal dialog opens with focus inside the dialog
    When the participant presses the Escape key
    Then the dialog closes without abandoning the task
    And focus returns to the "Abandon Task" button

  Scenario: Mobile viewport layout supports end-to-end completion without horizontal overflow
    Given the viewport is set to 375x812
    When a participant navigates Overview, Briefing, Stage 1, Intermission, Stage 2, and Results
    Then document scrollWidth never exceeds innerWidth by more than 1 px on any view
    And all primary HUD and specimen buttons have at least a 44x44 px touch target

  Scenario: Reduced motion preference collapses UI transitions without hiding results
    Given the browser emulates prefers-reduced-motion "reduce"
    When a participant completes an experiment and opens Results
    Then all transitions execute with 0 ms duration
    And comparative delta bars and diagnostic breakdowns remain completely visible

  Scenario: Desktop landing hero and primary action are visible above the fold without scrolling
    Given the viewport is set to 1280x800
    When a participant opens ProofLab
    Then the primary heading, lead description, and "Start an experiment" button are fully within the 800 px viewport height
    And the instrument calibration readout displays the assigned counterbalance sequence

  Scenario: Application shell stylesheets enforce design-token purity
    Given the stylesheets "global.css", "runner.css", and "results.css"
    Then zero raw hex or rgb color literals appear outside "tokens.css"

  Scenario: Persistent protocol progress bar tracks steps 1 through 4 across experiment phases
    Given a participant begins an experiment
    When they progress through Task Briefing, Interface 01, Untimed Intermission, and Interface 02
    Then a persistent progressbar updates continuously from value 1 to 4 without remounting between phases

  Scenario: Interactive controls guard hover effects behind hover-capable pointers and include touch manipulation
    Given the application stylesheets
    Then button hover rules are wrapped in @media (hover: hover) to prevent sticky mobile hover states
    And primary interactive buttons declare touch-action manipulation and loading aria-busy styling
