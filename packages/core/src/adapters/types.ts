import type {
  A11yTreeSnapshot,
  AccessibilityFinding,
  AuditSpec,
  EvidenceArtifactRef,
  FlowStep,
  FrameworkKind,
  HeuristicFinding,
  TaskScenarioResult,
  ViewportPerformanceSample,
} from '../types/audit.js';
import type { ResolvedSecurityPolicy } from '../security/targetPolicy.js';
import type { SecretRedactor } from '../security/redactor.js';

export type SupportedPlatformKind = 'web' | 'android' | 'desktop' | (string & {});

export interface AdapterCapabilities {
  automatedTasks: boolean;
  accessibilityTree: boolean;
  axeRules: boolean;
  responsiveViewports: boolean;
  webVitals: boolean;
  lighthouse: boolean;
  screenshots: boolean;
}

export interface AdapterAuditRequest {
  runId: string;
  spec: AuditSpec;
  targetUrl?: string;
  staticDir?: string;
  artifactDir: string;
  policy: ResolvedSecurityPolicy;
  redactor: SecretRedactor;
  frameworkDetected: FrameworkKind;
  projectName: string;
  browserExecutablePath?: string;
  flowSteps?: FlowStep[];
}

export interface AdapterAuditOutput {
  resolvedOrigin: string;
  routesAudited: string[];
  automatedTaskChecks: TaskScenarioResult[];
  accessibilityViolations: AccessibilityFinding[];
  performanceMeasurements: ViewportPerformanceSample[];
  heuristicObservations: HeuristicFinding[];
  a11yTreeSnapshots?: A11yTreeSnapshot[];
  artifacts: EvidenceArtifactRef[];
  browserName: string;
  browserVersion?: string;
}

/**
 * Platform adapter plugin contract.
 * v2.0 ships `@prooflab/adapter-web` as `supported`; Android and Desktop adapters
 * follow this exact contract without claiming support until built and tested.
 */
export interface TargetPlatformAdapter {
  readonly id: string;
  readonly platform: SupportedPlatformKind;
  readonly supportStatus: 'supported' | 'experimental' | 'planned_interface_only';
  readonly capabilities: AdapterCapabilities;
  executeAudit(request: AdapterAuditRequest): Promise<AdapterAuditOutput>;
  dispose(): Promise<void>;
}
