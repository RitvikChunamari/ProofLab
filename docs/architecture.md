# ProofLab — Technical Architecture & Integration Design

## 1. Architectural Overview

ProofLab uses a **pure-domain-core + reactive-HUD + isolated-specimen** architecture:
- **Zero backend / zero paid APIs:** Everything executes client-side using standard Web APIs (`performance.now()`, `localStorage`, DOM Event Delegation, `Blob` export).
- **Deterministic & Unit-Testable Logic:** Timing math, counterbalancing, event classification, comparison rules, and storage validation live in pure TypeScript modules (`src/domain/`, `src/runner/`, `src/storage/`) decoupled from React rendering.
- **Same-Origin Specimen Harness (MVP):** Both test interfaces are mounted inside an isolated `SpecimenStage` container with CSS-scoped custom properties and declarative `data-prooflab-*` telemetry attributes.

### System Architecture Diagram

```mermaid
flowchart LR
    U["Participant (Mouse / Touch / Keyboard)"] --> HUD["Experiment Runner & HUD"]
    U --> STAGE["SpecimenStage (Event Delegation)"]
    STAGE -->|"data-prooflab-target / distractor / surface"| CLASSIFY["classifySpecimenInteraction()"]
    CLASSIFY -->|"Target | Decoy | Dead Surface"| MACHINE["experimentReducer (State Machine)"]
    HUD -->|"Start / Begin / Abandon / Clear"| MACHINE
    MACHINE -->|"Completed ExperimentSession"| STORE["BrowserSessionStore (localStorage + Memory Fallback)"]
    STORE -->|"sessions[]"| COMP["computeComparisonReport() & computeCohortSummary()"]
    COMP --> RESULTS["ResultsDashboard (Unblinded Diagnostics)"]
```

### Experiment Runner State Machine

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> briefing: "START_STUDY"
    briefing --> stage_1_ready: "ACCEPT_BRIEFING (Assign AB or BA)"
    stage_1_ready --> stage_1_running: "BEGIN_STAGE (t0 = performance.now)"
    stage_1_running --> stage_1_running: "RECORD_INCORRECT_CLICK"
    stage_1_running --> intermission: "COMPLETE_STAGE | CONFIRM_ABANDON"
    intermission --> stage_2_ready: "PROCEED_TO_STAGE_2"
    stage_2_ready --> stage_2_running: "BEGIN_STAGE (t0 = performance.now)"
    stage_2_running --> stage_2_running: "RECORD_INCORRECT_CLICK"
    stage_2_running --> completed_review: "COMPLETE_STAGE | CONFIRM_ABANDON (Persist Session)"
    completed_review --> briefing: "START_STUDY"
    completed_review --> idle: "RETURN_OVERVIEW"
```

---

## 2. Browser Security Research: Why Arbitrary External Websites Cannot Be Instrumented via `<iframe>`

A frequent misconception in usability tooling is assuming a web app can load any third-party URL (e.g., `https://example-ai-site.vercel.app`) inside an `<iframe>` and count clicks or completion times. Modern browser security boundaries strictly prohibit this across three independent layers:

1. **Framing Opt-Out (`X-Frame-Options` and CSP `frame-ancestors`)**:
   - Most production and AI-hosted sites send HTTP response headers such as `X-Frame-Options: SAMEORIGIN`, `X-Frame-Options: DENY`, or `Content-Security-Policy: frame-ancestors 'none'`.
   - When ProofLab attempts to embed such a URL in an `<iframe>`, the browser refuses to render the document and shows a browser-level error frame. JavaScript inside the parent ProofLab window cannot override or inspect this failure reliably.
2. **Same-Origin Policy (SOP) & DOM Isolation**:
   - Even when a cross-origin site permits framing, the browser isolates its browsing context. Accessing `iframe.contentDocument` or calling `iframe.contentWindow.document.addEventListener('click', ...)` immediately throws a `DOMException: SecurityError` (*Blocked a frame with origin "..." from accessing a cross-origin frame*).
   - Pointer clicks, keyboard focus targets, scroll positions, and button labels inside a cross-origin iframe are completely invisible to the parent document.
3. **Opaque Cross-Origin Navigation & Storage Partitioning**:
   - Cross-origin iframes hide internal URL/route transitions from the parent window, cannot share unpartitioned storage (`localStorage`/cookies due to storage partitioning), and can hijack top-level focus or navigation (`target="_top"`).

---

## 3. Honest 3-Tier Integration Path for External Websites

Rather than faking iframe instrumentation or relying on brittle proxy hacks that break auth and relative assets, ProofLab defines a transparent three-tier integration model:

| Tier | Scope | How Instrumentation Works | Security & Honesty Guarantees |
|---|---|---|---|
| **Tier 1 (MVP)** | Locally hosted specimen interfaces | React specimen modules mounted directly inside `SpecimenStage` (`same-origin` DOM). Declarative `data-prooflab-target`, `data-prooflab-distractor`, and `data-prooflab-surface` attributes drive deterministic telemetry. | 100% reliable pointer, touch, and keyboard capture; zero network/CORS issues; zero iframe errors. |
| **Tier 2 (Near-Term)** | User-owned external sites (e.g., two Vercel/Netlify previews of AI prompts) | Site owner embeds a tiny open-source `<script src=".../prooflab-bridge.js" data-study="...">` snippet. The snippet listens inside the owned origin and emits structured `ProofLabBridgeEvent` messages via `window.parent.postMessage(...)` to an explicit `allowedOrigin` allowlist. | Opt-in consent by site owner; respects SOP and CSP; validates `event.origin` on every incoming message. |
| **Tier 3 (Future)** | Arbitrary third-party live URLs (without modifying site source) | Local CLI runner (`npx prooflab compare <urlA> <urlB>`) launches a local Playwright browser context, injects instrumentation via `page.addInitScript()` and `page.exposeBinding()`, and streams telemetry back to the ProofLab Results UI over `localhost`. | Runs outside iframe constraints in a real Chromium/WebKit browser with explicit user launch; requires no server-side site changes. |

---

## 4. Core Domain Model & TypeScript Contracts

All components and tests share these exact interfaces in `src/domain/types.ts`:

```typescript
export type VariantId = 'A' | 'B';
export type PresentationOrder = 'AB' | 'BA';
export type TaskStatus = 'completed' | 'abandoned';
export type InputMethod = 'pointer' | 'keyboard';
export type IncorrectClickCategory = 'decoy' | 'dead-surface';

export interface IncorrectClickEvent {
  id: string;
  timestampOffsetMs: number;
  category: IncorrectClickCategory;
  targetId: string;
  label: string;
  reason: string;
  inputMethod: InputMethod;
}

export interface VariantRunResult {
  variantId: VariantId;
  blindedLabel: 'Interface 01' | 'Interface 02';
  testedFirst: boolean;
  status: TaskStatus;
  succeeded: boolean;
  elapsedMs: number;
  completionInputMethod: InputMethod | null;
  incorrectClicks: IncorrectClickEvent[];
  incorrectClickCount: number;
  startedAtIso: string;
  endedAtIso: string;
}

export interface ExperimentSession {
  schemaVersion: 1;
  sessionId: string;
  studyId: string;
  presentationOrder: PresentationOrder;
  createdAtIso: string;
  variantA: VariantRunResult;
  variantB: VariantRunResult;
}

export type ComparisonOutcome =
  | 'A_PERFORMED_BETTER'
  | 'B_PERFORMED_BETTER'
  | 'INCONCLUSIVE_EVIDENCE'
  | 'TIE'
  | 'INCOMPLETE_COMPARISON';

export interface ComparisonReport {
  sessionId: string;
  outcome: ComparisonOutcome;
  outcomeSummary: string;
  testedFirstVariant: VariantId;
  methodologicalCaveat: string;
  timeDeltaMs: number | null; // null whenever either variant was abandoned
  timeDeltaLabel: string;
  errorDeltaCount: number;    // variantA.incorrectClickCount - variantB.incorrectClickCount
  diagnosticsA: DiagnosticFinding[];
  diagnosticsB: DiagnosticFinding[];
}

export interface DiagnosticFinding {
  targetId: string;
  label: string;
  category: IncorrectClickCategory;
  reason: string;
  count: number;
}

export interface CohortSummary {
  totalSessions: number;
  variantACompletedCount: number;
  variantBCompletedCount: number;
  variantACompletionRate: number | null; // null if totalSessions === 0
  variantBCompletionRate: number | null;
  variantAMeanCompletedMs: number | null; // computed strictly over status === 'completed'
  variantBMeanCompletedMs: number | null;
  variantATotalIncorrectClicks: number;
  variantBTotalIncorrectClicks: number;
}

export type StorageHealthStatus =
  | 'persistent_ok'
  | 'corrupted_recovered'
  | 'memory_fallback';
```

---

## 5. Specimen Telemetry Delegation Contract

Inside `SpecimenStage.tsx`, telemetry relies on **event bubbling** from standard HTML/React controls, ensuring zero monkey-patching of specimen event handlers:

1. **Primary Goal Attribute**: `data-prooflab-target="primary-goal"`
   - Placed strictly on the single control fulfilling the task prompt.
   - Pointer click or native button `Enter`/`Space` activation invokes `classifySpecimenInteraction`, returning `{ kind: 'primary-goal', inputMethod }`.
2. **Competing Interactive Distractor Attribute**: `data-prooflab-distractor="<id>"` (paired with `data-prooflab-reason="..."` and `data-prooflab-label="..."`)
   - Placed on competing CTAs, subscription toggles, or misleading secondary buttons.
   - Any non-target interactive descendant (`button`, `a`, `input`, `select`, `[role="button"]`) without `data-prooflab-distractor` still safely classifies as `{ kind: 'incorrect', category: 'decoy' }` using its accessible text/name so no interactive misclick is ever dropped.
3. **Non-Interactive Decorative Surface Attribute**: `data-prooflab-surface="<id>"`
   - Placed on badge pills, fake chips, or card wrappers that visually suggest clickability without real action.
   - Any click inside the specimen stage that matches neither `primary-goal` nor an interactive element resolves to `{ kind: 'incorrect', category: 'dead-surface' }` using the nearest `[data-prooflab-surface]` metadata or fallback region name.
4. **Input Method Detection**:
   - Keyboard activation of native `<button>` elements fires a `MouseEvent` with `event.detail === 0` (whereas pointer clicks have `event.detail >= 1`), allowing accurate `pointer` vs. `keyboard` classification across browsers without overriding native keyboard accessibility.

---

## 6. Tech Stack Justification (RC's Frontend Skill Rubric)

Every dependency is free, open-source, lightweight, and selected only where native platform APIs fall short:

| Choice | Role | Justification vs. Alternatives |
|---|---|---|
| **React 19 + TypeScript + Vite** | UI framework, strict typing, fast bundler | Clean component isolation for two distinct specimen designs; zero runtime overhead compared to full-stack meta-frameworks (Next.js/Remix aren't needed for a zero-backend local lab). |
| **Vanilla CSS + CSS Modules / Custom Properties** | Swiss-editorial design system & specimen isolation | Direct control over CSS Grid (`12-col`), `clamp()` typography, `prefers-reduced-motion`, and strict CSS containment between the Lab HUD and the flashy Variant A specimen without Tailwind class collisions. |
| **@fontsource/ibm-plex-sans, @fontsource/ibm-plex-mono, @fontsource/newsreader** | Self-hosted open-source typography | Guarantees zero third-party network requests (privacy + offline reproducibility) and avoids generic AI defaults (`Inter`, `Space Grotesk`). |
| **Vitest** | Unit & component BDD test runner | Sub-second feedback loop for domain math, state machine transitions, storage recovery, and Gherkin-mapped domain specifications. |
| **Playwright + @axe-core/playwright** | Real-browser BDD verification & WCAG 2.2 AA auditing | Executes the actual `.feature` user journeys across desktop (`1280×800`) and mobile (`375×812`), checks `scrollWidth <= innerWidth + 1`, tests `prefers-reduced-motion`, and validates keyboard focus + axe violations. |
| **Explicitly Omitted** | Redux, Chart.js/Recharts, GSAP, Tailwind, Express | No heavy charting library needed for 2-bar proportional delta SVG/CSS comparisons; CSS transitions handle the single 320ms signature motion; no backend server needed. |
