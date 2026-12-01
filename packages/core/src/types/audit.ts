import { z } from 'zod';

export const PROOFLAB_V2_SCHEMA_VERSION = '2.0' as const;

export const FrameworkKindSchema = z.enum([
  'react',
  'nextjs',
  'vue',
  'svelte',
  'astro',
  'angular',
  'static-html',
  'unknown',
]);
export type FrameworkKind = z.infer<typeof FrameworkKindSchema>;

export const SeveritySchema = z.enum([
  'critical',
  'serious',
  'moderate',
  'minor',
  'info',
]);
export type Severity = z.infer<typeof SeveritySchema>;

export const EvidenceBucketSchema = z.enum([
  'automated_task_checks',
  'accessibility_rule_violations',
  'performance_measurements',
  'heuristic_ux_observations',
  'human_usability_evidence',
]);
export type EvidenceBucket = z.infer<typeof EvidenceBucketSchema>;

export const ViewportPresetSchema = z.object({
  name: z.string().min(1),
  width: z.number().int().min(240).max(3840),
  height: z.number().int().min(320).max(2160),
  isMobile: z.boolean().optional().default(false),
});
export type ViewportPreset = z.infer<typeof ViewportPresetSchema>;

export const DEFAULT_VIEWPORTS: ViewportPreset[] = [
  { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
  { name: 'tablet-768', width: 768, height: 1024, isMobile: false },
  { name: 'mobile-375', width: 375, height: 812, isMobile: true },
  { name: 'mobile-320', width: 320, height: 568, isMobile: true },
];

export const ScenarioStepSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('goto'),
    url: z.string().min(1),
    description: z.string().optional(),
  }),
  z.object({
    action: z.literal('click'),
    selector: z.string().min(1),
    description: z.string().optional(),
    mutating: z.boolean().optional(),
    inputMethod: z.enum(['pointer', 'keyboard']).optional(),
  }),
  z.object({
    action: z.literal('fill'),
    selector: z.string().min(1),
    value: z.string(),
    description: z.string().optional(),
    mutating: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('select'),
    selector: z.string().min(1),
    value: z.string(),
    description: z.string().optional(),
    mutating: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('press'),
    key: z.string().min(1),
    selector: z.string().optional(),
    description: z.string().optional(),
    mutating: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('expectVisible'),
    selector: z.string().min(1),
    timeoutMs: z.number().int().min(100).max(15_000).optional(),
    description: z.string().optional(),
  }),
  z.object({
    action: z.literal('expectText'),
    selector: z.string().min(1),
    contains: z.string().min(1),
    timeoutMs: z.number().int().min(100).max(15_000).optional(),
    description: z.string().optional(),
  }),
  z.object({
    action: z.literal('expectUrl'),
    contains: z.string().min(1),
    timeoutMs: z.number().int().min(100).max(15_000).optional(),
    description: z.string().optional(),
  }),
]);
export type ScenarioStep = z.infer<typeof ScenarioStepSchema>;

export const TaskScenarioSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  userGoal: z.string().min(1),
  given: z.string().min(1),
  when: z.string().min(1),
  then: z.string().min(1),
  route: z.string().min(1).default('/'),
  viewport: z.string().optional(),
  steps: z.array(ScenarioStepSchema).min(1).max(25),
});
export type TaskScenario = z.infer<typeof TaskScenarioSchema>;

export const BoundingBoxPctSchema = z.object({
  xPct: z.number().min(0).max(100),
  yPct: z.number().min(0).max(100),
  wPct: z.number().min(0).max(100),
  hPct: z.number().min(0).max(100),
});
export type BoundingBoxPct = z.infer<typeof BoundingBoxPctSchema>;

export const SourceLocationSchema = z.object({
  filePath: z.string().min(1),
  line: z.number().int().positive(),
  matchReason: z.string().min(1),
});
export type SourceLocation = z.infer<typeof SourceLocationSchema>;

export const WcagCriterionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  level: z.enum(['A', 'AA', 'AAA', 'Best Practice']),
  url: z.string().min(1),
});
export type WcagCriterion = z.infer<typeof WcagCriterionSchema>;

export const A11yTreeNodeSchema = z.object({
  role: z.string().min(1),
  name: z.string(),
  disabled: z.boolean().optional(),
  expanded: z.boolean().optional(),
  missingName: z.boolean().optional(),
  level: z.number().int().min(1).max(6).optional(),
  selector: z.string().optional(),
});
export type A11yTreeNode = z.infer<typeof A11yTreeNodeSchema>;

export const A11yTreeSnapshotSchema = z.object({
  route: z.string().min(1),
  viewport: z.string().min(1),
  totalNodes: z.number().int().nonnegative(),
  unlabeledCount: z.number().int().nonnegative(),
  nodes: z.array(A11yTreeNodeSchema),
});
export type A11yTreeSnapshot = z.infer<typeof A11yTreeSnapshotSchema>;

export const A11yTreeDiffItemSchema = z.object({
  role: z.string().min(1),
  name: z.string(),
  route: z.string().min(1),
  viewport: z.string().min(1),
  selector: z.string().optional(),
});
export type A11yTreeDiffItem = z.infer<typeof A11yTreeDiffItemSchema>;

export const A11yTreeDiffSchema = z.object({
  added: z.array(A11yTreeDiffItemSchema),
  removed: z.array(A11yTreeDiffItemSchema),
  newlyUnlabeled: z.array(A11yTreeDiffItemSchema),
  fixedLabels: z.array(A11yTreeDiffItemSchema),
  summary: z.string().min(1),
});
export type A11yTreeDiff = z.infer<typeof A11yTreeDiffSchema>;

export const FlowStepSchema = z.object({
  action: z.enum(['click', 'fill', 'press', 'openModal', 'expectVisible']),
  selector: z.string().min(1).optional(),
  value: z.string().optional(),
  key: z.string().min(1).optional(),
  description: z.string().optional(),
  mutating: z.boolean().optional(),
});
export type FlowStep = z.infer<typeof FlowStepSchema>;

export const AuditChecksConfigSchema = z.object({
  accessibility: z.boolean().default(true),
  responsive: z.boolean().default(true),
  keyboard: z.boolean().default(true),
  reducedMotion: z.boolean().default(true),
  behavioralTraps: z.boolean().default(true),
  a11yTree: z.boolean().default(true),
  performance: z.boolean().default(true),
  includeLighthouse: z.boolean().default(false),
  screenshots: z.boolean().default(true),
});
export type AuditChecksConfig = z.infer<typeof AuditChecksConfigSchema>;

export const AuditSpecSchema = z.object({
  schemaVersion: z.literal(PROOFLAB_V2_SCHEMA_VERSION),
  specId: z.string().min(1),
  title: z.string().min(1),
  createdAtIso: z.string().min(1),
  projectRoot: z.string().min(1),
  targetUrl: z.string().optional(),
  staticDir: z.string().optional(),
  userGoals: z.array(z.string().min(1)).min(1),
  routes: z.array(z.string().min(1)).min(1).max(12),
  viewports: z.array(ViewportPresetSchema).min(1).max(8),
  scenarios: z.array(TaskScenarioSchema).max(10),
  checks: AuditChecksConfigSchema,
});
export type AuditSpec = z.infer<typeof AuditSpecSchema>;

export const ProjectInspectionSchema = z.object({
  projectRoot: z.string().min(1),
  projectName: z.string().min(1),
  framework: FrameworkKindSchema,
  packageManager: z.enum(['npm', 'pnpm', 'yarn', 'bun', 'none']),
  devCommands: z.array(z.string()),
  existingTestTools: z.array(z.string()),
  discoveredRoutes: z.array(z.string()),
  staticEntryFound: z.boolean(),
  serverStatus: z.enum([
    'reachable',
    'unreachable',
    'static_dir_ready',
    'not_checked',
  ]),
  checkedUrl: z.string().optional(),
  suggestedUserGoals: z.array(z.string()),
  redactionNotice: z.string(),
});
export type ProjectInspection = z.infer<typeof ProjectInspectionSchema>;

export const EpistemicDisclosureSchema = z.object({
  isHumanUsabilityEvidence: z.literal(false),
  actor: z.literal('automated_browser_agent'),
  limitations: z.array(z.string().min(1)).min(1),
});
export type EpistemicDisclosure = z.infer<typeof EpistemicDisclosureSchema>;

export const DEFAULT_EPISTEMIC_LIMITATIONS: string[] = [
  'Automated browser execution does not count as human usability participant evidence.',
  'Automated accessibility rules (axe-core) detect structural WCAG issues only and do not guarantee full WCAG 2.2 AA compliance without manual screen-reader and keyboard evaluation.',
  'Lab performance metrics reflect local test conditions, not real-user field p75 Core Web Vitals.',
  'ProofLab never invents composite UX quality scores; each evidence category is reported separately.',
];

export function createDefaultEpistemicDisclosure(): EpistemicDisclosure {
  return {
    isHumanUsabilityEvidence: false,
    actor: 'automated_browser_agent',
    limitations: [...DEFAULT_EPISTEMIC_LIMITATIONS],
  };
}

export const TaskScenarioResultSchema = z.object({
  scenarioId: z.string().min(1),
  name: z.string().min(1),
  userGoal: z.string().min(1),
  route: z.string().min(1),
  viewport: z.string().min(1),
  status: z.enum(['passed', 'failed', 'blocked']),
  durationMs: z.number().nonnegative(),
  stepsCompleted: z.number().int().nonnegative(),
  totalSteps: z.number().int().positive(),
  failedStepIndex: z.number().int().nonnegative().optional(),
  failedStepDescription: z.string().optional(),
  failureReason: z.string().optional(),
  consoleErrors: z.array(z.string()),
  networkErrors: z.array(z.string()),
  screenshotPath: z.string().optional(),
});
export type TaskScenarioResult = z.infer<typeof TaskScenarioResultSchema>;

export const AccessibilityFindingSchema = z.object({
  id: z.string().min(1),
  ruleId: z.string().min(1),
  impact: SeveritySchema,
  wcagTags: z.array(z.string()),
  description: z.string().min(1),
  help: z.string().min(1),
  helpUrl: z.string().optional(),
  route: z.string().min(1),
  viewport: z.string().min(1),
  selectors: z.array(z.string()),
  htmlSnippets: z.array(z.string()),
  screenshotPath: z.string().optional(),
  boundingBox: BoundingBoxPctSchema.optional(),
  sourceLocation: SourceLocationSchema.optional(),
  wcagCriterion: WcagCriterionSchema.optional(),
  codeFix: z.string().optional(),
});
export type AccessibilityFinding = z.infer<typeof AccessibilityFindingSchema>;

export const LighthouseSummarySchema = z.object({
  accessibility: z.number().min(0).max(100).nullable(),
  bestPractices: z.number().min(0).max(100).nullable(),
  seo: z.number().min(0).max(100).nullable(),
  performance: z.number().min(0).max(100).nullable(),
  note: z.string(),
});
export type LighthouseSummary = z.infer<typeof LighthouseSummarySchema>;

export const ViewportPerformanceSampleSchema = z.object({
  route: z.string().min(1),
  viewport: z.string().min(1),
  kind: z.literal('lab'),
  environment: z.string().min(1),
  lcpMs: z.number().nonnegative().nullable(),
  cls: z.number().nonnegative().nullable(),
  inpMs: z.number().nonnegative().nullable(),
  domContentLoadedMs: z.number().nonnegative().nullable(),
  transferBytes: z.number().nonnegative().nullable(),
  externalRequestCount: z.number().int().nonnegative(),
  lighthouse: LighthouseSummarySchema.optional(),
});
export type ViewportPerformanceSample = z.infer<
  typeof ViewportPerformanceSampleSchema
>;

export const HeuristicFindingSchema = z.object({
  id: z.string().min(1),
  ruleId: z.string().min(1),
  severity: SeveritySchema,
  title: z.string().min(1),
  route: z.string().min(1),
  viewport: z.string().min(1),
  selector: z.string().optional(),
  measuredValue: z.string().optional(),
  description: z.string().min(1),
  userImpact: z.string().min(1),
  suggestedFix: z.string().min(1),
  screenshotPath: z.string().optional(),
  boundingBox: BoundingBoxPctSchema.optional(),
  sourceLocation: SourceLocationSchema.optional(),
  wcagCriterion: WcagCriterionSchema.optional(),
  codeFix: z.string().optional(),
  caughtBeyondStaticScanners: z.boolean().optional(),
});
export type HeuristicFinding = z.infer<typeof HeuristicFindingSchema>;

export const EvidenceArtifactRefSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['screenshot', 'trace', 'log', 'report']),
  label: z.string().min(1),
  route: z.string(),
  viewport: z.string(),
  path: z.string().min(1),
  createdAtIso: z.string().min(1),
});
export type EvidenceArtifactRef = z.infer<typeof EvidenceArtifactRefSchema>;

export const RedactionSummarySchema = z.object({
  redactedCount: z.number().int().nonnegative(),
  categories: z.array(z.string()),
  maskedDomInputsCount: z.number().int().nonnegative().default(0),
});
export type RedactionSummary = z.infer<typeof RedactionSummarySchema>;

export const HumanUsabilityEvidenceSchema = z.object({
  status: z.enum(['none_recorded', 'linked_external_sessions']),
  sessionCount: z.number().int().nonnegative(),
  linkedSessionIds: z.array(z.string()),
  note: z.string().min(1),
});
export type HumanUsabilityEvidence = z.infer<
  typeof HumanUsabilityEvidenceSchema
>;

export const AuditRunResultSchema = z.object({
  schemaVersion: z.literal(PROOFLAB_V2_SCHEMA_VERSION),
  runId: z.string().min(1),
  specId: z.string().min(1),
  specTitle: z.string().min(1),
  createdAtIso: z.string().min(1),
  durationMs: z.number().nonnegative(),
  platform: z.string().min(1),
  adapterId: z.string().min(1),
  target: z.object({
    projectName: z.string().min(1),
    projectRoot: z.string().min(1),
    origin: z.string().min(1),
    frameworkDetected: FrameworkKindSchema,
    routesAudited: z.array(z.string()),
    viewports: z.array(ViewportPresetSchema),
  }),
  epistemic: EpistemicDisclosureSchema,
  automatedTaskChecks: z.array(TaskScenarioResultSchema),
  accessibilityViolations: z.array(AccessibilityFindingSchema),
  performanceMeasurements: z.array(ViewportPerformanceSampleSchema),
  heuristicObservations: z.array(HeuristicFindingSchema),
  a11yTreeSnapshots: z.array(A11yTreeSnapshotSchema).optional(),
  humanUsabilityEvidence: HumanUsabilityEvidenceSchema,
  artifacts: z.array(EvidenceArtifactRefSchema),
  redactionSummary: RedactionSummarySchema,
  environment: z.object({
    nodeVersion: z.string(),
    os: z.string(),
    browserName: z.string(),
    browserVersion: z.string().optional(),
  }),
});
export type AuditRunResult = z.infer<typeof AuditRunResultSchema>;

export const UnifiedFindingSchema = z.object({
  id: z.string().min(1),
  fingerprint: z.string().min(1),
  bucket: EvidenceBucketSchema,
  ruleId: z.string().min(1),
  severity: SeveritySchema,
  title: z.string().min(1),
  plainLanguageSummary: z.string().min(1),
  userImpact: z.string().min(1),
  suggestedFix: z.string().min(1),
  caughtBeyondStaticScanners: z.boolean().optional(),
  wcagCriterion: WcagCriterionSchema.optional(),
  sourceLocation: SourceLocationSchema.optional(),
  codeFix: z.string().optional(),
  evidence: z.object({
    route: z.string(),
    viewport: z.string(),
    selector: z.string().optional(),
    measuredValue: z.string().optional(),
    screenshotPath: z.string().optional(),
    helpUrl: z.string().optional(),
    boundingBox: BoundingBoxPctSchema.optional(),
  }),
});
export type UnifiedFinding = z.infer<typeof UnifiedFindingSchema>;

export const PerformanceDeltaSchema = z.object({
  route: z.string(),
  viewport: z.string(),
  metric: z.enum(['lcpMs', 'cls', 'inpMs']),
  baseline: z.number().nullable(),
  candidate: z.number().nullable(),
  delta: z.number().nullable(),
  classification: z.enum([
    'improved',
    'regressed',
    'within_noise_floor',
    'unavailable',
  ]),
});
export type PerformanceDelta = z.infer<typeof PerformanceDeltaSchema>;

export const ScreenshotPairSchema = z.object({
  route: z.string(),
  viewport: z.string(),
  label: z.string(),
  baselinePath: z.string().optional(),
  candidatePath: z.string().optional(),
});
export type ScreenshotPair = z.infer<typeof ScreenshotPairSchema>;

export const TaskDeltaSchema = z.object({
  scenarioId: z.string(),
  name: z.string(),
  baselineStatus: z.enum(['passed', 'failed', 'blocked', 'missing']),
  candidateStatus: z.enum(['passed', 'failed', 'blocked', 'missing']),
  change: z.enum(['fixed', 'regressed', 'unchanged']),
});
export type TaskDelta = z.infer<typeof TaskDeltaSchema>;

export const RunComparisonSchema = z.object({
  schemaVersion: z.literal(PROOFLAB_V2_SCHEMA_VERSION),
  baselineRunId: z.string().min(1),
  candidateRunId: z.string().min(1),
  comparedAtIso: z.string().min(1),
  specMatch: z.boolean(),
  verdict: z.enum([
    'IMPROVED',
    'REGRESSED',
    'MIXED',
    'UNCHANGED',
    'INCOMPARABLE',
  ]),
  timingNoiseFloorMs: z.number().nonnegative(),
  resolvedFindings: z.array(UnifiedFindingSchema),
  newFindings: z.array(UnifiedFindingSchema),
  persistingFindings: z.array(UnifiedFindingSchema),
  taskDeltas: z.array(TaskDeltaSchema),
  performanceDeltas: z.array(PerformanceDeltaSchema),
  screenshotPairs: z.array(ScreenshotPairSchema),
  a11yTreeDiff: A11yTreeDiffSchema.optional(),
  summary: z.string().min(1),
  epistemicNote: z.string().min(1),
});
export type RunComparison = z.infer<typeof RunComparisonSchema>;

export const ProofLabErrorCodeSchema = z.enum([
  'TARGET_UNREACHABLE',
  'TARGET_BLOCKED_BY_POLICY',
  'MUTATION_BLOCKED_BY_POLICY',
  'SPEC_INVALID',
  'RUN_NOT_FOUND',
  'SPEC_NOT_FOUND',
  'EXECUTION_TIMEOUT',
  'UNSUPPORTED_PLATFORM',
  'PATH_OUTSIDE_WORKSPACE',
  'INVALID_INPUT',
  'ADAPTER_ERROR',
]);
export type ProofLabErrorCode = z.infer<typeof ProofLabErrorCodeSchema>;

export const StructuredErrorSchema = z.object({
  code: ProofLabErrorCodeSchema,
  message: z.string().min(1),
  hint: z.string().optional(),
  details: z.record(z.unknown()).optional(),
});
export type StructuredError = z.infer<typeof StructuredErrorSchema>;

export class ProofLabError extends Error {
  readonly code: ProofLabErrorCode;
  readonly hint?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ProofLabErrorCode,
    message: string,
    options?: { hint?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = 'ProofLabError';
    this.code = code;
    this.hint = options?.hint;
    this.details = options?.details;
  }

  toStructured(): StructuredError {
    return {
      code: this.code,
      message: this.message,
      ...(this.hint ? { hint: this.hint } : {}),
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export const ExportedAuditReportSchema = z.object({
  schemaVersion: z.literal(PROOFLAB_V2_SCHEMA_VERSION),
  exportedAtIso: z.string().min(1),
  run: AuditRunResultSchema,
  findings: z.array(UnifiedFindingSchema),
  comparison: RunComparisonSchema.optional(),
});
export type ExportedAuditReport = z.infer<typeof ExportedAuditReportSchema>;
