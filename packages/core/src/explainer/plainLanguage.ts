import type {
  AuditRunResult,
  EvidenceBucket,
  Severity,
  UnifiedFinding,
} from '../types/audit.js';
import { lookupWcagAndFix } from '../mapper/wcagCatalog.js';

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  serious: 1,
  moderate: 2,
  minor: 3,
  info: 4,
};

function normalizeSelector(selector?: string): string {
  if (!selector) return '';
  return selector.replace(/\s+/g, ' ').trim();
}

export function buildFindingFingerprint(parts: {
  bucket: EvidenceBucket;
  ruleId: string;
  route: string;
  viewport: string;
  selector?: string;
}): string {
  return [
    parts.bucket,
    parts.ruleId,
    parts.route,
    parts.viewport,
    normalizeSelector(parts.selector),
  ].join('::');
}

function suggestFixForAxeRule(ruleId: string, help: string): string {
  switch (ruleId) {
    case 'button-name':
      return 'Add clear visible text inside the <button> or provide a concise, action-oriented aria-label attribute describing what clicking the button does.';
    case 'color-contrast':
      return 'Increase foreground/background contrast to at least 4.5:1 for normal text (3:1 for large text and UI components) across resting, hover, and active states.';
    case 'label':
      return 'Associate every form input with a visible <label for="..."> element or an explicit aria-label / aria-labelledby reference.';
    case 'link-name':
      return 'Ensure every link contains descriptive text or an aria-label that explains its destination without relying solely on an icon.';
    case 'image-alt':
      return 'Provide meaningful alt text describing informational images, or alt="" for purely decorative graphics.';
    case 'html-has-lang':
      return 'Set a valid lang attribute (for example, lang="en") on the root <html> element.';
    case 'document-title':
      return 'Add a descriptive <title> element inside <head> that identifies the page.';
    case 'landmark-one-main':
      return 'Wrap the primary page content in a single semantic <main> landmark.';
    default:
      return `${help}. Inspect the flagged selector(s) and align markup with WCAG 2.2 AA semantics.`;
  }
}

export function extractUnifiedFindings(
  run: AuditRunResult,
  filters?: {
    bucket?: EvidenceBucket;
    minSeverity?: Severity;
    limit?: number;
  },
): UnifiedFinding[] {
  const findings: UnifiedFinding[] = [];

  // 1. Failed or blocked automated BDD task checks
  for (const task of run.automatedTaskChecks) {
    if (task.status === 'passed') continue;
    const ruleId = `task_${task.status}`;
    const selector = task.failedStepDescription ?? task.scenarioId;
    const fingerprint = buildFindingFingerprint({
      bucket: 'automated_task_checks',
      ruleId,
      route: task.route,
      viewport: task.viewport,
      selector: task.scenarioId,
    });
    const taskCatalog = lookupWcagAndFix(ruleId, {
      selector,
      suggestedFix:
        task.consoleErrors.length > 0
          ? `Fix the runtime error ("${task.consoleErrors[0]}") and verify that step "${selector}" advances the interface cleanly with visible user feedback.`
          : `Inspect step "${selector}" on ${task.route} to ensure the control is reachable, enabled, and updates the UI state or shows clear validation feedback.`,
    });
    findings.push({
      id: `finding-task-${task.scenarioId}`,
      fingerprint,
      bucket: 'automated_task_checks',
      ruleId,
      severity: 'critical',
      title: `Task failed: ${task.name}`,
      plainLanguageSummary: `The automated task "${task.name}" stopped at step ${(task.failedStepIndex ?? 0) + 1} of ${task.totalSteps}: ${task.failureReason ?? 'expected UI state did not occur'}.`,
      userImpact: `Users attempting to "${task.userGoal}" cannot finish the core workflow on ${task.route}.`,
      suggestedFix:
        task.consoleErrors.length > 0
          ? `Fix the runtime error ("${task.consoleErrors[0]}") and verify that step "${selector}" advances the interface cleanly with visible user feedback.`
          : `Inspect step "${selector}" on ${task.route} to ensure the control is reachable, enabled, and updates the UI state or shows clear validation feedback.`,
      wcagCriterion: taskCatalog.wcagCriterion,
      codeFix: taskCatalog.codeFix,
      evidence: {
        route: task.route,
        viewport: task.viewport,
        selector,
        ...(task.screenshotPath ? { screenshotPath: task.screenshotPath } : {}),
      },
    });
  }

  // 2. Accessibility rule violations (axe-core)
  for (const violation of run.accessibilityViolations) {
    const primarySelector = violation.selectors[0];
    const fingerprint = buildFindingFingerprint({
      bucket: 'accessibility_rule_violations',
      ruleId: violation.ruleId,
      route: violation.route,
      viewport: violation.viewport,
      selector: primarySelector,
    });
    const a11yCatalog = lookupWcagAndFix(violation.ruleId, {
      selector: primarySelector,
      help: violation.help,
    });
    findings.push({
      id: violation.id,
      fingerprint,
      bucket: 'accessibility_rule_violations',
      ruleId: violation.ruleId,
      severity: violation.impact,
      title: `Accessibility (${violation.ruleId}): ${violation.help}`,
      plainLanguageSummary: `${violation.description} (${violation.selectors.length} element${violation.selectors.length === 1 ? '' : 's'} affected on ${violation.route} at ${violation.viewport}).`,
      userImpact:
        'Screen-reader, keyboard, or low-vision users may be unable to identify or operate this control reliably.',
      suggestedFix: suggestFixForAxeRule(violation.ruleId, violation.help),
      wcagCriterion: violation.wcagCriterion ?? a11yCatalog.wcagCriterion,
      ...(violation.sourceLocation ? { sourceLocation: violation.sourceLocation } : {}),
      codeFix: violation.codeFix ?? a11yCatalog.codeFix,
      evidence: {
        route: violation.route,
        viewport: violation.viewport,
        ...(primarySelector ? { selector: primarySelector } : {}),
        ...(violation.screenshotPath
          ? { screenshotPath: violation.screenshotPath }
          : {}),
        ...(violation.helpUrl ? { helpUrl: violation.helpUrl } : {}),
        ...(violation.boundingBox ? { boundingBox: violation.boundingBox } : {}),
      },
    });
  }

  // 3. Heuristic UX observations (overflow, unlabelled controls, tap targets, dead clicks, keyboard/focus, behavioral traps)
  for (const h of run.heuristicObservations) {
    const fingerprint = buildFindingFingerprint({
      bucket: 'heuristic_ux_observations',
      ruleId: h.ruleId,
      route: h.route,
      viewport: h.viewport,
      selector: h.selector,
    });
    const heuristicCatalog = lookupWcagAndFix(h.ruleId, {
      selector: h.selector,
      measuredValue: h.measuredValue,
      suggestedFix: h.suggestedFix,
    });
    findings.push({
      id: h.id,
      fingerprint,
      bucket: 'heuristic_ux_observations',
      ruleId: h.ruleId,
      severity: h.severity,
      title: h.title,
      plainLanguageSummary: h.description,
      userImpact: h.userImpact,
      suggestedFix: h.suggestedFix,
      ...(h.caughtBeyondStaticScanners !== undefined
        ? { caughtBeyondStaticScanners: h.caughtBeyondStaticScanners }
        : {}),
      wcagCriterion: h.wcagCriterion ?? heuristicCatalog.wcagCriterion,
      ...(h.sourceLocation ? { sourceLocation: h.sourceLocation } : {}),
      codeFix: h.codeFix ?? heuristicCatalog.codeFix,
      evidence: {
        route: h.route,
        viewport: h.viewport,
        ...(h.selector ? { selector: h.selector } : {}),
        ...(h.measuredValue ? { measuredValue: h.measuredValue } : {}),
        ...(h.screenshotPath ? { screenshotPath: h.screenshotPath } : {}),
        ...(h.boundingBox ? { boundingBox: h.boundingBox } : {}),
      },
    });
  }

  // 4. Performance threshold observations (lab targets only — never framed as field p75)
  for (const perf of run.performanceMeasurements) {
    if (perf.lcpMs !== null && perf.lcpMs > 2500) {
      const fingerprint = buildFindingFingerprint({
        bucket: 'performance_measurements',
        ruleId: 'lab_lcp_above_target',
        route: perf.route,
        viewport: perf.viewport,
      });
      const lcpCatalog = lookupWcagAndFix('lab_lcp_above_target');
      findings.push({
        id: `perf-lcp-${perf.route}-${perf.viewport}`,
        fingerprint,
        bucket: 'performance_measurements',
        ruleId: 'lab_lcp_above_target',
        severity: 'moderate',
        title: `Lab LCP exceeded 2500ms target (${Math.round(perf.lcpMs)}ms)`,
        plainLanguageSummary: `Measured lab Largest Contentful Paint on ${perf.route} (${perf.viewport}) was ${Math.round(perf.lcpMs)}ms under ${perf.environment}.`,
        userImpact:
          'Primary above-the-fold content appears noticeably late during initial load.',
        suggestedFix:
          'Preload or inline critical hero assets, reduce render-blocking CSS/JS, and optimize largest hero image or font delivery.',
        wcagCriterion: lcpCatalog.wcagCriterion,
        codeFix: lcpCatalog.codeFix,
        evidence: {
          route: perf.route,
          viewport: perf.viewport,
          measuredValue: `${Math.round(perf.lcpMs)}ms`,
        },
      });
    }
    if (perf.cls !== null && perf.cls > 0.1) {
      const fingerprint = buildFindingFingerprint({
        bucket: 'performance_measurements',
        ruleId: 'lab_cls_above_target',
        route: perf.route,
        viewport: perf.viewport,
      });
      const clsCatalog = lookupWcagAndFix('lab_cls_above_target');
      findings.push({
        id: `perf-cls-${perf.route}-${perf.viewport}`,
        fingerprint,
        bucket: 'performance_measurements',
        ruleId: 'lab_cls_above_target',
        severity: 'moderate',
        title: `Lab CLS exceeded 0.10 target (${perf.cls.toFixed(3)})`,
        plainLanguageSummary: `Measured lab Cumulative Layout Shift on ${perf.route} (${perf.viewport}) was ${perf.cls.toFixed(3)}.`,
        userImpact:
          'Visible elements jump during load, causing misclicks and visual disorientation.',
        suggestedFix:
          'Reserve explicit width/height or aspect-ratio on images/embeds and avoid injecting above-the-fold banners after first paint.',
        wcagCriterion: clsCatalog.wcagCriterion,
        codeFix: clsCatalog.codeFix,
        evidence: {
          route: perf.route,
          viewport: perf.viewport,
          measuredValue: perf.cls.toFixed(3),
        },
      });
    }
  }

  // Deduplicate by fingerprint keeping highest severity
  const byFingerprint = new Map<string, UnifiedFinding>();
  for (const item of findings) {
    const existing = byFingerprint.get(item.fingerprint);
    if (
      !existing ||
      SEVERITY_RANK[item.severity] < SEVERITY_RANK[existing.severity]
    ) {
      byFingerprint.set(item.fingerprint, item);
    }
  }

  let sorted = Array.from(byFingerprint.values()).sort((a, b) => {
    const sev = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sev !== 0) return sev;
    return a.id.localeCompare(b.id);
  });

  if (filters?.bucket) {
    sorted = sorted.filter((f) => f.bucket === filters.bucket);
  }
  if (filters?.minSeverity) {
    const maxRank = SEVERITY_RANK[filters.minSeverity];
    sorted = sorted.filter((f) => SEVERITY_RANK[f.severity] <= maxRank);
  }
  if (filters?.limit !== undefined && filters.limit >= 0) {
    sorted = sorted.slice(0, filters.limit);
  }

  return sorted;
}
