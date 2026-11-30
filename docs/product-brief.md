# ProofLab — Product Brief

## 1. Product Vision & Thesis

AI coding and UI generation tools make it effortless to produce interfaces that look impressive in a static screenshot or a 5-second scroll video—awash in glassmorphic overlays, ambient gradients, kinetic typography, and clever marketing copy. Yet visual polish frequently masks severe usability failures: buried primary actions, ambiguous calls-to-action, false affordances, poor contrast, and broken keyboard flows.

**ProofLab** is an empirical usability laboratory that helps builders, designers, and researchers answer one question with evidence: **Is an AI-generated website actually usable, or merely visually impressive?**

ProofLab operationalizes the core philosophy of [RC's Frontend Skill](https://github.com/RitvikChunamari/rcs-frontend-skill):
- *"Functional truth over demos."*
- *"Distinctiveness never overrides task success or measurable responsiveness."*
- *"Effects on engagement, task completion and performance must be tested for the actual product and audience."*

Participants receive one concrete user task, perform that exact task across two versions of the same interface presented in counterbalanced order, and immediately see objective behavioral evidence—task completion, elapsed time, and incorrect clicks (split into competing decoy actions vs. dead clicks on non-interactive surfaces)—explaining *which* design performed better and *why*.

---

## 2. Competitive Landscape & ProofLab's Differentiation

| Platform | Primary Strength | Key Limitations for AI-Generated UI Validation | How ProofLab Differs |
|---|---|---|---|
| **Maze** | Figma prototype testing & enterprise discovery surveys | Heavy setup; optimized for static Figma hotspot graphs rather than live DOM/CSS/keyboard behavior; enterprise pricing tiers. | Tests real, interactive DOM specimens with full keyboard, focus, and responsive fidelity; zero-config local execution; 100% free & open-source. |
| **Lyssna (UsabilityHub)** | First-click tests, 5-second tests, preference polls | First-click on static screenshots misses multi-element DOM distractions, keyboard navigation, and hover/focus affordances; preference polls measure *aesthetic opinion* rather than *task usability*. | Measures end-to-end task completion, elapsed time, and categorizeable error clicks inside live interfaces rather than opinion polling. |
| **Lookback / UserTesting** | Moderated video interviews & global participant panels | High cost (thousands/year), requires video recording/PII consent, heavy operational overhead for rapid A/B design iteration. | Privacy-first, zero-PII local telemetry; instant side-by-side diagnostic attribution without video recording or external cloud accounts. |
| **Autonomous AI Testers (Swarm, Uxia)** | Synthetic LLM agents clicking through staging sites | Synthetic agents hallucinate human reading patterns and cannot replace real human perception of visual hierarchy or cognitive load. | Built for real human participants executing controlled, counterbalanced within-subjects experiments with transparent telemetry. |

### What ProofLab Does Differently
1. **Within-Subjects Counterbalanced A/B Protocol**: Every participant attempts the *same task* on *both interfaces*, with presentation order balanced (`A -> B` vs. `B -> A`) and variant names blinded (`Interface 01` and `Interface 02`) during execution to reduce learning/fatigue bias and expectation bias.
2. **Diagnostic Error Attribution ("Why It Happened")**: Instead of reporting a raw click count or a heatmap blob, ProofLab classifies every non-target interaction by semantic intent—distinguishing **Decoy Clicks** (clicking a competing interactive element with vague or distracting copy) from **Dead Clicks** (clicking a non-interactive badge or card that looked clickable)—and maps each error to concrete UX failure modes.
3. **Honest Statistics & Zero Fabricated Telemetry**: If no experiments exist, ProofLab displays an honest empty state. If a participant abandons a task on one or both versions, ProofLab marks the run incomplete and refuses to compute misleading speed winners between an abandoned task and a completed task.

---

## 3. Target MVP User Journey

1. **Open ProofLab (Lab Overview)**: The visitor lands on the ProofLab study overview, sees the active experiment brief (*"Vespera Roasters — Single-Origin Espresso Order"*), reads the local-only privacy notice, and can either start a new experiment or inspect existing results.
2. **Task Briefing**: Before the timer starts, the participant sees the exact task instruction:
   > **Task:** *"You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order."*
3. **Stage 1 — First Interface (`Interface 01`)**:
   - Presentation order is assigned via counterbalancing (`A -> B` or `B -> A`).
   - The timer starts only when the participant clicks **"Begin Task on Interface 01"**.
   - As the participant interacts with the specimen, ProofLab records incorrect clicks (decoy controls or dead surfaces) without interrupting the flow, until the participant either activates the primary target (`completed`) or clicks **"Abandon Task"** (`abandoned`).
4. **Intermission / Stage Transition**: A calm, untimed transition screen confirms Stage 1 is recorded and prepares the participant to perform the **exact same task** on `Interface 02`.
5. **Stage 2 — Second Interface (`Interface 02`)**:
   - The participant clicks **"Begin Task on Interface 02"**.
   - ProofLab records completion/abandonment, elapsed time, and incorrect clicks for the second version.
6. **Results & Comparative Diagnosis**:
   - Variants are unblinded:
     - **Version A ("Aura Brew — AI Spectacle Variant")**: A visually flashy interface exhibiting common AI-generated usability traps (competing neon/glass CTAs, vague poetic labels like *"Initiate Ritual"*, default subscription dark-pattern toggle, decorative non-clickable badges that look like buttons).
     - **Version B ("Vespera Index — Swiss-Editorial Utility Variant")**: An intentional interface built with RC's Frontend Skill principles (clear typographic hierarchy, explicit price/weight labels, unambiguous `"Order 1× 250g Bag — $22"` button, zero competing primary CTAs).
   - The participant sees their run's side-by-side metrics, presentation order disclosure, element-level click breakdown, and cohort summary across all local runs.

---

## 4. Data & Measurement Definitions

All metrics are deterministic, unit-tested, and stored locally in browser `localStorage` under a versioned key (`prooflab.sessions.v1`) with an in-memory fallback.

| Metric / Field | Identifier | Exact Definition & Formula | Edge-Case Rules |
|---|---|---|---|
| **Presentation Order** | `presentationOrder` | `'AB' \| 'BA'` | Alternates deterministically by local session count (`count % 2 === 0 ? 'AB' : 'BA'`) unless explicitly overridden via `?order=AB\|BA`. |
| **Task Status** | `status` | `'completed' \| 'abandoned'` | A task is `'completed'` iff `[data-prooflab-target="primary-goal"]` is activated via pointer click or keyboard (`Enter`/`Space`). Otherwise `'abandoned'`. |
| **Task Success** | `succeeded` | `boolean` (`status === 'completed'`) | Abandoned tasks are `false` and never counted in success numerator. |
| **Elapsed Time (ms)** | `elapsedMs` | `Math.max(0, Math.round(endedAtMonotonicMs - startedAtMonotonicMs))` | Measured via `performance.now()` from clicking **"Begin Task"** to target activation or abandonment confirmation. Intermission time is excluded. |
| **Incorrect Clicks** | `incorrectClicks` | `Array<IncorrectClickEvent>` (`incorrectClickCount = incorrectClicks.length`) | Every pointer click or keyboard activation inside the specimen stage that does not hit `[data-prooflab-target="primary-goal"]`. |
| **Decoy Click** | `category: 'decoy'` | Activation on an interactive non-target control (`[data-prooflab-distractor]` or non-target `button`/`a`/`input`). | Captures the control's human-readable label and diagnostic reason (e.g., *"Ambiguous CTA label"* or *"Subscription trap"*). |
| **Dead Click** | `category: 'dead-surface'` | Pointer click on a non-interactive element inside the specimen stage. | Captures the nearest semantic region or `[data-prooflab-surface]` label (e.g., *"Unlinked 'Roast Level 02' badge looks like a filter button"*). |
| **Comparative Winner** | `comparisonOutcome` | `'A_PERFORMED_BETTER' \| 'B_PERFORMED_BETTER' \| 'TIE' \| 'INCOMPLETE_COMPARISON'` | Computed only when a session has records for both A and B. If one variant succeeded and one was abandoned, the completed variant wins on task completion, and time delta is marked `'N/A (incomplete)'`. If both were abandoned, outcome is `'INCOMPLETE_COMPARISON'`. |

---

## 5. UI Design Direction (Swiss-Editorial Laboratory Aesthetic)

Following [RC's Frontend Skill](https://github.com/RitvikChunamari/rcs-frontend-skill) (`references/style-atlas.md` & `references/style-composition.md`):

### Style Decision Record (SDR)
- **Visual Thesis**: *An empirical usability instrument framed like a Swiss metrological publication—architectural hairline grids, carbon ink on cool archival paper, tabular monospace telemetry, and restrained, structure-reinforcing motion.*
- **Three Visual Adjectives**: **Metrological**, **Editorial**, **Uncluttered**.
- **Dominant Style**: **12. Swiss / International Typographic Style** — 12-column CSS Grid, exposed `1px solid` structural borders, explicit index numbers (`EXP-01`, `STAGE 01/02`), strict left-axis alignment, tabular numeric readouts.
- **Secondary Influence**: **2. Human Editorial** — High-contrast serif analytical headings and readable long-form diagnostic commentary explaining *why* an interface succeeded or failed.
- **Explicitly Rejected Styles**:
  1. *Ambient Tech / Aurora*: Rejected because dark glowing gradients and neon box-shadows are generic AI SaaS clichés and visually interfere with the specimen viewport.
  2. *Glassmorphism / Frost*: Rejected because translucent floating chrome reduces contrast and obscures specimen boundaries.

### Color Token System
| Token | Hex | Role & WCAG Contrast |
|---|---|---|
| `--pl-canvas` | `#F8F9FA` | Cool archival paper background |
| `--pl-surface` | `#FFFFFF` | Specimen frame & primary data table surface |
| `--pl-surface-recessed` | `#EEF0F3` | Instrument header well & secondary panels |
| `--pl-ink` | `#111315` | Primary carbon ink (`17.8:1` on `#FFFFFF`) |
| `--pl-ink-secondary` | `#3F464E` | Body copy (`9.4:1` on `#FFFFFF`) |
| `--pl-ink-muted` | `#5E6670` | Captions, axis labels, index codes (`5.7:1` on `#FFFFFF`, passes WCAG AA) |
| `--pl-rule` | `#D0D7DE` | Exposed `1px` structural grid hairlines |
| `--pl-rule-strong` | `#111315` | Section divider rule (`2px` / `1px`) |
| `--pl-accent` | `#0F52BA` | Metrological Cobalt — primary interactive controls & `2px` focus rings |
| `--pl-signal-success` | `#0D7A4E` | Verified completion badge & positive delta indicator |
| `--pl-signal-error` | `#C92A2A` | Swiss Signal Vermilion — incorrect click markers & abandon actions |
| `--pl-signal-warning` | `#B45309` | Incomplete task status & storage fallback banner |

### Typography Roles (Open-Source via Fontsource, Zero Generic AI Default Fonts)
- **UI & Structural Headings (`--pl-font-sans`)**: `'IBM Plex Sans'`, `-apple-system`, `sans-serif` (Weights: `400`, `500`, `600`). Chosen for its Swiss-industrial clarity and unmistakable distinction from overused defaults (`Inter`, `Plus Jakarta Sans`, `Space Grotesk`).
- **Editorial Analysis & Study Briefs (`--pl-font-serif`)**: `'Newsreader'`, `Georgia`, `serif` (Weights: `400`, `500`, italic). Used for study hypotheses and the diagnostic narrative on the Results view.
- **Telemetry & Timers (`--pl-font-mono`)**: `'IBM Plex Mono'`, `ui-monospace`, `monospace` (`font-variant-numeric: tabular-nums`). Used for millisecond durations, click counters, session IDs, and grid coordinates.

### Motion Signature & Accessibility Guardrails
- **Signature Moment**: The **Comparative Delta Bar Draw & Stage Shutter Transition** (`320ms`, `cubic-bezier(0.22, 1, 0.36, 1)`) using composited `transform: scaleX()` and `opacity`.
- **Zero-Interference Rule**: While a task timer is running, the ProofLab HUD executes **zero continuous animations** (not even a ticking millisecond counter in the header, which causes distraction and anxiety; elapsed time is recorded silently and revealed on completion).
- **Reduced Motion**: Under `@media (prefers-reduced-motion: reduce)` or when the in-app Reduced Motion toggle is active, all transitions collapse to `0ms` while preserving every state cue.

---

## 6. Explicit Scope Boundaries (What Is Out of Scope for MVP)

To keep the MVP focused, honest, and dependency-light, the following are **explicitly out of scope**:
1. **Arbitrary External URL Iframe Injection**: Browser `X-Frame-Options`, CSP `frame-ancestors`, and the Same-Origin Policy prohibit inspecting clicks inside arbitrary third-party iframes. ProofLab MVP tests locally hosted specimens and documents an honest 3-tier integration architecture for external sites.
2. **Generic AI Website Prompt Generator**: ProofLab evaluates and compares interfaces; it is not a text-to-website generator.
3. **Paid APIs, Cloud Accounts, Authentication, or Subscriptions**: 100% local, open-source, and free to run.
4. **Fake Statistical Significance / Fabricated Benchmarks**: ProofLab never invents synthetic baseline cohorts, p-values, or "Industry Average" numbers.
5. **Webcam Eye-Tracking or Screen Recording**: No camera/microphone permissions or PII collection.
