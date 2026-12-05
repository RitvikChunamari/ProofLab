Feature: Hosted one-page URL audit
  The public site accepts a link without an extension or a local dashboard.
  Its HTML checks stay clearly separate from full browser and human evidence.

  Scenario: A visitor checks one public page
    Given the visitor opens Website audits with Audit one page selected
    Then an explanation above the URL field says no extension is needed
    And the explanation says the server fetches HTML without running JavaScript
    When the visitor pastes or drops a full public page URL
    And chooses Run page audit
    Then the server checks that exact page using the hosted HTML engine
    And the results show findings, suggested fixes, checks that ran, and limitations
    And the results are labeled Hosted HTML check and Automated evidence

  Scenario: A page cannot be fetched or is not HTML
    When a public URL returns an error or a non-HTML file
    Then the visitor sees a clear error and can retry
    And no successful audit or fabricated findings are shown

  Scenario: Private addresses and unsafe redirects are blocked
    When a URL or its redirect points to localhost or a private address
    Then the audit refuses the target before fetching it
    And no report claims that target was checked

  Scenario: Other audit modes still work
    Then two-URL audits keep their existing response contract
    And local browser reports still display as local browser evidence
    And Ask Real People remains separate from automated findings
