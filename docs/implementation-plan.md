# ProofLab MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build ProofLab, a zero-backend local usability testing instrument that compares two contrasting web interfaces using a counterbalanced within-subjects protocol and explains which design performed better and why.

**Architecture:** ProofLab separates pure deterministic domain logic (`src/domain/`, `src/runner/`, `src/storage/`) from a Swiss-editorial React HUD (`src/components/`) and two isolated same-origin DOM specimens (`src/specimens/`). Every user feature is driven strictly through the SBE/BDD loop (`Example -> Gherkin scenario -> Failing test -> Implementation -> Passing test -> Browser verification`), verified across Vitest unit/component specs and Playwright + `@axe-core/playwright` end-to-end runs.

**Tech Stack:** React 19, TypeScript, Vite, Vanilla CSS custom properties, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `@fontsource/newsreader`, Vitest, Testing Library, Playwright, `@axe-core/playwright`.

**Spec:** [Product Brief](./product-brief.md) · [Examples](./examples.md) · [Architecture](./architecture.md) · [Features](../features/)

## Global Constraints

- Zero paid APIs, cloud accounts, authentication, or third-party network calls at runtime; fonts are self-hosted via `@fontsource/*`.
- Local storage persists under exact key `prooflab.sessions.v1` with `schemaVersion: 1` and graceful in-memory fallback on write errors.
- Specimen telemetry relies exclusively on `data-prooflab-target="primary-goal"`, `data-prooflab-distractor="<id>"`, `data-prooflab-surface="<id>"`, `data-prooflab-label`, and `data-prooflab-reason`.
- Shared task prompt verbatim across Briefing, Stage 1, Intermission, and Stage 2: `"You want to buy a single 250g bag of Ethiopian Yirgacheffe (Whole Bean) as a one-time purchase (not a recurring subscription). Find and activate the action that places this one-time order."`
- Variant identities remain blinded as `"Interface 01"` and `"Interface 02"` until the Results view unblinds `"Aura Brew (AI Spectacle Variant)"` (Version A) and `"Vespera Index (Swiss-Editorial Utility Variant)"` (Version B).
- Zero continuous animations during active task timing; `@media (prefers-reduced-motion: reduce)` collapses transition durations to `0ms`.
- Mobile (`375x812`) and desktop (`1280x800`) views must have zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth + 1`) and zero critical/serious axe-core WCAG 2.2 AA violations.

## Review Focus

1. **Rapid double-click on primary target**: Clicking `[data-prooflab-target="primary-goal"]` twice within 40 ms must record one completion and never leak an extra click into Stage 2 — pinned in Task 5 (`tests/runner/experimentMachine.test.ts`).
2. **Corrupted `localStorage` JSON at boot**: Invalid JSON or wrong schema under `prooflab.sessions.v1` must quarantine cleanly and show an honest recovery banner rather than throwing — pinned in Task 3 (`tests/storage/sessionStore.test.ts`).
3. **`QuotaExceededError` / `SecurityError` during save**: Browser write blocks must transparently fall back to an in-memory session array and surface a non-blocking warning — pinned in Task 3 (`tests/storage/sessionStore.test.ts`).
4. **Misleading speed comparison on abandoned runs**: Whenever either variant has `status: 'abandoned'`, `timeDeltaMs` must be `null` and `timeDeltaLabel` must explain why speed cannot be compared — pinned in Task 2 (`tests/domain/experimentEngine.test.ts`).
5. **Keyboard `Enter`/`Space` parity & mobile `375px` layout integrity**: Keyboard activation (`event.detail === 0`) and `375x812` navigation must complete both variants without focus traps or overflow — pinned in Task 4 (`tests/specimens/SpecimenStage.test.tsx`) and Task 7 (`tests/e2e/bdd-journeys.spec.ts`).

---

### Task 1: Project Scaffolding, Design Tokens & Test Runner Harness

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `playwright.config.ts`
- Create: `index.html`
- Create: `src/styles/tokens.css`
- Create: `src/styles/global.css`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Test: `tests/smoke/boot.test.tsx`

**Interfaces:**
- Consumes: None (project root)
- Produces: CSS custom properties (`--pl-canvas: #F8F9FA`, `--pl-surface: #FFFFFF`, `--pl-ink: #111315`, `--pl-accent: #0F52BA`, `--pl-signal-success: #0D7A4E`, `--pl-signal-error: #C92A2A`, `--pl-signal-warning: #B45309`, `--pl-font-sans`, `--pl-font-serif`, `--pl-font-mono`), npm scripts (`dev`, `build`, `typecheck`, `test`, `test:e2e`), and minimal root `<App />`.

- [ ] **Step 1: Write the failing smoke test (`tests/smoke/boot.test.tsx`)**

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../../src/App';

describe('ProofLab boot smoke check', () => {
  it('renders the ProofLab landmark and title', () => {
    render(<App />);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /ProofLab/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/smoke/boot.test.tsx`
Expected: FAIL (`Cannot find module '../../src/App'` / uninitialized project).

- [ ] **Step 3: Initialize Vite + React + TypeScript + `@fontsource/*` + Vitest + Playwright configs and CSS token files**

Install open-source dependencies (`react`, `react-dom`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `@fontsource/newsreader`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `@playwright/test`, `@axe-core/playwright`), define `src/styles/tokens.css` with exact Swiss-editorial tokens from `docs/product-brief.md` Section 5 and `@media (prefers-reduced-motion: reduce)` rule, and create minimal `src/App.tsx` exporting `export function App(): JSX.Element` rendering `<header>` + `<h1>ProofLab</h1>`.

- [ ] **Step 4: Run smoke test, typecheck, and build**

Run: `npx vitest run tests/smoke/boot.test.tsx && npm run typecheck && npm run build`
Expected: PASS (`1 passed`), zero TypeScript errors, clean Vite bundle in `dist/`.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts vitest.config.ts playwright.config.ts index.html src/ tests/smoke/boot.test.tsx
git commit -m "chore: scaffold ProofLab Vite + TypeScript + Swiss-editorial tokens and test harness"
```

---

### Task 2: Pure Domain Engine — Counterbalancing, Telemetry Classifier, & Honest Comparison

**Files:**
- Create: `src/domain/types.ts`
- Create: `src/domain/studyDefinition.ts`
- Create: `src/domain/experimentEngine.ts`
- Test: `tests/domain/experimentEngine.test.ts`

**Interfaces:**
- Consumes: `docs/examples.md` & `docs/architecture.md` Section 4 contracts.
- Produces:
  - All exported types in `src/domain/types.ts` (including `TelemetryClassification`)
  - `VESPERA_STUDY` in `src/domain/studyDefinition.ts`
  - `assignPresentationOrder(priorSessionCount: number, queryOrder?: string | null): PresentationOrder`
  - `getVariantForStage(order: PresentationOrder, stageIndex: 0 | 1): VariantId`
  - `classifySpecimenInteraction(target: EventTarget | null, specimenRoot: HTMLElement, eventDetail?: number): TelemetryClassification`
  - `createVariantRunResult(params: CreateVariantRunResultParams): VariantRunResult`
  - `computeComparisonReport(session: ExperimentSession): ComparisonReport`
  - `computeCohortSummary(sessions: readonly ExperimentSession[]): CohortSummary`

- [ ] **Step 1: Write failing BDD-aligned unit tests (`tests/domain/experimentEngine.test.ts`)**

Test the exact SBE tables from `docs/examples.md` and `features/experiment_ordering_and_fairness.feature` + `features/results_and_honest_states.feature`:
- `assignPresentationOrder(0)` -> `'AB'`; `(1)` -> `'BA'`; `(0, 'BA')` -> `'BA'`; `(1, 'INVALID')` -> `'BA'`.
- `classifySpecimenInteraction` classifies `[data-prooflab-target="primary-goal"]` as `{ kind: 'primary-goal', inputMethod: 'pointer' | 'keyboard' }`, `[data-prooflab-distractor]` / fallback interactive elements as `{ kind: 'incorrect', category: 'decoy', ... }`, and non-interactive nodes as `{ kind: 'incorrect', category: 'dead-surface', ... }`.
- `createVariantRunResult` sets `succeeded: status === 'completed'`, clamps `elapsedMs >= 0` (`Math.max(0, Math.round(endedAtMs - startedAtMs))`), and preserves `incorrectClickCount === incorrectClicks.length`.
- `computeComparisonReport` for Example 3B (`A: 12400ms / 3 errors`, `B: 3150ms / 0 errors`) -> `outcome: 'B_PERFORMED_BETTER'`, `timeDeltaMs: 9250`, `errorDeltaCount: 3`.
- `computeComparisonReport` for Example 3C (`A: abandoned 18200ms`, `B: completed 3800ms`) -> `outcome: 'B_PERFORMED_BETTER'`, `timeDeltaMs: null`, `timeDeltaLabel` containing `'Version A incomplete'`.
- `computeComparisonReport` for Example 3D (both abandoned) -> `outcome: 'INCOMPLETE_COMPARISON'`, `timeDeltaMs: null`.
- `computeCohortSummary` for Example 3E (`3` sessions, 1 abandoned on A) -> `variantACompletionRate: 2 / 3`, `variantAMeanCompletedMs: 11000`, `variantBMeanCompletedMs: 3300`, and `totalSessions === 0` -> `null` rates/means.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/domain/experimentEngine.test.ts`
Expected: FAIL (`Cannot find module '../../src/domain/experimentEngine'`).

- [ ] **Step 3: Implement `src/domain/types.ts`, `src/domain/studyDefinition.ts`, and `src/domain/experimentEngine.ts`**

Implement the exact type definitions from `docs/architecture.md` Section 4, `VESPERA_STUDY` with the verbatim shared task prompt, DOM traversal via `Element.closest(...)` inside `classifySpecimenInteraction`, and honest completion/time/error attribution math.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/domain/experimentEngine.test.ts`
Expected: PASS (all scenarios green).

- [ ] **Step 5: Commit**

```bash
git add src/domain/ tests/domain/experimentEngine.test.ts
git commit -m "feat: add pure domain engine for counterbalancing, click classification, and honest comparison"
```

---

### Task 3: Resilient Local Storage Adapter & Privacy Controls

**Files:**
- Create: `src/storage/sessionStore.ts`
- Test: `tests/storage/sessionStore.test.ts`

**Interfaces:**
- Consumes: `ExperimentSession`, `StorageHealthStatus` (`src/domain/types.ts`)
- Produces:
  - `PROOFLAB_STORAGE_KEY = 'prooflab.sessions.v1'`
  - `createBrowserSessionStore(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): SessionStore`
  - Methods: `readSessions(): { sessions: ExperimentSession[]; status: StorageHealthStatus }`, `saveSession(session: ExperimentSession): { sessions: ExperimentSession[]; status: StorageHealthStatus }`, `clearAll(): { sessions: ExperimentSession[]; status: StorageHealthStatus }`, `exportSessionsJson(sessions: readonly ExperimentSession[]): string`

- [ ] **Step 1: Write failing tests (`tests/storage/sessionStore.test.ts`)**

Cover `features/privacy_and_storage_resilience.feature` Examples 5B, 5C, and 5D:
- Empty storage -> `{ sessions: [], status: 'persistent_ok' }`.
- Corrupted JSON (`"{bad-json"`) or invalid schema (`[{ "schemaVersion": 99 }]`) -> returns `{ sessions: [], status: 'corrupted_recovered' }` without throwing.
- Mock `Storage.setItem` throwing `DOMException('QuotaExceededError')` -> `saveSession` returns `{ sessions: [session], status: 'memory_fallback' }` and subsequent `readSessions()` in the same store instance still returns `[session]`.
- `clearAll()` deletes `prooflab.sessions.v1` and resets in-memory array.
- `exportSessionsJson()` produces valid formatted JSON matching saved sessions.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/sessionStore.test.ts`
Expected: FAIL (`Cannot find module '../../src/storage/sessionStore'`).

- [ ] **Step 3: Implement `src/storage/sessionStore.ts`**

Validate every parsed record strictly (`schemaVersion === 1`, valid `presentationOrder`, finite non-negative `elapsedMs`, valid `status` enums). Quarantine malformed payloads without crashing and switch cleanly to an in-memory buffer whenever `getItem`/`setItem` throws.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/sessionStore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/storage/sessionStore.ts tests/storage/sessionStore.test.ts
git commit -m "feat: add resilient localStorage adapter with corruption quarantine and memory fallback"
```

---

### Task 4: Specimen Stage & Contrasting Example Websites (Version A vs. Version B)

**Files:**
- Create: `src/specimens/SpecimenStage.tsx`
- Create: `src/specimens/VariantAuraBrew.tsx`
- Create: `src/specimens/VariantVesperaIndex.tsx`
- Create: `src/styles/specimens.css`
- Test: `tests/specimens/SpecimenStage.test.tsx`

**Interfaces:**
- Consumes: `classifySpecimenInteraction`, `TelemetryClassification` (`src/domain/experimentEngine.ts`), `VariantId`, `InputMethod` (`src/domain/types.ts`)
- Produces:
  - `SpecimenStage(props: { variantId: VariantId; isActive: boolean; onPrimaryGoalActivated: (method: InputMethod) => void; onIncorrectClick: (event: Omit<IncorrectClickEvent, 'id' | 'timestampOffsetMs'>) => void }): JSX.Element`
  - `VariantAuraBrew` (Version A) and `VariantVesperaIndex` (Version B), each exposing exactly one `[data-prooflab-target="primary-goal"]` control and keyboard-accessible semantics.

- [ ] **Step 1: Write failing component tests (`tests/specimens/SpecimenStage.test.tsx`)**

Verify against `features/task_completion.feature` and `features/accessibility_and_mobile.feature`:
- In Variant A (`variantId="A"`): clicking `"Initiate Ritual"` (`[data-prooflab-distractor="poetic-ritual-cta"]`) fires `onIncorrectClick` with `category: 'decoy'` and `label: 'Initiate Ritual'` and renders a non-blocking inline feedback message; clicking `"Roast Level 02"` (`[data-prooflab-surface="roast-pill"]`) fires `onIncorrectClick` with `category: 'dead-surface'`; clicking `"Order Single 250g Bag ($22)"` (`[data-prooflab-target="primary-goal"]`) fires `onPrimaryGoalActivated`.
- In Variant B (`variantId="B"`): pressing `Tab` + `Enter` on `"Order 1× 250g Bag — $22"` (`[data-prooflab-target="primary-goal"]`) fires `onPrimaryGoalActivated`.
- Both variants have strictly `1` `[data-prooflab-target="primary-goal"]` element in the DOM.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/specimens/SpecimenStage.test.tsx`
Expected: FAIL (`Cannot find module '../../src/specimens/SpecimenStage'`).

- [ ] **Step 3: Implement `SpecimenStage.tsx`, `VariantAuraBrew.tsx`, `VariantVesperaIndex.tsx`, and `src/styles/specimens.css`**

- **Variant A ("Aura Brew")**: Dark glossy aesthetic with competing CTAs (`"Initiate Ritual"`, `"Unlock Reserve Club"`, default selected `"Subscribe & Save 15% ($18.70/mo)"` radio trap, decorative non-interactive pills `"Roast Level 02"` & `"Direct Trade"`), placing the real one-time `"Order Single 250g Bag ($22)"` button in a visually quiet lower panel. Must still preserve WCAG keyboard accessibility (zero keyboard traps) so usability differences reflect genuine IA/copy/hierarchy defects rather than broken HTML.
- **Variant B ("Vespera Index")**: Swiss-editorial product spec sheet with explicit roast/origin metadata, clear one-time vs. subscription radio group defaulting to `"One-time purchase — $22"`, and unmistakable `[data-prooflab-target="primary-goal"]` button `"Order 1× 250g Bag — $22"`.
- Scope Variant A dark styles strictly under `.specimen-aura-brew` so they never bleed into ProofLab's Swiss-editorial chrome.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/specimens/SpecimenStage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Browser preview & Commit**

Verify specimen isolation in Vite dev build (when wired in Task 5/6) or check CSS scoping cleanly, then commit:
```bash
git add src/specimens/ src/styles/specimens.css tests/specimens/SpecimenStage.test.tsx
git commit -m "feat: implement SpecimenStage and Variant A (Aura Brew) vs Variant B (Vespera Index) examples"
```

---

### Task 5: Experiment Runner State Machine & Accessible HUD

**Files:**
- Create: `src/runner/experimentMachine.ts`
- Create: `src/components/LabHeader.tsx`
- Create: `src/components/OverviewScreen.tsx`
- Create: `src/components/BriefingScreen.tsx`
- Create: `src/components/RunnerHud.tsx`
- Create: `src/components/AbandonDialog.tsx`
- Create: `src/components/IntermissionScreen.tsx`
- Test: `tests/runner/experimentMachine.test.ts`
- Test: `tests/components/RunnerFlow.test.tsx`

**Interfaces:**
- Consumes: `VESPERA_STUDY`, `assignPresentationOrder`, `getVariantForStage`, `createVariantRunResult` (`src/domain/*`), `SpecimenStage` (`src/specimens/SpecimenStage.tsx`)
- Produces:
  - `ExperimentPhase`, `ExperimentState`, `ExperimentAction`, `createInitialExperimentState()` and `experimentReducer(state: ExperimentState, action: ExperimentAction): ExperimentState` in `src/runner/experimentMachine.ts`
  - Pure transition actions (`START_STUDY`, `ACCEPT_BRIEFING`, `BEGIN_STAGE`, `RECORD_INCORRECT_CLICK`, `COMPLETE_STAGE`, `OPEN_ABANDON_DIALOG`, `CANCEL_ABANDON_DIALOG`, `CONFIRM_ABANDON`, `PROCEED_TO_STAGE_2`, `VIEW_RESULTS`, `RETURN_OVERVIEW`)
  - Blinded HUD showing strictly `"Interface 01"` / `"Interface 02"` and verbatim task prompt across all stages.

- [ ] **Step 1: Write failing state machine and HUD tests (`tests/runner/experimentMachine.test.ts`, `tests/components/RunnerFlow.test.tsx`)**

Verify:
- Double-clicking/firing two `COMPLETE_STAGE` actions on `stage_1_running` within `40 ms` ignores the second action and records one `VariantRunResult` (Review Focus #1).
- `Intermission` pause (`45000 ms` between Stage 1 end and Stage 2 `BEGIN_STAGE`) does not inflate Stage 1 or Stage 2 `elapsedMs`.
- `OPEN_ABANDON_DIALOG` snapshots active elapsed time, `CANCEL_ABANDON_DIALOG` restores focus to `"Abandon Task"` via Escape or `"Resume Task"`, and `CONFIRM_ABANDON` preserves recorded `incorrectClicks` with `status: 'abandoned'`, `succeeded: false`.
- During active stages, HUD contains `"Interface 01"` / `"Interface 02"` and never contains `"Aura Brew"` or `"Vespera Index"`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/runner/experimentMachine.test.ts tests/components/RunnerFlow.test.tsx`
Expected: FAIL (`Cannot find module`).

- [ ] **Step 3: Implement `experimentMachine.ts` and runner HUD components**

Implement pure reducer with injected `nowMs` + `nowIso` timestamps (zero direct `Date.now()` coupling inside reducer), accessible `AbandonDialog` (`role="dialog"`, `aria-modal="true"`, Escape close, Tab trapping between dialog buttons, focus restoration via `useRef`), and quiet `RunnerHud` (no ticking millisecond distraction during active tasks).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/runner/experimentMachine.test.ts tests/components/RunnerFlow.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/runner/ src/components/LabHeader.tsx src/components/OverviewScreen.tsx src/components/BriefingScreen.tsx src/components/RunnerHud.tsx src/components/AbandonDialog.tsx src/components/IntermissionScreen.tsx tests/runner/ tests/components/RunnerFlow.test.tsx
git commit -m "feat: add blinded counterbalanced experiment runner machine and accessible HUD"
```

---

### Task 6: Results Dashboard, Honest States, Diagnostic Attribution & Root App Wiring

**Files:**
- Create: `src/components/ResultsDashboard.tsx`
- Create: `src/components/StorageBanner.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles/global.css`
- Test: `tests/components/ResultsDashboard.test.tsx`

**Interfaces:**
- Consumes: `computeComparisonReport`, `computeCohortSummary` (`src/domain/experimentEngine.ts`), `SessionStore` (`src/storage/sessionStore.ts`), `ExperimentState` (`src/runner/experimentMachine.ts`)
- Produces:
  - `ResultsDashboard(props: { sessions: readonly ExperimentSession[]; activeSessionId: string | null; onStartNewExperiment: () => void; onExportJson: () => void; onClearAll: () => void }): JSX.Element`
  - `StorageBanner(props: { status: StorageHealthStatus; onResetStorage: () => void; onDismiss: () => void }): JSX.Element | null`
  - Fully wired `src/App.tsx` reading `?order=AB|BA` safely and persisting sessions via `createBrowserSessionStore`.

- [ ] **Step 1: Write failing component tests (`tests/components/ResultsDashboard.test.tsx`)**

Verify `features/results_and_honest_states.feature` and `features/privacy_and_storage_resilience.feature`:
- `sessions=[]` renders `"No experiment results recorded yet"`, `0` completed sessions, zero synthetic stats/charts, and working `"Start New Experiment"` button.
- Complete session (`A: 12400ms / 3 clicks`, `B: 3150ms / 0 clicks`) renders unblinded names (`"Aura Brew"`, `"Vespera Index"`), `"9.25s faster"`, `"3 fewer incorrect clicks"`, presentation order disclosure, and diagnostic bullets naming `"Initiate Ritual"`, `"Subscribe & Save"`, and `"Roast Level 02"`.
- Partial abandonment renders `"Incomplete (Abandoned)"` on Variant A and `"N/A (Version A incomplete — speed cannot be compared)"`.
- Clicking `"Clear All Results"` -> confirming deletion triggers `onClearAll`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/ResultsDashboard.test.tsx`
Expected: FAIL (`Cannot find module`).

- [ ] **Step 3: Implement `ResultsDashboard.tsx`, `StorageBanner.tsx`, and wire `App.tsx` + `global.css`**

Build the Swiss-editorial comparative table (`12-col` desktop grid, clean stacked cards at `<= 760px`), proportional CSS `transform: scaleX()` delta bars (`320ms` entry transition, `0ms` under `prefers-reduced-motion: reduce`), honest privacy/storage banners, and explicit JSON export + two-step clear confirmation.

- [ ] **Step 4: Run all Vitest suites, typecheck, and production build**

Run: `npx vitest run && npm run typecheck && npm run build`
Expected: PASS across all unit and component tests, zero TypeScript errors, clean build.

- [ ] **Step 5: Commit**

```bash
git add src/components/ResultsDashboard.tsx src/components/StorageBanner.tsx src/App.tsx src/styles/global.css tests/components/ResultsDashboard.test.tsx
git commit -m "feat: add ResultsDashboard with honest empty/incomplete states and diagnostic attribution"
```

---

### Task 7: End-to-End Playwright BDD Verification, WCAG 2.2 AA Audit & Mobile QA

**Files:**
- Create: `tests/e2e/bdd-journeys.spec.ts`

**Interfaces:**
- Consumes: Running Vite application via Playwright `webServer`, all 5 `.feature` files in `features/`, `@axe-core/playwright`.
- Produces: Executable browser acceptance tests covering desktop (`1280x800`), mobile (`375x812`), keyboard-only navigation, reduced motion, storage resilience, and zero outbound analytics requests.

- [ ] **Step 1: Write failing Playwright E2E BDD tests (`tests/e2e/bdd-journeys.spec.ts`)**

Encode concrete browser tests mapped 1-to-1 to the 5 `.feature` files:
1. Full counterbalanced A/B journey (`?order=AB` then session 2 automatically assigns `BA`), recording decoy + dead-surface clicks on A and clean completion on B, asserting unblinded Results deltas and zero outbound non-localhost requests.
2. Honest empty state on `/results` with `0` sessions and clearing all data via UI confirmation.
3. Task abandonment flow (`Abandon Task` -> `Escape` cancels and restores focus -> `Abandon Task` -> `Confirm Abandonment` -> incomplete comparison state).
4. Keyboard-only full completion (`Tab` + `Enter`) across Briefing, Stage 1, Intermission, Stage 2, and Results.
5. Corrupted `localStorage` recovery banner + `QuotaExceededError` memory fallback banner.
6. Mobile `375x812` journey verifying `document.documentElement.scrollWidth <= window.innerWidth + 1` on every screen and minimum `44x44` hit targets on primary controls.
7. `AxeBuilder` WCAG 2.2 AA scans on Overview, Stage 1 (Variant A & B), Abandon Dialog, and Results (`expect(scan.violations).toEqual([])`), plus `emulateMedia({ reducedMotion: 'reduce' })` check.

- [ ] **Step 2: Run Playwright suite to verify current baseline / catch any real DOM or a11y gaps**

Run: `npx playwright test tests/e2e/bdd-journeys.spec.ts`
Expected: Runs against live Vite preview/dev server; fix any detected layout, contrast, focus, or overflow defects in the app before proceeding.

- [ ] **Step 3: Inspect captured desktop (`1280x800`) and mobile (`375x812`) screenshots visually**

Capture and inspect screenshots of Overview, Stage 1 (Variant A), Stage 2 (Variant B), and Results to verify Swiss-editorial typography, grid alignment, touch targets, and contrast.

- [ ] **Step 4: Run full verification gate**

Run: `npx vitest run && npm run typecheck && npm run build && npx playwright test`
Expected: 100% PASS across unit, component, build, E2E BDD scenarios, and zero axe-core violations.

- [ ] **Step 5: Final Commit & Update `PROJECT_MEMORY.md`**

```bash
git add tests/e2e/bdd-journeys.spec.ts PROJECT_MEMORY.md
git commit -m "test: verify ProofLab MVP end-to-end BDD scenarios, mobile layout, and WCAG 2.2 AA compliance"
```
