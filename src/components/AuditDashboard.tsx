import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import '../styles/results.css';
import '../styles/audits.css';
import { AbUrlAuditPanel } from './AbUrlAuditPanel';
import { SinglePageAuditPanel } from './SinglePageAuditPanel';
import { AuditMcpSetup } from './AuditMcpSetup';
import { HumanClickTestPanel } from './HumanClickTestPanel';
import {
  PinnedScreenshot,
  type ScreenshotBoundingBoxPct,
} from './PinnedScreenshot';
import { PrecisionMetricValue } from './PrecisionMetricValue';
import {
  SlidingSegmentedControl,
  type SegmentedOption,
} from './SlidingSegmentedControl';
import {
  buildMarkdownPrSummary,
  downloadProofCardPng,
} from '../utils/proofCardExport';

export type FrameworkKind =
  | 'react'
  | 'nextjs'
  | 'vue'
  | 'svelte'
  | 'astro'
  | 'angular'
  | 'static-html'
  | 'unknown';

export type Severity = 'critical' | 'serious' | 'moderate' | 'minor' | 'info';

export type EvidenceBucket =
  | 'automated_task_checks'
  | 'accessibility_rule_violations'
  | 'performance_measurements'
  | 'heuristic_ux_observations'
  | 'human_usability_evidence';

export interface ViewportPreset {
  name: string;
  width: number;
  height: number;
  isMobile?: boolean;
}

export interface EpistemicDisclosure {
  isHumanUsabilityEvidence: false;
  actor: 'automated_browser_agent';
  limitations: string[];
}

export interface TaskScenarioResult {
  scenarioId: string;
  name: string;
  userGoal: string;
  route: string;
  viewport: string;
  status: 'passed' | 'failed' | 'blocked';
  durationMs: number;
  stepsCompleted: number;
  totalSteps: number;
  failedStepIndex?: number;
  failedStepDescription?: string;
  failureReason?: string;
  consoleErrors: string[];
  networkErrors: string[];
  screenshotPath?: string;
}

export interface AccessibilityFinding {
  id: string;
  ruleId: string;
  impact: Severity;
  wcagTags: string[];
  description: string;
  help: string;
  helpUrl?: string;
  route: string;
  viewport: string;
  selectors: string[];
  htmlSnippets: string[];
  screenshotPath?: string;
}

export interface LighthouseSummary {
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  performance: number | null;
  note: string;
}

export interface ViewportPerformanceSample {
  route: string;
  viewport: string;
  kind: 'lab';
  environment: string;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  domContentLoadedMs: number | null;
  transferBytes: number | null;
  externalRequestCount: number;
  lighthouse?: LighthouseSummary;
}

export interface HeuristicFinding {
  id: string;
  ruleId: string;
  severity: Severity;
  title: string;
  route: string;
  viewport: string;
  selector?: string;
  measuredValue?: string;
  description: string;
  userImpact: string;
  suggestedFix: string;
  screenshotPath?: string;
}

export interface EvidenceArtifactRef {
  id: string;
  kind: 'screenshot' | 'trace' | 'log' | 'report';
  label: string;
  route: string;
  viewport: string;
  path: string;
  createdAtIso: string;
}

export interface RedactionSummary {
  redactedCount: number;
  categories: string[];
  maskedDomInputsCount?: number;
}

export interface HumanUsabilityEvidence {
  status: 'none_recorded' | 'linked_external_sessions';
  sessionCount: number;
  linkedSessionIds: string[];
  note: string;
}

export interface AuditRunResult {
  schemaVersion: '2.0';
  runId: string;
  specId: string;
  specTitle: string;
  createdAtIso: string;
  durationMs: number;
  platform: string;
  adapterId: string;
  target: {
    projectName: string;
    projectRoot: string;
    origin: string;
    frameworkDetected: FrameworkKind;
    routesAudited: string[];
    viewports: ViewportPreset[];
  };
  epistemic: EpistemicDisclosure;
  automatedTaskChecks: TaskScenarioResult[];
  accessibilityViolations: AccessibilityFinding[];
  performanceMeasurements: ViewportPerformanceSample[];
  heuristicObservations: HeuristicFinding[];
  humanUsabilityEvidence: HumanUsabilityEvidence;
  artifacts: EvidenceArtifactRef[];
  redactionSummary: RedactionSummary;
  environment: {
    nodeVersion: string;
    os: string;
    browserName: string;
    browserVersion?: string;
  };
}

export interface UnifiedFinding {
  id: string;
  fingerprint: string;
  bucket: EvidenceBucket;
  ruleId: string;
  severity: Severity;
  title: string;
  plainLanguageSummary: string;
  userImpact: string;
  suggestedFix: string;
  caughtBeyondStaticScanners?: boolean;
  wcagCriterion?: {
    id: string;
    title: string;
    level: 'A' | 'AA' | 'AAA' | 'Best Practice';
    url: string;
  };
  sourceLocation?: {
    filePath: string;
    line: number;
    matchReason: string;
  };
  codeFix?: string;
  evidence: {
    route: string;
    viewport: string;
    selector?: string;
    measuredValue?: string;
    screenshotPath?: string;
    helpUrl?: string;
    boundingBox?: ScreenshotBoundingBoxPct;
  };
}

export interface PerformanceDelta {
  route: string;
  viewport: string;
  metric: 'lcpMs' | 'cls' | 'inpMs';
  baseline: number | null;
  candidate: number | null;
  delta: number | null;
  classification:
    | 'improved'
    | 'regressed'
    | 'within_noise_floor'
    | 'unavailable';
}

export interface ScreenshotPair {
  route: string;
  viewport: string;
  label: string;
  baselinePath?: string;
  candidatePath?: string;
}

export interface TaskDelta {
  scenarioId: string;
  name: string;
  baselineStatus: 'passed' | 'failed' | 'blocked' | 'missing';
  candidateStatus: 'passed' | 'failed' | 'blocked' | 'missing';
  change: 'fixed' | 'regressed' | 'unchanged';
}

export type ComparisonVerdict =
  | 'IMPROVED'
  | 'REGRESSED'
  | 'MIXED'
  | 'UNCHANGED'
  | 'INCOMPARABLE';

export interface RunComparison {
  schemaVersion: '2.0';
  baselineRunId: string;
  candidateRunId: string;
  comparedAtIso: string;
  specMatch: boolean;
  verdict: ComparisonVerdict;
  timingNoiseFloorMs: number;
  resolvedFindings: UnifiedFinding[];
  newFindings: UnifiedFinding[];
  persistingFindings: UnifiedFinding[];
  taskDeltas: TaskDelta[];
  performanceDeltas: PerformanceDelta[];
  screenshotPairs: ScreenshotPair[];
  a11yTreeDiff?: {
    added: Array<{ role: string; name: string; viewport: string }>;
    removed: Array<{ role: string; name: string; viewport: string }>;
    newlyUnlabeled: Array<{ role: string; name: string; viewport: string }>;
    fixedLabels: Array<{ role: string; name: string; viewport: string }>;
    summary: string;
  };
  summary: string;
  epistemicNote: string;
}

export interface ExportedAuditReport {
  schemaVersion: '2.0';
  exportedAtIso: string;
  run: AuditRunResult;
  findings: UnifiedFinding[];
  comparison?: RunComparison;
}

export interface AuditDashboardProps {
  onReturnOverview?: () => void;
  onViewHumanResults?: () => void;
}

type AuditTabId = 'overview' | 'tasks' | 'accessibility' | 'performance' | 'compare';
type FindingBucketFilter = 'all' | EvidenceBucket;
type FindingSeverityFilter = 'all' | Severity;

interface LoadedReportEntry {
  report: ExportedAuditReport;
  source: 'bridge' | 'file';
  fileName?: string;
}

const VALID_FRAMEWORKS = new Set<string>([
  'react',
  'nextjs',
  'vue',
  'svelte',
  'astro',
  'angular',
  'static-html',
  'unknown',
]);

const VALID_VERDICTS = new Set<string>([
  'IMPROVED',
  'REGRESSED',
  'MIXED',
  'UNCHANGED',
  'INCOMPARABLE',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateExportedAuditReport(
  input: unknown,
): { ok: true; report: ExportedAuditReport } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return {
      ok: false,
      error: 'Audit file must contain a JSON object matching ProofLab schemaVersion: "2.0".',
    };
  }

  if (input.schemaVersion === 1 && Array.isArray(input.sessions)) {
    return {
      ok: false,
      error:
        'This file is a ProofLab v1 human A/B experiment export. Human usability sessions stay isolated in Results; Engineering Audits requires a ProofLab schemaVersion: "2.0" report.',
    };
  }

  if (input.schemaVersion !== '2.0') {
    return {
      ok: false,
      error:
        'Unsupported or missing schemaVersion. Engineering Audits only imports ProofLab schemaVersion: "2.0" audit JSON reports.',
    };
  }

  if (!isNonEmptyString(input.exportedAtIso)) {
    return {
      ok: false,
      error: 'Audit report is missing a valid exportedAtIso timestamp.',
    };
  }

  const run = input.run;
  if (!isRecord(run) || run.schemaVersion !== '2.0') {
    return {
      ok: false,
      error: 'Audit report is missing a valid schemaVersion: "2.0" run payload.',
    };
  }

  if (
    !isNonEmptyString(run.runId) ||
    !isNonEmptyString(run.specId) ||
    !isNonEmptyString(run.specTitle) ||
    !isNonEmptyString(run.createdAtIso)
  ) {
    return {
      ok: false,
      error: 'Audit run metadata (runId, specId, specTitle, createdAtIso) is incomplete.',
    };
  }

  const target = run.target;
  if (
    !isRecord(target) ||
    !isNonEmptyString(target.projectName) ||
    !isNonEmptyString(target.origin) ||
    typeof target.frameworkDetected !== 'string' ||
    !VALID_FRAMEWORKS.has(target.frameworkDetected) ||
    !Array.isArray(target.routesAudited) ||
    !Array.isArray(target.viewports)
  ) {
    return {
      ok: false,
      error: 'Audit run target metadata (projectName, origin, frameworkDetected, routesAudited, viewports) is invalid.',
    };
  }

  const epistemic = run.epistemic;
  if (!isRecord(epistemic) || epistemic.isHumanUsabilityEvidence !== false) {
    return {
      ok: false,
      error:
        'Audit report rejected: epistemic.isHumanUsabilityEvidence must explicitly be false to preserve isolation from human study data.',
    };
  }

  if (
    !Array.isArray(run.automatedTaskChecks) ||
    !Array.isArray(run.accessibilityViolations) ||
    !Array.isArray(run.performanceMeasurements) ||
    !Array.isArray(run.heuristicObservations) ||
    !Array.isArray(input.findings)
  ) {
    return {
      ok: false,
      error:
        'Audit report is missing required evidence arrays (automatedTaskChecks, accessibilityViolations, performanceMeasurements, heuristicObservations, findings).',
    };
  }

  if (input.comparison !== undefined) {
    const comp = input.comparison;
    if (
      !isRecord(comp) ||
      comp.schemaVersion !== '2.0' ||
      !isNonEmptyString(comp.baselineRunId) ||
      !isNonEmptyString(comp.candidateRunId) ||
      typeof comp.verdict !== 'string' ||
      !VALID_VERDICTS.has(comp.verdict) ||
      !Array.isArray(comp.resolvedFindings) ||
      !Array.isArray(comp.newFindings) ||
      !Array.isArray(comp.persistingFindings) ||
      !Array.isArray(comp.taskDeltas) ||
      !Array.isArray(comp.performanceDeltas) ||
      !Array.isArray(comp.screenshotPairs) ||
      !isNonEmptyString(comp.summary)
    ) {
      return {
        ok: false,
        error: 'Attached before/after comparison block does not match ProofLab 2.0 RunComparison schema.',
      };
    }
  }

  return {
    ok: true,
    report: input as unknown as ExportedAuditReport,
  };
}

function formatFrameworkLabel(kind: FrameworkKind): string {
  switch (kind) {
    case 'react':
      return 'React';
    case 'nextjs':
      return 'Next.js';
    case 'vue':
      return 'Vue';
    case 'svelte':
      return 'Svelte';
    case 'astro':
      return 'Astro';
    case 'angular':
      return 'Angular';
    case 'static-html':
      return 'Static HTML';
    default:
      return 'Unknown';
  }
}

function formatBucketLabel(bucket: EvidenceBucket): string {
  switch (bucket) {
    case 'automated_task_checks':
      return 'Task Check';
    case 'accessibility_rule_violations':
      return 'Accessibility (axe-core)';
    case 'performance_measurements':
      return 'Lab Performance';
    case 'heuristic_ux_observations':
      return 'Heuristic UX';
    case 'human_usability_evidence':
      return 'Human Usability';
  }
}

function getSeverityBadgeClass(severity: Severity): string {
  switch (severity) {
    case 'critical':
    case 'serious':
      return 'pl-badge-error';
    case 'moderate':
      return 'pl-badge-warning';
    case 'minor':
      return 'pl-badge-accent';
    default:
      return '';
  }
}

function getVerdictBadgeClass(verdict: ComparisonVerdict): string {
  switch (verdict) {
    case 'IMPROVED':
      return 'pl-badge-success';
    case 'REGRESSED':
      return 'pl-badge-error';
    case 'MIXED':
    case 'INCOMPARABLE':
      return 'pl-badge-warning';
    default:
      return '';
  }
}

function getTaskStatusBadgeClass(
  status: 'passed' | 'failed' | 'blocked' | 'missing',
): string {
  switch (status) {
    case 'passed':
      return 'pl-badge-success';
    case 'failed':
      return 'pl-badge-error';
    case 'blocked':
      return 'pl-badge-warning';
    default:
      return '';
  }
}

function getDeltaClassificationBadge(
  classification: PerformanceDelta['classification'],
): { label: string; className: string } {
  switch (classification) {
    case 'improved':
      return { label: 'Improved', className: 'pl-badge-success' };
    case 'regressed':
      return { label: 'Regressed', className: 'pl-badge-error' };
    case 'within_noise_floor':
      return { label: 'Within noise floor', className: '' };
    default:
      return { label: 'Unavailable', className: '' };
  }
}

function formatMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return `${Math.round(value)} ms`;
}

function formatCls(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(3);
}

function formatTransferBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) {
    return '—';
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function formatPerfMetricName(metric: PerformanceDelta['metric']): string {
  switch (metric) {
    case 'lcpMs':
      return 'Lab LCP';
    case 'cls':
      return 'Lab CLS';
    case 'inpMs':
      return 'Lab INP';
  }
}

function formatPerfDeltaValue(delta: PerformanceDelta): string {
  if (delta.delta === null || !Number.isFinite(delta.delta)) {
    return '—';
  }
  const sign = delta.delta > 0 ? '+' : '';
  if (delta.metric === 'cls') {
    return `${sign}${delta.delta.toFixed(3)}`;
  }
  return `${sign}${Math.round(delta.delta)} ms`;
}

function formatPerfSampleValue(
  metric: PerformanceDelta['metric'],
  value: number | null,
): string {
  if (metric === 'cls') {
    return formatCls(value);
  }
  return formatMs(value);
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function isSafeExternalUrl(url: string | undefined): url is string {
  if (!url) {
    return false;
  }
  return url.startsWith('https://') || url.startsWith('http://');
}

function isServedArtifactImageUrl(path: string | undefined): path is string {
  if (!path) {
    return false;
  }
  return path.startsWith('/api/prooflab/artifacts/') && !path.includes('..');
}

function toBridgeArtifactUrl(
  rawPath: string | undefined,
  fallbackRunId?: string,
): string | undefined {
  if (!rawPath) {
    return undefined;
  }
  if (rawPath.startsWith('/api/prooflab/artifacts/')) {
    return rawPath;
  }
  const normalized = rawPath.replace(/\\/g, '/');
  const match = normalized.match(/\/\.prooflab\/runs\/([^/]+)\/([^/]+\.png)$/i);
  if (match) {
    return `/api/prooflab/artifacts/${encodeURIComponent(match[1])}/${encodeURIComponent(match[2])}`;
  }
  if (fallbackRunId && /^[^/\\]+\.png$/i.test(normalized)) {
    return `/api/prooflab/artifacts/${encodeURIComponent(fallbackRunId)}/${encodeURIComponent(normalized)}`;
  }
  return rawPath;
}

function rewriteBridgeArtifactUrls(report: ExportedAuditReport): ExportedAuditReport {
  const runId = report.run.runId;
  return {
    ...report,
    run: {
      ...report.run,
      automatedTaskChecks: report.run.automatedTaskChecks.map((t) => ({
        ...t,
        screenshotPath: toBridgeArtifactUrl(t.screenshotPath, runId),
      })),
      accessibilityViolations: report.run.accessibilityViolations.map((v) => ({
        ...v,
        screenshotPath: toBridgeArtifactUrl(v.screenshotPath, runId),
      })),
      heuristicObservations: report.run.heuristicObservations.map((h) => ({
        ...h,
        screenshotPath: toBridgeArtifactUrl(h.screenshotPath, runId),
      })),
      artifacts: report.run.artifacts.map((a) => ({
        ...a,
        path: toBridgeArtifactUrl(a.path, runId) ?? a.path,
      })),
    },
    findings: report.findings.map((f) => ({
      ...f,
      evidence: {
        ...f.evidence,
        screenshotPath: toBridgeArtifactUrl(f.evidence.screenshotPath, runId),
      },
    })),
    ...(report.comparison
      ? {
          comparison: {
            ...report.comparison,
            screenshotPairs: report.comparison.screenshotPairs.map((pair) => ({
              ...pair,
              baselinePath: toBridgeArtifactUrl(
                pair.baselinePath,
                report.comparison?.baselineRunId,
              ),
              candidatePath: toBridgeArtifactUrl(
                pair.candidatePath,
                report.comparison?.candidateRunId,
              ),
            })),
          },
        }
      : {}),
  };
}

function extractBridgeReports(payload: unknown): ExportedAuditReport[] {
  let candidates: unknown[] = [];
  if (Array.isArray(payload)) {
    candidates = payload;
  } else if (isRecord(payload)) {
    if (Array.isArray(payload.runs)) {
      const latestComparison = isRecord(payload.latestComparison)
        ? payload.latestComparison
        : undefined;
      candidates = payload.runs
        .filter((entry) => isRecord(entry) && isRecord(entry.run))
        .map((entry) => {
          const rec = entry as Record<string, unknown>;
          const runRec = rec.run as Record<string, unknown>;
          const runId = typeof runRec.runId === 'string' ? runRec.runId : '';
          const attachComparison =
            latestComparison && latestComparison.candidateRunId === runId
              ? latestComparison
              : undefined;
          return {
            schemaVersion: '2.0',
            exportedAtIso:
              typeof runRec.createdAtIso === 'string'
                ? runRec.createdAtIso
                : new Date().toISOString(),
            run: runRec,
            findings: Array.isArray(rec.findings) ? rec.findings : [],
            ...(attachComparison ? { comparison: attachComparison } : {}),
          };
        });
    } else if (Array.isArray(payload.reports)) {
      candidates = payload.reports;
    } else if (Array.isArray(payload.audits)) {
      candidates = payload.audits;
    } else if (payload.schemaVersion === '2.0') {
      candidates = [payload];
    }
  }

  const valid: ExportedAuditReport[] = [];
  for (const item of candidates) {
    const result = validateExportedAuditReport(item);
    if (result.ok) {
      valid.push(rewriteBridgeArtifactUrls(result.report));
    }
  }
  return valid;
}

function sortEntriesNewestFirst(
  entries: readonly LoadedReportEntry[],
): LoadedReportEntry[] {
  return [...entries].sort((a, b) => {
    const timeA = Date.parse(a.report.exportedAtIso || a.report.run.createdAtIso);
    const timeB = Date.parse(b.report.exportedAtIso || b.report.run.createdAtIso);
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    return b.report.run.runId.localeCompare(a.report.run.runId);
  });
}

interface ArtifactPreviewFrameProps {
  caption: string;
  alt: string;
  artifactPath?: string;
}

function ArtifactPreviewFrame({
  caption,
  alt,
  artifactPath,
}: ArtifactPreviewFrameProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [artifactPath]);

  const canRenderImg =
    isServedArtifactImageUrl(artifactPath) && !imageFailed;

  return (
    <figure className="pl-audit-shot-figure">
      <figcaption className="pl-audit-shot-caption">
        <span>{caption}</span>
        <span>{canRenderImg ? 'Live Artifact' : 'Artifact Reference'}</span>
      </figcaption>
      {canRenderImg ? (
        <img
          src={artifactPath}
          alt={alt}
          className="pl-audit-shot-img"
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="pl-audit-shot-path-frame">
          <span className="pl-audit-shot-path-label">
            {artifactPath
              ? 'Verified local artifact path (run prooflab dashboard for inline image preview)'
              : 'No screenshot captured for this side'}
          </span>
          {artifactPath && (
            <code className="pl-audit-shot-path-code">{artifactPath}</code>
          )}
        </div>
      )}
    </figure>
  );
}

type AuditWorkbenchMode = 'page' | 'urls' | 'mcp' | 'clicktest';

/**
 * ProofLab Site Audits Dashboard (/audits).
 * Two user-friendly ways to A/B test websites without manual JSON files:
 *   1. Paste Two URLs (Version A vs. Version B) for instant side-by-side auditing.
 *   2. Connect ProofLab MCP to any AI coding assistant (9 supported agents) for
 *      automatic real-browser Chromium + WCAG 2.2 AA audits while building.
 * Epistemically isolated from Human A/B Experiments (Results / prooflab.sessions.v1).
 */
export function AuditDashboard({
  onReturnOverview,
  onViewHumanResults,
}: AuditDashboardProps) {
  const [entries, setEntries] = useState<LoadedReportEntry[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [workbenchMode, setWorkbenchMode] = useState<AuditWorkbenchMode>('page');
  const [activeTab, setActiveTab] = useState<AuditTabId>('overview');
  const [bucketFilter, setBucketFilter] = useState<FindingBucketFilter>('all');
  const [severityFilter, setSeverityFilter] =
    useState<FindingSeverityFilter>('all');
  const [activeComparePinId, setActiveComparePinId] = useState<string | null>(null);
  const [compareShareNote, setCompareShareNote] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const refreshLocalBridge = useCallback(async (signal?: AbortSignal) => {
    if (typeof fetch !== 'function') {
      return;
    }
    try {
      const response = await fetch('/api/prooflab/audits', {
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!response.ok) {
        return;
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        return;
      }
      const payload: unknown = await response.json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        (payload as Record<string, unknown>).mode === 'public-edge'
      ) {
        return;
      }
      setBridgeConnected(true);
      const bridgeReports = extractBridgeReports(payload);
      if (bridgeReports.length > 0) {
        setEntries((prev) => {
          const byId = new Map<string, LoadedReportEntry>();
          for (const item of prev) {
            byId.set(item.report.run.runId, item);
          }
          for (const report of bridgeReports) {
            byId.set(report.run.runId, { report, source: 'bridge' });
          }
          const sorted = sortEntriesNewestFirst(Array.from(byId.values()));
          setActiveRunId((currentId) =>
            currentId && byId.has(currentId)
              ? currentId
              : sorted[0]?.report.run.runId ?? null,
          );
          return sorted;
        });
      }
    } catch {
      // Public web or offline preview without local bridge: degrade silently.
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshLocalBridge(controller.signal);
    return () => {
      controller.abort();
    };
  }, [refreshLocalBridge]);

  const activeEntry = useMemo(() => {
    if (entries.length === 0) {
      return null;
    }
    return (
      entries.find((item) => item.report.run.runId === activeRunId) ??
      entries[0]
    );
  }, [entries, activeRunId]);

  const activeReport = activeEntry?.report ?? null;

  const unifiedFindings = useMemo<UnifiedFinding[]>(() => {
    if (!activeReport) {
      return [];
    }
    if (activeReport.findings.length > 0) {
      return activeReport.findings;
    }
    const fallback: UnifiedFinding[] = [];
    for (const v of activeReport.run.accessibilityViolations) {
      fallback.push({
        id: v.id,
        fingerprint: `a11y:${v.ruleId}:${v.route}:${v.viewport}`,
        bucket: 'accessibility_rule_violations',
        ruleId: v.ruleId,
        severity: v.impact,
        title: v.help,
        plainLanguageSummary: v.description,
        userImpact: `Automated axe-core rule "${v.ruleId}" failed on ${v.route} (${v.viewport}).`,
        suggestedFix: `Inspect matching selector(s) ${v.selectors.slice(0, 3).join(', ') || 'on the target route'} and resolve the WCAG violation.`,
        evidence: {
          route: v.route,
          viewport: v.viewport,
          selector: v.selectors[0],
          screenshotPath: v.screenshotPath,
          helpUrl: v.helpUrl,
        },
      });
    }
    for (const h of activeReport.run.heuristicObservations) {
      fallback.push({
        id: h.id,
        fingerprint: `heur:${h.ruleId}:${h.route}:${h.viewport}`,
        bucket: 'heuristic_ux_observations',
        ruleId: h.ruleId,
        severity: h.severity,
        title: h.title,
        plainLanguageSummary: h.description,
        userImpact: h.userImpact,
        suggestedFix: h.suggestedFix,
        evidence: {
          route: h.route,
          viewport: h.viewport,
          selector: h.selector,
          measuredValue: h.measuredValue,
          screenshotPath: h.screenshotPath,
        },
      });
    }
    return fallback;
  }, [activeReport]);

  const wcagTagsByRuleKey = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!activeReport) {
      return map;
    }
    for (const v of activeReport.run.accessibilityViolations) {
      map.set(`${v.ruleId}::${v.route}::${v.viewport}`, v.wcagTags);
    }
    return map;
  }, [activeReport]);

  const filteredFindings = useMemo(() => {
    return unifiedFindings.filter((finding) => {
      if (bucketFilter !== 'all' && finding.bucket !== bucketFilter) {
        return false;
      }
      if (severityFilter !== 'all' && finding.severity !== severityFilter) {
        return false;
      }
      return true;
    });
  }, [unifiedFindings, bucketFilter, severityFilter]);

  const taskSummary = useMemo(() => {
    const checks = activeReport?.run.automatedTaskChecks ?? [];
    let passed = 0;
    let failed = 0;
    let blocked = 0;
    for (const check of checks) {
      if (check.status === 'passed') {
        passed += 1;
      } else if (check.status === 'failed') {
        failed += 1;
      } else {
        blocked += 1;
      }
    }
    return { total: checks.length, passed, failed, blocked };
  }, [activeReport]);

  const criticalOrSeriousA11yCount = useMemo(() => {
    const violations = activeReport?.run.accessibilityViolations ?? [];
    return violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    ).length;
  }, [activeReport]);

  const lighthouseSamples = useMemo(() => {
    return (activeReport?.run.performanceMeasurements ?? []).filter(
      (sample) => sample.lighthouse !== undefined,
    );
  }, [activeReport]);

  const tabOptions = useMemo<readonly SegmentedOption<AuditTabId>[]>(() => {
    if (!activeReport) {
      return [];
    }
    return [
      {
        value: 'overview',
        label: 'Overview',
        panelId: 'pl-audit-panel-overview',
      },
      {
        value: 'tasks',
        label: 'Tasks',
        badge: activeReport.run.automatedTaskChecks.length,
        panelId: 'pl-audit-panel-tasks',
      },
      {
        value: 'accessibility',
        label: 'Accessibility',
        badge: unifiedFindings.length,
        panelId: 'pl-audit-panel-accessibility',
      },
      {
        value: 'performance',
        label: 'Performance',
        badge: activeReport.run.performanceMeasurements.length,
        panelId: 'pl-audit-panel-performance',
      },
      {
        value: 'compare',
        label: 'Compare',
        badge: activeReport.comparison?.verdict ?? '—',
        panelId: 'pl-audit-panel-compare',
      },
    ];
  }, [activeReport, unifiedFindings.length]);

  const workbenchOptions = useMemo<
    readonly SegmentedOption<AuditWorkbenchMode>[]
  >(
    () => [
      { value: 'page', label: 'Audit one page', panelId: 'pl-audit-workbench-page' },
      {
        value: 'urls',
        label: 'Paste Two URLs (A vs. B)',
        panelId: 'pl-audit-workbench-urls',
      },
      {
        value: 'mcp',
        label: 'Connect AI Assistant (MCP)',
        panelId: 'pl-audit-workbench-mcp',
      },
      {
        value: 'clicktest',
        label: 'Ask Real People (Click Test)',
        panelId: 'pl-audit-workbench-clicktest',
      },
    ],
    [],
  );

  const runTransitionKey = activeReport?.run.runId ?? 'empty';

  return (
    <section
      className="pl-audit-dashboard"
      aria-labelledby="pl-audit-heading"
    >
      <div className="pl-audit-sheet">
        {/* Hero Header + Two-Mode User-Friendly Workbench (Paste 2 URLs OR Connect MCP) */}
        <div className="pl-audit-band pl-audit-hero-band">
          <h1
            id="pl-audit-heading"
            ref={headingRef}
            tabIndex={-1}
            className="pl-audit-title"
          >
            Website audits
          </h1>
          <p className="pl-audit-lead">
            Check a single page, compare two versions, or ask real people where they would click first.
          </p>

          <div className="pl-audit-badge-row">
            <span
              className={`pl-badge ${
                bridgeConnected ? 'pl-badge-success' : 'pl-badge-accent'
              }`}
            >
              {bridgeConnected
                ? 'Connected to Local Browser Engine'
                : 'Hosted dashboard'}
            </span>
            <span className="pl-badge">Separate From Human Tests</span>
          </div>

          <div className="pl-workbench-bar">
            <SlidingSegmentedControl
              options={workbenchOptions}
              value={workbenchMode}
              onChange={setWorkbenchMode}
              ariaLabel="Choose how to audit your websites"
              mode="tabs"
              variant="pill"
              className="pl-workbench-tabs"
              idPrefix="pl-workbench"
            />
          </div>

          {workbenchMode === 'page' ? (
            <div id="pl-audit-workbench-page" role="tabpanel" aria-labelledby="pl-workbench-page" className="pl-workbench-panel">
              <SinglePageAuditPanel onSetup={() => setWorkbenchMode('mcp')} />
            </div>
          ) : workbenchMode === 'urls' ? (
            <div
              id="pl-audit-workbench-urls"
              role="tabpanel"
              aria-labelledby="pl-workbench-urls"
              className="pl-workbench-panel"
            >
              <AbUrlAuditPanel
                bridgeConnected={bridgeConnected}
                onSwitchToMcp={() => setWorkbenchMode('mcp')}
                onAuditComplete={() => {
                  if (bridgeConnected) {
                    void refreshLocalBridge();
                  }
                }}
              />
            </div>
          ) : workbenchMode === 'mcp' ? (
            <div
              id="pl-audit-workbench-mcp"
              role="tabpanel"
              aria-labelledby="pl-workbench-mcp"
              className="pl-workbench-panel"
            >
              <AuditMcpSetup />
            </div>
          ) : (
            <div
              id="pl-audit-workbench-clicktest"
              role="tabpanel"
              aria-labelledby="pl-workbench-clicktest"
              className="pl-workbench-panel"
            >
              <HumanClickTestPanel />
            </div>
          )}

          <aside
            className="pl-audit-epistemic-notice"
            aria-label="Automated checks honesty note"
          >
            <div className="pl-audit-epistemic-header">
              <span className="pl-audit-epistemic-tag">
                HONEST AUTOMATED EVIDENCE · ZERO FAKE GRADES
              </span>
            </div>
            <p className="pl-audit-epistemic-copy">
              Automated checks spot real accessibility, mobile, clarity, and
              speed issues, but they never replace real people and stay
              strictly separate from human test results in{' '}
              <strong>Results</strong>. ProofLab never makes up fake combined
              letter grades — every check is shown clearly on its own.
            </p>
          </aside>

          {entries.length > 0 && (
            <div className="pl-audit-toolbar">
              <div className="pl-audit-toolbar-group">
                <span className="pl-badge pl-badge-success">
                  {entries.length} Local MCP{' '}
                  {entries.length === 1 ? 'Run' : 'Runs'} Loaded Automatically
                </span>
                <button
                  type="button"
                  className="pl-btn pl-btn-secondary"
                  onClick={() => void refreshLocalBridge()}
                >
                  Refresh Runs
                </button>
              </div>

              <div className="pl-audit-run-selector">
                <label
                  htmlFor="pl-audit-run-select"
                  className="pl-audit-run-label"
                >
                  Active Audit Run
                </label>
                <select
                  id="pl-audit-run-select"
                  className="pl-select"
                  value={activeReport?.run.runId ?? ''}
                  onChange={(e) => {
                    setActiveRunId(e.target.value);
                    setBucketFilter('all');
                    setSeverityFilter('all');
                  }}
                >
                  {entries.map((item) => (
                    <option
                      key={item.report.run.runId}
                      value={item.report.run.runId}
                    >
                      {item.report.run.target.projectName} ·{' '}
                      {item.report.run.runId}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Loaded Audit Report View */}
        {activeReport && (
          <>
            {/* Audited Project Header + Summary Metrics Strip + Bucket Tabs */}
            <div className="pl-audit-band pl-audit-band-cloud">
              <div className="pl-audit-project-top">
                <div>
                  <h2 className="pl-audit-project-title">
                    {activeReport.run.target.projectName}
                  </h2>
                  <p className="pl-audit-project-subtitle">
                    {activeReport.run.specTitle} · Run{' '}
                    <code className="pl-audit-code-inline">
                      {activeReport.run.runId}
                    </code>
                  </p>
                </div>
                <div className="pl-audit-badge-row">
                  <span className="pl-badge pl-badge-accent">
                    {formatFrameworkLabel(
                      activeReport.run.target.frameworkDetected,
                    )}
                  </span>
                  <span className="pl-badge pl-badge-mono">
                    {activeReport.run.redactionSummary.redactedCount}{' '}
                    {activeReport.run.redactionSummary.redactedCount === 1
                      ? 'secret redacted'
                      : 'secrets redacted'}
                  </span>
                  {activeReport.comparison && (
                    <span
                      className={`pl-badge ${getVerdictBadgeClass(
                        activeReport.comparison.verdict,
                      )}`}
                    >
                      {activeReport.comparison.verdict}
                    </span>
                  )}
                </div>
              </div>

              <dl className="pl-audit-meta-grid">
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Target Origin</dt>
                  <dd className="pl-audit-meta-def pl-audit-meta-mono">
                    {activeReport.run.target.origin}
                  </dd>
                </div>
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Recorded Timestamp</dt>
                  <dd className="pl-audit-meta-def pl-audit-meta-mono">
                    {formatTimestamp(activeReport.run.createdAtIso)} (
                    {(activeReport.run.durationMs / 1000).toFixed(2)}s)
                  </dd>
                </div>
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Redaction &amp; Privacy</dt>
                  <dd className="pl-audit-meta-def">
                    {activeReport.run.redactionSummary.redactedCount} secrets
                    redacted
                    {activeReport.run.redactionSummary.maskedDomInputsCount
                      ? ` · ${activeReport.run.redactionSummary.maskedDomInputsCount} DOM inputs masked`
                      : ''}
                    {activeReport.run.redactionSummary.categories.length > 0
                      ? ` (${activeReport.run.redactionSummary.categories.join(', ')})`
                      : ''}
                  </dd>
                </div>
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Tested Routes</dt>
                  <dd className="pl-audit-meta-def">
                    <div className="pl-audit-chip-list">
                      {activeReport.run.target.routesAudited.map((route) => (
                        <span key={route} className="pl-audit-chip">
                          {route}
                        </span>
                      ))}
                    </div>
                  </dd>
                </div>
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Viewports Tested</dt>
                  <dd className="pl-audit-meta-def">
                    <div className="pl-audit-chip-list">
                      {activeReport.run.target.viewports.map((vp) => (
                        <span key={vp.name} className="pl-audit-chip">
                          {vp.name} ({vp.width}×{vp.height})
                        </span>
                      ))}
                    </div>
                  </dd>
                </div>
                <div className="pl-audit-meta-cell">
                  <dt className="pl-audit-meta-term">Execution Environment</dt>
                  <dd className="pl-audit-meta-def pl-audit-meta-mono">
                    {activeReport.run.environment.browserName}
                    {activeReport.run.environment.browserVersion
                      ? ` ${activeReport.run.environment.browserVersion}`
                      : ''}{' '}
                    · {activeReport.run.environment.os} ·{' '}
                    {activeReport.run.environment.nodeVersion}
                  </dd>
                </div>
              </dl>

              {/* Summary Metrics Strip (zero invented composite score) */}
              <div
                className="pl-audit-kpi-strip"
                aria-label="Automated audit summary counts"
              >
                <div className="pl-audit-kpi-cell">
                  <span className="pl-audit-kpi-label">Automated Tasks</span>
                  <span className="pl-audit-kpi-value">
                    <PrecisionMetricValue
                      value={
                        taskSummary.total > 0
                          ? `${taskSummary.passed}/${taskSummary.total} passed`
                          : '0 scenarios'
                      }
                      transitionKey={runTransitionKey}
                    />
                  </span>
                  <span className="pl-audit-kpi-detail">
                    {taskSummary.failed} failed · {taskSummary.blocked} blocked
                  </span>
                </div>

                <div className="pl-audit-kpi-cell">
                  <span className="pl-audit-kpi-label">
                    Accessibility Violations
                  </span>
                  <span className="pl-audit-kpi-value">
                    <PrecisionMetricValue
                      value={activeReport.run.accessibilityViolations.length}
                      transitionKey={runTransitionKey}
                    />
                  </span>
                  <span className="pl-audit-kpi-detail">
                    {criticalOrSeriousA11yCount} critical/serious (axe-core)
                  </span>
                </div>

                <div className="pl-audit-kpi-cell">
                  <span className="pl-audit-kpi-label">
                    Heuristic Findings
                  </span>
                  <span className="pl-audit-kpi-value">
                    <PrecisionMetricValue
                      value={activeReport.run.heuristicObservations.length}
                      transitionKey={runTransitionKey}
                    />
                  </span>
                  <span className="pl-audit-kpi-detail">
                    {unifiedFindings.length} total plain-language findings
                  </span>
                </div>

                <div className="pl-audit-kpi-cell">
                  <span className="pl-audit-kpi-label">Routes Audited</span>
                  <span className="pl-audit-kpi-value">
                    <PrecisionMetricValue
                      value={activeReport.run.target.routesAudited.length}
                      transitionKey={runTransitionKey}
                    />
                  </span>
                  <span className="pl-audit-kpi-detail">
                    {activeReport.run.target.viewports.length} viewports ·{' '}
                    {activeReport.run.humanUsabilityEvidence.sessionCount} human
                    sessions
                  </span>
                </div>
              </div>

              {/* SlidingSegmentedControl Evidence Bucket Tabs */}
              <div className="pl-audit-view-bar">
                <SlidingSegmentedControl<AuditTabId>
                  options={tabOptions}
                  value={activeTab}
                  onChange={setActiveTab}
                  ariaLabel="Audit evidence sections"
                  mode="tabs"
                  variant="underline"
                  className="pl-audit-view-tabs"
                  idPrefix="pl-audit-tab"
                />
              </div>
            </div>

            {/* TAB: OVERVIEW */}
            {activeTab === 'overview' && (
              <div
                id="pl-audit-panel-overview"
                role="tabpanel"
                aria-labelledby="pl-audit-tab-overview"
                className="pl-audit-band"
              >
                <div className="pl-audit-section-header">
                  <div>
                    <h3 className="pl-audit-section-title">
                      Evidence Overview &amp; Top Actionable Recommendations
                    </h3>
                    <p className="pl-audit-section-subtext">
                      Each evidence category stays unbundled so engineering
                      decisions rest on concrete automated facts rather than
                      opaque scores.
                    </p>
                  </div>
                </div>

                {activeReport.comparison && (
                  <div className="pl-audit-verdict-banner">
                    <div className="pl-audit-verdict-top">
                      <div className="pl-audit-badge-row">
                        <span
                          className={`pl-badge ${getVerdictBadgeClass(
                            activeReport.comparison.verdict,
                          )}`}
                        >
                          Retest Verdict: {activeReport.comparison.verdict}
                        </span>
                        <span className="pl-badge pl-badge-mono">
                          {activeReport.comparison.resolvedFindings.length}{' '}
                          resolved · {activeReport.comparison.newFindings.length}{' '}
                          new ·{' '}
                          {activeReport.comparison.persistingFindings.length}{' '}
                          persisting
                        </span>
                      </div>
                      <button
                        type="button"
                        className="pl-btn pl-btn-secondary"
                        onClick={() => setActiveTab('compare')}
                      >
                        Inspect Full Comparison
                      </button>
                    </div>
                    <p className="pl-audit-verdict-summary">
                      {activeReport.comparison.summary}
                    </p>
                  </div>
                )}

                <div className="pl-audit-compare-block">
                  <div className="pl-audit-section-header">
                    <div>
                      <h4 className="pl-audit-section-title">
                        Priority Plain-Language Findings ({unifiedFindings.length})
                      </h4>
                    </div>
                    <button
                      type="button"
                      className="pl-btn pl-btn-ghost"
                      onClick={() => setActiveTab('accessibility')}
                    >
                      Filter All Findings
                    </button>
                  </div>

                  {unifiedFindings.length === 0 ? (
                    <p className="pl-audit-empty-inline">
                      0 automated accessibility or heuristic findings recorded in
                      this run. Manual keyboard and screen-reader verification
                      is still recommended for complete WCAG 2.2 AA assurance.
                    </p>
                  ) : (
                    <ul className="pl-audit-list">
                      {unifiedFindings.slice(0, 5).map((finding) => (
                        <li key={finding.id} className="pl-audit-row">
                          <div className="pl-audit-row-top">
                            <div className="pl-audit-row-title-group">
                              <h5 className="pl-audit-row-title">
                                {finding.title}
                              </h5>
                              <p className="pl-audit-row-goal">
                                {finding.plainLanguageSummary}
                              </p>
                            </div>
                            <div className="pl-audit-row-meta">
                              <span
                                className={`pl-badge ${getSeverityBadgeClass(
                                  finding.severity,
                                )}`}
                              >
                                {finding.severity}
                              </span>
                              <span className="pl-badge">
                                {formatBucketLabel(finding.bucket)}
                              </span>
                              <span className="pl-badge pl-badge-mono">
                                {finding.evidence.route} ·{' '}
                                {finding.evidence.viewport}
                              </span>
                            </div>
                          </div>
                          <div className="pl-audit-finding-fix">
                            <p className="pl-audit-finding-col-label">
                              Minimal Actionable Fix
                            </p>
                            <p className="pl-audit-finding-col-body">
                              {finding.suggestedFix}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {activeReport.run.epistemic.limitations.length > 0 && (
                  <div className="pl-audit-compare-block">
                    <h4 className="pl-audit-section-title">
                      Methodological Limitations Recorded in Report
                    </h4>
                    <ul className="pl-audit-error-logs">
                      {activeReport.run.epistemic.limitations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* TAB: TASKS */}
            {activeTab === 'tasks' && (
              <div
                id="pl-audit-panel-tasks"
                role="tabpanel"
                aria-labelledby="pl-audit-tab-tasks"
                className="pl-audit-band"
              >
                <div className="pl-audit-section-header">
                  <div>
                    <h3 className="pl-audit-section-title">
                      Automated Task Scenarios (
                      {activeReport.run.automatedTaskChecks.length})
                    </h3>
                    <p className="pl-audit-section-subtext">
                      Deterministic Playwright browser steps executed against
                      declared user goals. Statuses reflect scripted browser
                      execution only.
                    </p>
                  </div>
                </div>

                {activeReport.run.automatedTaskChecks.length === 0 ? (
                  <p className="pl-audit-empty-inline">
                    No multi-step task scenarios were configured for this audit
                    spec.
                  </p>
                ) : (
                  <ul className="pl-audit-list">
                    {activeReport.run.automatedTaskChecks.map((task) => (
                      <li key={task.scenarioId} className="pl-audit-row">
                        <div className="pl-audit-row-top">
                          <div className="pl-audit-row-title-group">
                            <h4 className="pl-audit-row-title">{task.name}</h4>
                            <p className="pl-audit-row-goal">
                              Goal: {task.userGoal}
                            </p>
                          </div>
                          <div className="pl-audit-row-meta">
                            <span
                              className={`pl-badge ${getTaskStatusBadgeClass(
                                task.status,
                              )}`}
                            >
                              {task.status.toUpperCase()}
                            </span>
                            <span className="pl-badge pl-badge-mono">
                              Steps: {task.stepsCompleted}/{task.totalSteps}
                            </span>
                            <span className="pl-badge pl-badge-mono">
                              {Math.round(task.durationMs)} ms
                            </span>
                            <span className="pl-badge pl-badge-mono">
                              {task.route} · {task.viewport}
                            </span>
                          </div>
                        </div>

                        {(task.failureReason ||
                          task.consoleErrors.length > 0 ||
                          task.networkErrors.length > 0) && (
                          <div className="pl-audit-failure-box">
                            {task.failureReason && (
                              <p className="pl-audit-failure-reason">
                                {task.failedStepDescription
                                  ? `Failed at "${task.failedStepDescription}": `
                                  : 'Failure reason: '}
                                {task.failureReason}
                              </p>
                            )}
                            {task.consoleErrors.length > 0 && (
                              <div>
                                <p className="pl-audit-finding-col-label">
                                  Console Errors ({task.consoleErrors.length})
                                </p>
                                <ul className="pl-audit-error-logs">
                                  {task.consoleErrors.map((err, idx) => (
                                    <li key={`${task.scenarioId}-c-${idx}`}>
                                      {err}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {task.networkErrors.length > 0 && (
                              <div>
                                <p className="pl-audit-finding-col-label">
                                  Network Errors ({task.networkErrors.length})
                                </p>
                                <ul className="pl-audit-error-logs">
                                  {task.networkErrors.map((err, idx) => (
                                    <li key={`${task.scenarioId}-n-${idx}`}>
                                      {err}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {task.screenshotPath && (
                          <ArtifactPreviewFrame
                            caption={`Task Capture · ${task.route} (${task.viewport})`}
                            alt={`Task scenario screenshot for ${task.name}`}
                            artifactPath={task.screenshotPath}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* TAB: ACCESSIBILITY & HEURISTIC FINDINGS */}
            {activeTab === 'accessibility' && (
              <div
                id="pl-audit-panel-accessibility"
                role="tabpanel"
                aria-labelledby="pl-audit-tab-accessibility"
                className="pl-audit-band"
              >
                <div className="pl-audit-section-header">
                  <div>
                    <h3 className="pl-audit-section-title">
                      Accessibility &amp; Heuristic Findings + Plain-Language
                      Recommendations
                    </h3>
                    <p className="pl-audit-section-subtext">
                      Showing {filteredFindings.length} of{' '}
                      {unifiedFindings.length} automated findings across WCAG
                      accessibility rules and heuristic UX checks.
                    </p>
                  </div>

                  <div className="pl-audit-filter-bar">
                    <div className="pl-audit-filter-field">
                      <label
                        htmlFor="pl-audit-bucket-filter"
                        className="pl-audit-filter-label"
                      >
                        Evidence bucket
                      </label>
                      <select
                        id="pl-audit-bucket-filter"
                        className="pl-select"
                        value={bucketFilter}
                        onChange={(e) =>
                          setBucketFilter(e.target.value as FindingBucketFilter)
                        }
                      >
                        <option value="all">All buckets</option>
                        <option value="accessibility_rule_violations">
                          Accessibility (axe-core)
                        </option>
                        <option value="heuristic_ux_observations">
                          Heuristic UX
                        </option>
                        <option value="automated_task_checks">
                          Task Checks
                        </option>
                        <option value="performance_measurements">
                          Lab Performance
                        </option>
                      </select>
                    </div>

                    <div className="pl-audit-filter-field">
                      <label
                        htmlFor="pl-audit-severity-filter"
                        className="pl-audit-filter-label"
                      >
                        Filter by severity
                      </label>
                      <select
                        id="pl-audit-severity-filter"
                        className="pl-select"
                        value={severityFilter}
                        onChange={(e) =>
                          setSeverityFilter(
                            e.target.value as FindingSeverityFilter,
                          )
                        }
                      >
                        <option value="all">All severities</option>
                        <option value="critical">Critical</option>
                        <option value="serious">Serious</option>
                        <option value="moderate">Moderate</option>
                        <option value="minor">Minor</option>
                        <option value="info">Info</option>
                      </select>
                    </div>
                  </div>
                </div>

                {filteredFindings.length === 0 ? (
                  <p className="pl-audit-empty-inline">
                    No findings match the current filter selection.
                  </p>
                ) : (
                  <ul className="pl-audit-list">
                    {filteredFindings.map((finding) => {
                      const wcagTags =
                        wcagTagsByRuleKey.get(
                          `${finding.ruleId}::${finding.evidence.route}::${finding.evidence.viewport}`,
                        ) ?? [];

                      return (
                        <li key={finding.id} className="pl-audit-row">
                          <div className="pl-audit-row-top">
                            <div className="pl-audit-row-title-group">
                              <h4 className="pl-audit-row-title">
                                {finding.title}
                              </h4>
                              <div className="pl-audit-finding-evidence-line">
                                <span>Rule: {finding.ruleId}</span>
                                <span>
                                  Route: {finding.evidence.route} (
                                  {finding.evidence.viewport})
                                </span>
                                {finding.evidence.selector && (
                                  <span>
                                    Selector:{' '}
                                    <code className="pl-audit-code-inline">
                                      {finding.evidence.selector}
                                    </code>
                                  </span>
                                )}
                                {finding.evidence.measuredValue && (
                                  <span>
                                    Measured: {finding.evidence.measuredValue}
                                  </span>
                                )}
                                {isSafeExternalUrl(finding.evidence.helpUrl) && (
                                  <a
                                    href={finding.evidence.helpUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="pl-audit-ext-link"
                                  >
                                    WCAG Rule Reference
                                  </a>
                                )}
                              </div>
                            </div>

                            <div className="pl-audit-row-meta">
                              <span
                                className={`pl-badge ${getSeverityBadgeClass(
                                  finding.severity,
                                )}`}
                              >
                                {finding.severity}
                              </span>
                                <span className="pl-badge">
                                  {formatBucketLabel(finding.bucket)}
                                </span>
                                {finding.caughtBeyondStaticScanners && (
                                  <span className="pl-badge pl-badge-warning">
                                    Caught Beyond Lighthouse/Axe
                                  </span>
                                )}
                                {finding.wcagCriterion && (
                                  <a
                                    href={finding.wcagCriterion.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="pl-badge pl-badge-mono pl-audit-ext-link"
                                  >
                                    WCAG 2.2 · {finding.wcagCriterion.id}
                                  </a>
                                )}
                                {finding.sourceLocation && (
                                  <span className="pl-badge pl-badge-mono">
                                    {finding.sourceLocation.filePath}:{finding.sourceLocation.line}
                                  </span>
                                )}
                                {wcagTags.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className="pl-badge pl-badge-mono"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="pl-audit-finding-detail-grid">
                              <div className="pl-audit-finding-col">
                                <p className="pl-audit-finding-col-label">
                                  Plain-Language Summary
                                </p>
                                <p className="pl-audit-finding-col-body">
                                  {finding.plainLanguageSummary}
                                </p>
                              </div>
                              <div className="pl-audit-finding-col">
                                <p className="pl-audit-finding-col-label">
                                  User Impact
                                </p>
                                <p className="pl-audit-finding-col-body">
                                  {finding.userImpact}
                                </p>
                              </div>
                              <div className="pl-audit-finding-col pl-audit-finding-fix">
                                <p className="pl-audit-finding-col-label">
                                  Recommended Minimal Fix
                                </p>
                                <p className="pl-audit-finding-col-body">
                                  {finding.suggestedFix}
                                </p>
                                {finding.codeFix && (
                                  <pre className="pl-code-fix-pre">
                                    <code>{finding.codeFix}</code>
                                  </pre>
                                )}
                              </div>
                            </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* TAB: LAB PERFORMANCE EVIDENCE */}
            {activeTab === 'performance' && (
              <div
                id="pl-audit-panel-performance"
                role="tabpanel"
                aria-labelledby="pl-audit-tab-performance"
                className="pl-audit-band"
              >
                <div className="pl-audit-section-header">
                  <div>
                    <h3 className="pl-audit-section-title">
                      Lab Performance Evidence
                    </h3>
                    <p className="pl-audit-section-subtext">
                      Local Lab Telemetry Only — measured in headless local
                      Chromium. Do not confuse with real-user field p75 Core Web
                      Vitals (CrUX).
                    </p>
                  </div>
                  <span className="pl-badge pl-badge-mono">
                    kind: lab
                  </span>
                </div>

                {activeReport.run.performanceMeasurements.length === 0 ? (
                  <p className="pl-audit-empty-inline">
                    No lab performance telemetry samples were recorded for this
                    run.
                  </p>
                ) : (
                  <div className="pl-audit-table-wrap">
                    <table className="pl-audit-table">
                      <thead>
                        <tr>
                          <th scope="col">Route</th>
                          <th scope="col">Viewport</th>
                          <th scope="col">Lab LCP</th>
                          <th scope="col">Lab CLS</th>
                          <th scope="col">Lab INP</th>
                          <th scope="col">DOMContentLoaded</th>
                          <th scope="col">Transfer</th>
                          <th scope="col">External Requests</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeReport.run.performanceMeasurements.map(
                          (sample) => (
                            <tr
                              key={`${sample.route}-${sample.viewport}`}
                            >
                              <td className="pl-audit-num-cell">
                                {sample.route}
                              </td>
                              <td className="pl-audit-num-cell">
                                {sample.viewport}
                              </td>
                              <td className="pl-audit-num-cell">
                                {formatMs(sample.lcpMs)}
                              </td>
                              <td className="pl-audit-num-cell">
                                {formatCls(sample.cls)}
                              </td>
                              <td className="pl-audit-num-cell">
                                {formatMs(sample.inpMs)}
                              </td>
                              <td className="pl-audit-num-cell">
                                {formatMs(sample.domContentLoadedMs)}
                              </td>
                              <td className="pl-audit-num-cell">
                                {formatTransferBytes(sample.transferBytes)}
                              </td>
                              <td className="pl-audit-num-cell">
                                {sample.externalRequestCount}
                              </td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {lighthouseSamples.length > 0 && (
                  <div className="pl-audit-compare-block">
                    <h4 className="pl-audit-section-title">
                      Lighthouse Lab Scores (Local Headless Run)
                    </h4>
                    {lighthouseSamples.map((sample) => {
                      const lh = sample.lighthouse;
                      if (!lh) {
                        return null;
                      }
                      return (
                        <div
                          key={`lh-${sample.route}-${sample.viewport}`}
                          className="pl-audit-compare-block"
                        >
                          <p className="pl-audit-section-subtext">
                            <code className="pl-audit-code-inline">
                              {sample.route}
                            </code>{' '}
                            ({sample.viewport}) — {lh.note}
                          </p>
                          <div className="pl-audit-lighthouse-grid">
                            <div className="pl-audit-lighthouse-cell">
                              <span className="pl-audit-kpi-label">
                                Performance
                              </span>
                              <div className="pl-audit-kpi-value">
                                <PrecisionMetricValue
                                  value={
                                    lh.performance !== null
                                      ? lh.performance
                                      : '—'
                                  }
                                  transitionKey={runTransitionKey}
                                />
                              </div>
                            </div>
                            <div className="pl-audit-lighthouse-cell">
                              <span className="pl-audit-kpi-label">
                                Accessibility
                              </span>
                              <div className="pl-audit-kpi-value">
                                <PrecisionMetricValue
                                  value={
                                    lh.accessibility !== null
                                      ? lh.accessibility
                                      : '—'
                                  }
                                  transitionKey={runTransitionKey}
                                />
                              </div>
                            </div>
                            <div className="pl-audit-lighthouse-cell">
                              <span className="pl-audit-kpi-label">
                                Best Practices
                              </span>
                              <div className="pl-audit-kpi-value">
                                <PrecisionMetricValue
                                  value={
                                    lh.bestPractices !== null
                                      ? lh.bestPractices
                                      : '—'
                                  }
                                  transitionKey={runTransitionKey}
                                />
                              </div>
                            </div>
                            <div className="pl-audit-lighthouse-cell">
                              <span className="pl-audit-kpi-label">SEO</span>
                              <div className="pl-audit-kpi-value">
                                <PrecisionMetricValue
                                  value={lh.seo !== null ? lh.seo : '—'}
                                  transitionKey={runTransitionKey}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB: BEFORE / AFTER COMPARISON & SCREENSHOT PAIRS */}
            {activeTab === 'compare' && (
              <div
                id="pl-audit-panel-compare"
                role="tabpanel"
                aria-labelledby="pl-audit-tab-compare"
                className="pl-audit-band"
              >
                <div className="pl-audit-section-header">
                  <div>
                    <h3 className="pl-audit-section-title">
                      Retest Before / After Comparison &amp; Screenshot Pairs
                    </h3>
                    <p className="pl-audit-section-subtext">
                      Compares resolved vs. new findings, task transitions,
                      noise-aware lab timing deltas, and paired viewport
                      captures.
                    </p>
                  </div>
                </div>

                {!activeReport.comparison ? (
                  <p className="pl-audit-empty-inline">
                    This audit report does not include an attached before/after
                    comparison. Run{' '}
                    <code className="pl-audit-code-inline">
                      prooflab compare &lt;baselineRunId&gt; &lt;candidateRunId&gt;
                    </code>{' '}
                    and export JSON to view diff verdicts and paired
                    screenshots.
                  </p>
                ) : (
                  <>
                    <div className="pl-audit-verdict-banner">
                      <div className="pl-audit-verdict-top">
                        <div className="pl-audit-badge-row">
                          <span
                            className={`pl-badge ${getVerdictBadgeClass(
                              activeReport.comparison.verdict,
                            )}`}
                          >
                            {activeReport.comparison.verdict}
                          </span>
                          <span className="pl-badge pl-badge-mono">
                            {activeReport.comparison.baselineRunId} -&gt;{' '}
                            {activeReport.comparison.candidateRunId}
                          </span>
                          <span className="pl-badge">
                            {activeReport.comparison.specMatch
                              ? 'Specs Match'
                              : 'Spec Mismatch'}
                          </span>
                        </div>
                        <span className="pl-audit-meta-mono">
                          Compared{' '}
                          {formatTimestamp(
                            activeReport.comparison.comparedAtIso,
                          )}
                        </span>
                      </div>
                      <p className="pl-audit-verdict-summary">
                        {activeReport.comparison.summary}
                      </p>
                      {activeReport.comparison.a11yTreeDiff && (
                        <p className="pl-audit-section-subtext">
                          {activeReport.comparison.a11yTreeDiff.summary}
                        </p>
                      )}
                      <p className="pl-audit-section-subtext">
                        {activeReport.comparison.epistemicNote}
                      </p>
                      <div className="pl-proof-share-bar">
                        <button
                          type="button"
                          className="pl-btn pl-btn-primary"
                          onClick={() => {
                            const comp = activeReport.comparison;
                            if (!comp) return;
                            const caughtBeyondCount = unifiedFindings.filter(
                              (f) => f.caughtBeyondStaticScanners,
                            ).length;
                            void downloadProofCardPng({
                              auditModeLabel: 'Local MCP Playwright Verification',
                              verdictHeadline: `Before/After: ${comp.verdict}`,
                              verdictSummary: comp.summary,
                              a11yTreeSummary: comp.a11yTreeDiff?.summary,
                              siteA: {
                                label: 'Baseline',
                                url: comp.baselineRunId,
                                totalIssueCount:
                                  comp.resolvedFindings.length + comp.persistingFindings.length,
                                accessibilityIssueCount: comp.resolvedFindings.filter(
                                  (f) => f.bucket === 'accessibility_rule_violations',
                                ).length,
                                uxIssueCount: comp.resolvedFindings.length,
                                caughtBeyondCount: comp.resolvedFindings.filter(
                                  (f) => f.caughtBeyondStaticScanners,
                                ).length,
                                responseMs: null,
                                pageBytes: null,
                                screenshotUrl: isServedArtifactImageUrl(
                                  comp.screenshotPairs[0]?.baselinePath,
                                )
                                  ? comp.screenshotPairs[0]?.baselinePath
                                  : undefined,
                              },
                              siteB: {
                                label: 'Candidate',
                                url: comp.candidateRunId,
                                totalIssueCount: unifiedFindings.length,
                                accessibilityIssueCount:
                                  activeReport.run.accessibilityViolations.length,
                                uxIssueCount: activeReport.run.heuristicObservations.length,
                                caughtBeyondCount,
                                responseMs: null,
                                pageBytes: null,
                                screenshotUrl: isServedArtifactImageUrl(
                                  comp.screenshotPairs[0]?.candidatePath,
                                )
                                  ? comp.screenshotPairs[0]?.candidatePath
                                  : undefined,
                              },
                              findings: unifiedFindings.slice(0, 6).map((f) => ({
                                side: 'B' as const,
                                sideLabel: 'Candidate',
                                severity: f.severity,
                                title: f.title,
                                wcagId: f.wcagCriterion?.id,
                                wcagTitle: f.wcagCriterion?.title,
                                wcagUrl: f.wcagCriterion?.url,
                                fileLine: f.sourceLocation
                                  ? `${f.sourceLocation.filePath}:${f.sourceLocation.line}`
                                  : undefined,
                                codeFix: f.codeFix,
                                caughtBeyondStaticScanners: f.caughtBeyondStaticScanners,
                              })),
                            })
                              .then(() =>
                                setCompareShareNote('Downloaded AMOLED Proof Card (PNG).'),
                              )
                              .catch(() =>
                                setCompareShareNote('Could not generate Proof Card PNG.'),
                              );
                          }}
                        >
                          Download Proof Card (PNG)
                        </button>
                        <button
                          type="button"
                          className="pl-btn pl-btn-secondary"
                          onClick={() => {
                            const comp = activeReport.comparison;
                            if (!comp) return;
                            const md = buildMarkdownPrSummary({
                              auditModeLabel: 'Local MCP Playwright Verification',
                              verdictHeadline: `Before/After: ${comp.verdict}`,
                              verdictSummary: comp.summary,
                              a11yTreeSummary: comp.a11yTreeDiff?.summary,
                              siteA: {
                                label: 'Baseline',
                                url: comp.baselineRunId,
                                totalIssueCount:
                                  comp.resolvedFindings.length + comp.persistingFindings.length,
                                accessibilityIssueCount: 0,
                                uxIssueCount: 0,
                                caughtBeyondCount: comp.resolvedFindings.filter(
                                  (f) => f.caughtBeyondStaticScanners,
                                ).length,
                                responseMs: null,
                                pageBytes: null,
                              },
                              siteB: {
                                label: 'Candidate',
                                url: comp.candidateRunId,
                                totalIssueCount: unifiedFindings.length,
                                accessibilityIssueCount:
                                  activeReport.run.accessibilityViolations.length,
                                uxIssueCount: activeReport.run.heuristicObservations.length,
                                caughtBeyondCount: unifiedFindings.filter(
                                  (f) => f.caughtBeyondStaticScanners,
                                ).length,
                                responseMs: null,
                                pageBytes: null,
                              },
                              findings: unifiedFindings.slice(0, 8).map((f) => ({
                                side: 'B' as const,
                                sideLabel: 'Candidate',
                                severity: f.severity,
                                title: f.title,
                                wcagId: f.wcagCriterion?.id,
                                wcagTitle: f.wcagCriterion?.title,
                                wcagUrl: f.wcagCriterion?.url,
                                fileLine: f.sourceLocation
                                  ? `${f.sourceLocation.filePath}:${f.sourceLocation.line}`
                                  : undefined,
                                codeFix: f.codeFix,
                                caughtBeyondStaticScanners: f.caughtBeyondStaticScanners,
                              })),
                            });
                            void navigator.clipboard?.writeText(md).catch(() => {});
                            setCompareShareNote('Copied Markdown PR summary to clipboard.');
                          }}
                        >
                          Copy Markdown PR Summary
                        </button>
                        {compareShareNote && (
                          <span role="status" aria-live="polite" className="pl-ab-helper">
                            {compareShareNote}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pl-audit-kpi-strip">
                      <div className="pl-audit-kpi-cell">
                        <span className="pl-audit-kpi-label">
                          Resolved Findings
                        </span>
                        <span className="pl-audit-kpi-value">
                          <PrecisionMetricValue
                            value={
                              activeReport.comparison.resolvedFindings.length
                            }
                            transitionKey={runTransitionKey}
                          />
                        </span>
                        <span className="pl-audit-kpi-detail">
                          Fixed since baseline
                        </span>
                      </div>
                      <div className="pl-audit-kpi-cell">
                        <span className="pl-audit-kpi-label">New Findings</span>
                        <span className="pl-audit-kpi-value">
                          <PrecisionMetricValue
                            value={activeReport.comparison.newFindings.length}
                            transitionKey={runTransitionKey}
                          />
                        </span>
                        <span className="pl-audit-kpi-detail">
                          Introduced regressions
                        </span>
                      </div>
                      <div className="pl-audit-kpi-cell">
                        <span className="pl-audit-kpi-label">
                          Persisting Findings
                        </span>
                        <span className="pl-audit-kpi-value">
                          <PrecisionMetricValue
                            value={
                              activeReport.comparison.persistingFindings.length
                            }
                            transitionKey={runTransitionKey}
                          />
                        </span>
                        <span className="pl-audit-kpi-detail">
                          Still present in candidate
                        </span>
                      </div>
                      <div className="pl-audit-kpi-cell">
                        <span className="pl-audit-kpi-label">
                          Timing Noise Floor
                        </span>
                        <span className="pl-audit-kpi-value">
                          <PrecisionMetricValue
                            value={`±${Math.round(
                              activeReport.comparison.timingNoiseFloorMs,
                            )} ms`}
                            transitionKey={runTransitionKey}
                          />
                        </span>
                        <span className="pl-audit-kpi-detail">
                          Deltas within floor marked noise
                        </span>
                      </div>
                    </div>

                    {/* Task Deltas */}
                    {activeReport.comparison.taskDeltas.length > 0 && (
                      <div className="pl-audit-compare-block">
                        <h4 className="pl-audit-section-title">Task Deltas</h4>
                        <div className="pl-audit-table-wrap">
                          <table className="pl-audit-table">
                            <thead>
                              <tr>
                                <th scope="col">Scenario</th>
                                <th scope="col">Baseline</th>
                                <th scope="col">Candidate</th>
                                <th scope="col">Change</th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeReport.comparison.taskDeltas.map(
                                (delta) => (
                                  <tr key={delta.scenarioId}>
                                    <td>{delta.name}</td>
                                    <td>
                                      <span
                                        className={`pl-badge ${getTaskStatusBadgeClass(
                                          delta.baselineStatus,
                                        )}`}
                                      >
                                        {delta.baselineStatus}
                                      </span>
                                    </td>
                                    <td>
                                      <span
                                        className={`pl-badge ${getTaskStatusBadgeClass(
                                          delta.candidateStatus,
                                        )}`}
                                      >
                                        {delta.candidateStatus}
                                      </span>
                                    </td>
                                    <td>
                                      <span
                                        className={`pl-badge ${
                                          delta.change === 'fixed'
                                            ? 'pl-badge-success'
                                            : delta.change === 'regressed'
                                              ? 'pl-badge-error'
                                              : ''
                                        }`}
                                      >
                                        {delta.change}
                                      </span>
                                    </td>
                                  </tr>
                                ),
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Noise-Aware Performance Deltas */}
                    {activeReport.comparison.performanceDeltas.length > 0 && (
                      <div className="pl-audit-compare-block">
                        <h4 className="pl-audit-section-title">
                          Noise-Aware Lab Performance Deltas
                        </h4>
                        <div className="pl-audit-table-wrap">
                          <table className="pl-audit-table">
                            <thead>
                              <tr>
                                <th scope="col">Route</th>
                                <th scope="col">Viewport</th>
                                <th scope="col">Metric</th>
                                <th scope="col">Baseline</th>
                                <th scope="col">Candidate</th>
                                <th scope="col">Delta</th>
                                <th scope="col">Classification</th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeReport.comparison.performanceDeltas.map(
                                (pd, index) => {
                                  const badge = getDeltaClassificationBadge(
                                    pd.classification,
                                  );
                                  return (
                                    <tr
                                      key={`${pd.route}-${pd.viewport}-${pd.metric}-${index}`}
                                    >
                                      <td className="pl-audit-num-cell">
                                        {pd.route}
                                      </td>
                                      <td className="pl-audit-num-cell">
                                        {pd.viewport}
                                      </td>
                                      <td>{formatPerfMetricName(pd.metric)}</td>
                                      <td className="pl-audit-num-cell">
                                        {formatPerfSampleValue(
                                          pd.metric,
                                          pd.baseline,
                                        )}
                                      </td>
                                      <td className="pl-audit-num-cell">
                                        {formatPerfSampleValue(
                                          pd.metric,
                                          pd.candidate,
                                        )}
                                      </td>
                                      <td className="pl-audit-num-cell">
                                        {formatPerfDeltaValue(pd)}
                                      </td>
                                      <td>
                                        <span
                                          className={`pl-badge ${badge.className}`}
                                        >
                                          {badge.label}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                },
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Resolved & New Findings Lists */}
                    {activeReport.comparison.resolvedFindings.length > 0 && (
                      <div className="pl-audit-compare-block">
                        <h4 className="pl-audit-section-title">
                          Resolved Findings (
                          {activeReport.comparison.resolvedFindings.length})
                        </h4>
                        <ul className="pl-audit-list">
                          {activeReport.comparison.resolvedFindings.map((f) => (
                            <li key={f.id} className="pl-audit-row">
                              <div className="pl-audit-row-top">
                                <div className="pl-audit-row-title-group">
                                  <h5 className="pl-audit-row-title">
                                    {f.title}
                                  </h5>
                                  <p className="pl-audit-row-goal">
                                    {f.plainLanguageSummary}
                                  </p>
                                </div>
                                <div className="pl-audit-row-meta">
                                  <span className="pl-badge pl-badge-success">
                                    Resolved
                                  </span>
                                  <span className="pl-badge pl-badge-mono">
                                    {f.evidence.route} · {f.evidence.viewport}
                                  </span>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeReport.comparison.newFindings.length > 0 && (
                      <div className="pl-audit-compare-block">
                        <h4 className="pl-audit-section-title">
                          New Findings (
                          {activeReport.comparison.newFindings.length})
                        </h4>
                        <ul className="pl-audit-list">
                          {activeReport.comparison.newFindings.map((f) => (
                            <li key={f.id} className="pl-audit-row">
                              <div className="pl-audit-row-top">
                                <div className="pl-audit-row-title-group">
                                  <h5 className="pl-audit-row-title">
                                    {f.title}
                                  </h5>
                                  <p className="pl-audit-row-goal">
                                    {f.plainLanguageSummary}
                                  </p>
                                </div>
                                <div className="pl-audit-row-meta">
                                  <span className="pl-badge pl-badge-error">
                                    New · {f.severity}
                                  </span>
                                  <span className="pl-badge pl-badge-mono">
                                    {f.evidence.route} · {f.evidence.viewport}
                                  </span>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Side-by-Side Before / After Screenshot Pairs */}
                    {activeReport.comparison.screenshotPairs.length > 0 && (
                      <div className="pl-audit-compare-block">
                        <h4 className="pl-audit-section-title">
                          Before / After Screenshot Pairs (
                          {activeReport.comparison.screenshotPairs.length})
                        </h4>
                        <div className="pl-audit-shot-list">
                          {activeReport.comparison.screenshotPairs.map(
                            (pair, idx) => (
                              <div
                                key={`${pair.route}-${pair.viewport}-${idx}`}
                                className="pl-audit-shot-pair"
                              >
                                <div className="pl-audit-shot-pair-header">
                                  <h5 className="pl-audit-row-title">
                                    {pair.label}
                                  </h5>
                                  <span className="pl-badge pl-badge-mono">
                                    {pair.route} · {pair.viewport}
                                  </span>
                                </div>
                                <div className="pl-audit-shot-grid">
                                  {isServedArtifactImageUrl(pair.baselinePath) ? (
                                    <PinnedScreenshot
                                      src={pair.baselinePath}
                                      alt={`Before screenshot: ${pair.label}`}
                                      caption="Before (Baseline)"
                                      pins={(activeReport.comparison?.resolvedFindings ?? [])
                                        .filter((f) => f.evidence.boundingBox)
                                        .slice(0, 12)
                                        .map((f, pinIdx) => ({
                                          id: `base-${f.id}`,
                                          pinNumber: pinIdx + 1,
                                          title: f.title,
                                          severity: f.severity,
                                          boundingBox: f.evidence.boundingBox!,
                                        }))}
                                      activePinId={activeComparePinId}
                                      onSelectPin={setActiveComparePinId}
                                    />
                                  ) : (
                                    <ArtifactPreviewFrame
                                      caption="Before (Baseline)"
                                      alt={`Before screenshot: ${pair.label}`}
                                      artifactPath={pair.baselinePath}
                                    />
                                  )}
                                  {isServedArtifactImageUrl(pair.candidatePath) ? (
                                    <PinnedScreenshot
                                      src={pair.candidatePath}
                                      alt={`After screenshot: ${pair.label}`}
                                      caption="After (Candidate)"
                                      pins={unifiedFindings
                                        .filter(
                                          (f) =>
                                            f.evidence.boundingBox &&
                                            f.evidence.route === pair.route &&
                                            f.evidence.viewport === pair.viewport,
                                        )
                                        .slice(0, 12)
                                        .map((f, pinIdx) => ({
                                          id: `cand-${f.id}`,
                                          pinNumber: pinIdx + 1,
                                          title: f.title,
                                          severity: f.severity,
                                          boundingBox: f.evidence.boundingBox!,
                                        }))}
                                      activePinId={activeComparePinId}
                                      onSelectPin={setActiveComparePinId}
                                    />
                                  ) : (
                                    <ArtifactPreviewFrame
                                      caption="After (Candidate)"
                                      alt={`After screenshot: ${pair.label}`}
                                      artifactPath={pair.candidatePath}
                                    />
                                  )}
                                </div>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Footer Navigation Actions */}
        {(onReturnOverview || onViewHumanResults) && (
          <div className="pl-audit-band pl-audit-actions-band">
            <div className="pl-audit-actions-row">
              <div className="pl-audit-toolbar-group">
                {onReturnOverview && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-secondary"
                    onClick={onReturnOverview}
                  >
                    Return to Overview
                  </button>
                )}
                {onViewHumanResults && (
                  <button
                    type="button"
                    className="pl-btn pl-btn-ghost"
                    onClick={onViewHumanResults}
                  >
                    Inspect Human A/B Results
                  </button>
                )}
              </div>
              <span className="pl-audit-meta-mono">
                Automated Evidence Store · Isolated from prooflab.sessions.v1
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
