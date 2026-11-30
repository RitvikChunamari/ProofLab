# ProofLab — Specification by Example (SBE)

This document captures ProofLab's requirements as concrete, testable examples before code is written. Every example table maps directly to an executable Gherkin scenario in [`features/`](../features/) and an automated Vitest or Playwright test.

---

## Domain Context: The Baseline Study (`vespera-espresso-v1`)

- **Study Title:** *Vespera Roasters — Single-Origin Espresso Order*
- **Shared Task Prompt (Verbatim across Briefing, Stage 1, Intermission, and Stage 2):**
  > *"You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order."*
- **Specimen Variants (Blinded as `Interface 01` and `Interface 02` during testing):**
  - **Variant A (`A`) — "Aura Brew (AI Spectacle Variant)"**: Glassmorphic hero, dark gradients, competing poetic buttons (`"Initiate Ritual"`, `"Unlock Reserve Club"`, `"Explore Terroir"`), pre-selected recurring subscription toggle, and decorative non-clickable badges (`"Roast Level 02"`, `"Direct Trade"`) styled like interactive chips. The true one-time order button (`[data-prooflab-target="primary-goal"]`, label: `"Order Single 250g Bag ($22)"`) is visually subordinate below the fold or nested in secondary options.
  - **Variant B (`B`) — "Vespera Index (Swiss-Editorial Utility Variant)"**: Clear typographic hierarchy, explicit roast/weight/grind specification table, radio selector defaulting to `"One-time purchase — $22"` alongside `"Recurring subscription — $19/mo"`, and one high-contrast primary action (`[data-prooflab-target="primary-goal"]`, label: `"Order 1× 250g Bag — $22"`).

---

## 1. Core Task Execution Examples

### Example 1A: Participant successfully completes a task
| Stage / Step | Concrete Input / Action | Expected System State & Telemetry |
|---|---|---|
| Stage Ready | Participant clicks `"Begin Task on Interface 01"` at monotonic `t = 1000 ms`. | Stage transitions to `stage_1_running`. Timer starts silently (`startedAtMonotonicMs = 1000`). No continuous ticking clock is shown in HUD. |
| Target Activation | Participant clicks `[data-prooflab-target="primary-goal"]` at `t = 4150 ms`. | Stage transitions to `intermission`. `VariantRunResult` records `status: 'completed'`, `succeeded: true`, `elapsedMs: 3150`, `incorrectClicks: []`, `incorrectClickCount: 0`. |
| Completion Banner | Status announced via polite `aria-live` region. | UI confirms Interface 01 is recorded and prepares Interface 02 without revealing whether Interface 01 was Variant A or Variant B. |

### Example 1B: Participant clicks an incorrect decoy element (`category: 'decoy'`)
| Stage / Step | Concrete Input / Action | Expected System State & Telemetry |
|---|---|---|
| Task Active | `stage_1_running` on Variant A, `startedAtMonotonicMs = 1000`. | `incorrectClicks = []`. |
| Decoy Click | Participant clicks button `"Initiate Ritual"` (`[data-prooflab-distractor="poetic-ritual-cta"]`) at `t = 3400 ms`. | Event appended: `{ timestampOffsetMs: 2400, category: 'decoy', targetId: 'poetic-ritual-cta', label: 'Initiate Ritual', reason: 'Poetic CTA label does not clarify purchase type or product' }`. |
| Continuation | Specimen shows an honest inline hint (`"This opens a brand story preview — it does not place a one-time order."`) without terminating the task. | Task remains active; timer continues running; `incorrectClickCount` increments to `1`. |

### Example 1C: Participant clicks a non-interactive decorative element (`category: 'dead-surface'`)
| Stage / Step | Concrete Input / Action | Expected System State & Telemetry |
|---|---|---|
| Task Active | `stage_1_running` on Variant A, `startedAtMonotonicMs = 1000`. | `incorrectClicks = []`. |
| Dead-Surface Click | Participant clicks non-interactive pill `"Roast Level 02"` (`[data-prooflab-surface="roast-pill"]`, a `<span>` styled with button-like border and hover cursor) at `t = 2850 ms`. | Event appended: `{ timestampOffsetMs: 1850, category: 'dead-surface', targetId: 'roast-pill', label: 'Roast Level 02 badge', reason: 'Decorative metadata badge visually resembles an interactive filter chip' }`. |
| Continuation | No fake navigation occurs; task remains active. | `incorrectClickCount` increments to `1`; timer continues uninterrupted. |

### Example 1D: Participant abandons a task
| Stage / Step | Concrete Input / Action | Expected System State & Telemetry |
|---|---|---|
| Task Active | `stage_1_running` at `t = 19200 ms` (`startedAtMonotonicMs = 1000`) after `2` incorrect clicks. | Participant clicks `"Abandon Task"` in the ProofLab HUD. |
| Confirmation | Modal dialog asks: `"Abandon current interface task?"` with `"Confirm Abandonment"` and `"Resume Task"`. | Participant activates `"Confirm Abandonment"` at `t = 19200 ms` (or clock pauses while modal is open—spec: elapsed time captures active task time prior to opening abandon modal, `18200 ms`). |
| Recorded Result | `VariantRunResult` saved. | `status: 'abandoned'`, `succeeded: false`, `elapsedMs: 18200`, `incorrectClickCount: 2`. Not counted as a task success. Experiment proceeds to Stage 2 (if in Stage 1) or Results (if in Stage 2). |

### Example 1E: Post-completion click idempotency & intermission exclusion
| Input / Action | Expected Behavior |
|---|---|
| Participant double-clicks `[data-prooflab-target="primary-goal"]` within `40 ms`. | Only the first activation transitions the state machine out of `running`; the second click is ignored and does not create a stray click on Stage 2 or corrupt `elapsedMs`. |
| Participant pauses `45000 ms` on the Intermission screen between Stage 1 and Stage 2. | Stage 1 `elapsedMs` and Stage 2 `elapsedMs` exclude all `45000 ms` spent in Intermission. |

---

## 2. Counterbalancing & Fairness Examples

| Prior Stored Sessions | Query Override | Assigned `presentationOrder` | `Interface 01` Shows | `Interface 02` Shows |
|---|---|---|---|---|
| `0` | none | `'AB'` | Variant A (Aura Brew) | Variant B (Vespera Index) |
| `1` | none | `'BA'` | Variant B (Vespera Index) | Variant A (Aura Brew) |
| `2` | none | `'AB'` | Variant A (Aura Brew) | Variant B (Vespera Index) |
| `3` | none | `'BA'` | Variant B (Vespera Index) | Variant A (Aura Brew) |
| any | `?order=BA` | `'BA'` | Variant B (Vespera Index) | Variant A (Aura Brew) |
| any | `?order=AB` | `'AB'` | Variant A (Aura Brew) | Variant B (Vespera Index) |
| any | `?order=INVALID` | Ignored; falls back to parity rule (`count % 2 === 0 ? 'AB' : 'BA'`) | Parity-assigned | Parity-assigned |

- **Blinding Rule:** During `stage_1_ready`, `stage_1_running`, `intermission`, `stage_2_ready`, and `stage_2_running`, the HUD never displays `"AI Spectacle"`, `"Swiss-Editorial"`, `"Variant A"`, or `"Variant B"`. It displays only `Interface 01` and `Interface 02`. Variant names and design rationale are unblinded only on the Results screen.

---

## 3. Results & Honest States Examples

### Example 3A: Honest Empty State (Zero Sessions)
- **Condition:** `sessions` array in storage is empty (`[]`).
- **Expected UI on Results view:**
  - Renders `"No experiment results recorded yet"` heading.
  - Displays `"0 completed experiments"`, `"—"` for unmeasured metrics (never `"0.0s"` as a fake average or synthetic benchmark bars).
  - Provides `"Start an experiment"` button.

### Example 3B: Complete Two-Variant Comparison (`B_PERFORMED_BETTER`)
- **Input Session (`exp-001`, `presentationOrder: 'AB'`):**
  - Variant A: `status: 'completed'`, `elapsedMs: 12400`, `incorrectClicks: [decoy('Initiate Ritual'), decoy('Subscribe & Save 15%'), dead-surface('Roast Level 02 badge')]` (`3` incorrect clicks).
  - Variant B: `status: 'completed'`, `elapsedMs: 3150`, `incorrectClicks: []` (`0` incorrect clicks).
- **Expected Output (`ComparisonReport`):**
  - `comparisonOutcome`: `'B_PERFORMED_BETTER'`
  - Speed delta: `9.25s faster on Version B` (`74.6%` reduction vs. Version A).
  - Error delta: `3 fewer incorrect clicks on Version B`.
  - Diagnostic Summary: Lists exact clicked items on Version A (`Initiate Ritual`, `Subscribe & Save 15%`, `Roast Level 02 badge`) with their failure mode tags (`Ambiguous Copy`, `Subscription Default Trap`, `False Affordance`).
  - Presentation Order Disclosed: `"Tested in order: Version A first (Interface 01) -> Version B second (Interface 02)"`.

### Example 3C: Partial Abandonment (One Succeeded, One Abandoned)
- **Input Session (`exp-002`, `presentationOrder: 'BA'`):**
  - Variant B: `status: 'completed'`, `elapsedMs: 3800`, `incorrectClickCount: 0`.
  - Variant A: `status: 'abandoned'`, `elapsedMs: 18200`, `incorrectClickCount: 4`.
- **Expected Output (`ComparisonReport`):**
  - `comparisonOutcome`: `'B_PERFORMED_BETTER'` (reason: `'Task completion: Version B completed while Version A was abandoned'`).
  - Version A card displays badge `"Incomplete (Abandoned)"` and does NOT count toward completion rate.
  - Speed delta readout explicitly states `"N/A — Version A was abandoned before completion"` (refusing to compute `18.2s - 3.8s = 14.4s faster` as if abandonment were a valid completion time).

### Example 3D: Both Variants Abandoned (`INCOMPLETE_COMPARISON`)
- **Input Session (`exp-003`):**
  - Variant A: `status: 'abandoned'`, `elapsedMs: 14000`, `incorrectClickCount: 3`.
  - Variant B: `status: 'abandoned'`, `elapsedMs: 9500`, `incorrectClickCount: 1`.
- **Expected Output (`ComparisonReport`):**
  - `comparisonOutcome`: `'INCOMPLETE_COMPARISON'`
  - Headline: `"Incomplete comparison — neither interface achieved task completion"`
  - No winner declared; speed delta states `"N/A — no completed tasks to compare"`.

### Example 3E: Conflicting Signals / Noise-Floor Inconclusive Evidence (`INCONCLUSIVE_EVIDENCE`)
- **Input Session (`exp-004`, `presentationOrder: 'AB'`):**
  - Variant A: `status: 'completed'`, `elapsedMs: 4100`, `incorrectClickCount: 1` (`decoy:Initiate Ritual`).
  - Variant B: `status: 'completed'`, `elapsedMs: 6400`, `incorrectClickCount: 0`.
- **Expected Output (`ComparisonReport`):**
  - `comparisonOutcome`: `'INCONCLUSIVE_EVIDENCE'`
  - Headline: `"Inconclusive evidence — trade-off between speed and click accuracy"`
  - No variant is declared objectively better; single-session badge reads `"Directional Session Evidence (N=1)"` and displays the methodological caveat: *"Task completion, elapsed time, and error clicks measure goal efficiency and friction for this prompt; they do not capture all dimensions of UX quality."*
- **Noise-floor rule:** If both variants complete with identical `incorrectClickCount` and `Math.abs(elapsedA - elapsedB) <= 300`, `comparisonOutcome` is also `'INCONCLUSIVE_EVIDENCE'` (`"Inconclusive evidence — completion times differ within 300 ms measurement noise"`).

### Example 3F: Multi-Session Local Cohort Aggregation
- **Input Cohort:** 3 stored sessions:
  - `exp-001`: A completed (`12400 ms`, 3 errors), B completed (`3150 ms`, 0 errors)
  - `exp-002`: A abandoned (`18200 ms`, 4 errors), B completed (`3800 ms`, 0 errors)
  - `exp-003`: A completed (`9600 ms`, 2 errors), B completed (`2950 ms`, 1 error)
- **Expected Aggregate Calculations (Exact):**
  - Total sessions: `3`
  - Version A completion rate: `2 / 3 (66.7%)`
  - Version B completion rate: `3 / 3 (100.0%)`
  - Version A mean completion time (completed runs only!): `(12400 + 9600) / 2 = 11000 ms (11.00s)` *(abandoned `18200 ms` run excluded from completion time average)*
  - Version B mean completion time: `(3150 + 3800 + 2950) / 3 = 3300 ms (3.30s)`
  - Total incorrect clicks: Version A = `9` (`3.0 / session`), Version B = `1` (`0.3 / session`).

---

## 4. Accessibility & Mobile Viewport Examples

### Example 4A: Keyboard-Only Experiment Completion
- **Action Sequence:** User presses `Tab` through Briefing -> `"Begin Task on Interface 01"` (`Enter`) -> `Tab` inside specimen to `[data-prooflab-target="primary-goal"]` -> presses `Enter` (or `Space`).
- **Expected Behavior:** Focus outlines (`2px solid #0F52BA`, `2px` offset) remain clearly visible on every control; `Enter`/`Space` activates the target and logs `inputMethod: 'keyboard'` alongside `status: 'completed'`.

### Example 4B: Keyboard Trap Prevention in Variant A vs. Abandon Dialog
- **Action Sequence:** While inside the Specimen Stage, pressing `Escape` does NOT silently exit the app; clicking or activating `"Abandon Task"` opens a modal dialog with `role="dialog"` and `aria-modal="true"`. Focus moves to `"Resume Task"` (safe default) or dialog container; `Tab` cycles cleanly between `"Resume Task"` and `"Confirm Abandonment"`; `Escape` closes the dialog and restores focus to `"Abandon Task"`.

### Example 4C: Mobile Viewport (`375 × 812`) Responsiveness
- **Action Sequence:** Load ProofLab at `375px` width, start an experiment, complete Stage 1 and Stage 2, and view Results.
- **Expected Behavior:**
  - `document.documentElement.scrollWidth <= window.innerWidth + 1` on every screen (Overview, Briefing, Stage 1, Intermission, Stage 2, Results).
  - Interactive touch targets (`Begin Task`, `Abandon Task`, specimen buttons) have minimum `44 × 44 px` hit areas.
  - Results comparison table reflows into stacked variant comparison cards on mobile without truncating metrics or horizontal clipping.

### Example 4D: Reduced Motion Compatibility
- **Condition:** Browser emulates `prefers-reduced-motion: reduce` OR user enables the HUD `"Reduce motion"` toggle.
- **Expected Behavior:** Stage transitions and comparative delta bars render at full final scale immediately (`transition-duration: 0ms`), with zero CSS keyframe animations or layout shifts.

---

## 5. Privacy & Storage Resilience Examples

### Example 5A: Local-Only Privacy & Zero External Network Calls
- **Condition:** Complete a full two-stage experiment with network monitoring enabled.
- **Expected Behavior:** Zero outbound `POST`, `PUT`, analytics beacon, or third-party font/CDN requests occur during the session (fonts are self-hosted via `@fontsource/*`; all data stays in `localStorage` under `prooflab.sessions.v1`).

### Example 5B: Corrupted `localStorage` JSON Recovery
- **Condition:** `localStorage.setItem('prooflab.sessions.v1', '{not-valid-json')` before app boot.
- **Expected Behavior:** App boots cleanly without crashing; storage adapter catches `SyntaxError`, quarantines/ignores the unreadable payload, returns `sessions: []`, sets `storageStatus: 'corrupted_recovered'`, and renders an honest warning banner:
  > `"Saved local results were unreadable and could not be loaded. Starting with a clean session ledger."`
  with a `"Dismiss"` and `"Clear Corrupted Data"` button.

### Example 5C: Unavailable / Quota-Exceeded `localStorage` Fallback
- **Condition:** Browser throws `QuotaExceededError` or `SecurityError` on `localStorage.setItem`.
- **Expected Behavior:** `ExperimentStore` falls back to an in-memory array for the current tab, preserves the participant's completed session in the Results view immediately, and surfaces `storageStatus: 'memory_fallback'` with banner:
  > `"Browser storage is unavailable. Your results are stored in memory for this session only and will clear when you close this tab."`

### Example 5D: Clearing Local Data & JSON Export
- **Action:** On the Results view with `2` stored sessions, user clicks `"Export JSON"` -> downloads `prooflab-results-v1.json` containing the exact valid `ExperimentSession[]` array. User then clicks `"Clear All Results"` -> confirms `"Delete Local Results"` -> `localStorage.getItem('prooflab.sessions.v1')` is removed/empty and UI immediately transitions to the honest empty state (Example 3A).
