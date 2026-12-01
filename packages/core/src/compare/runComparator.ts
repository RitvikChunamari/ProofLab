import {
  PROOFLAB_V2_SCHEMA_VERSION,
  type AuditRunResult,
  type PerformanceDelta,
  type RunComparison,
  type ScreenshotPair,
  type TaskDelta,
} from '../types/audit.js';
import {
  classifyClsDelta,
  classifyTimingDelta,
  PROOFLAB_TIMING_NOISE_FLOOR_MS,
} from '../shared/timing.js';
import { extractUnifiedFindings } from '../explainer/plainLanguage.js';
import { computeA11yTreeDiff } from './a11yTreeDiff.js';

export interface CompareRunsOptions {
  timingNoiseFloorMs?: number;
  forceDifferentSpec?: boolean;
}

export function compareRuns(
  baseline: AuditRunResult,
  candidate: AuditRunResult,
  options?: CompareRunsOptions,
): RunComparison {
  const noiseFloorMs =
    options?.timingNoiseFloorMs ?? PROOFLAB_TIMING_NOISE_FLOOR_MS;
  const specMatch = baseline.specId === candidate.specId;

  const baseFindings = extractUnifiedFindings(baseline);
  const candFindings = extractUnifiedFindings(candidate);

  const baseMap = new Map(baseFindings.map((f) => [f.fingerprint, f]));
  const candMap = new Map(candFindings.map((f) => [f.fingerprint, f]));

  const resolvedFindings = baseFindings.filter(
    (f) => !candMap.has(f.fingerprint),
  );
  const newFindings = candFindings.filter((f) => !baseMap.has(f.fingerprint));
  const persistingFindings = candFindings.filter((f) =>
    baseMap.has(f.fingerprint),
  );

  // Task scenario deltas
  const taskIds = new Set<string>([
    ...baseline.automatedTaskChecks.map((t) => t.scenarioId),
    ...candidate.automatedTaskChecks.map((t) => t.scenarioId),
  ]);
  const taskDeltas: TaskDelta[] = [];
  for (const id of taskIds) {
    const bTask = baseline.automatedTaskChecks.find((t) => t.scenarioId === id);
    const cTask = candidate.automatedTaskChecks.find(
      (t) => t.scenarioId === id,
    );
    const bStatus = bTask?.status ?? 'missing';
    const cStatus = cTask?.status ?? 'missing';
    let change: TaskDelta['change'] = 'unchanged';
    if (bStatus !== 'passed' && cStatus === 'passed') {
      change = 'fixed';
    } else if (bStatus === 'passed' && cStatus !== 'passed') {
      change = 'regressed';
    }
    taskDeltas.push({
      scenarioId: id,
      name: cTask?.name ?? bTask?.name ?? id,
      baselineStatus: bStatus,
      candidateStatus: cStatus,
      change,
    });
  }

  // Performance deltas with explicit noise-floor filtering
  const performanceDeltas: PerformanceDelta[] = [];
  for (const cPerf of candidate.performanceMeasurements) {
    const bPerf = baseline.performanceMeasurements.find(
      (p) => p.route === cPerf.route && p.viewport === cPerf.viewport,
    );
    if (!bPerf) continue;

    const lcp = classifyTimingDelta(bPerf.lcpMs, cPerf.lcpMs, noiseFloorMs);
    performanceDeltas.push({
      route: cPerf.route,
      viewport: cPerf.viewport,
      metric: 'lcpMs',
      baseline: bPerf.lcpMs,
      candidate: cPerf.lcpMs,
      delta: lcp.deltaMs,
      classification: lcp.classification,
    });

    const cls = classifyClsDelta(bPerf.cls, cPerf.cls);
    performanceDeltas.push({
      route: cPerf.route,
      viewport: cPerf.viewport,
      metric: 'cls',
      baseline: bPerf.cls,
      candidate: cPerf.cls,
      delta: cls.delta,
      classification: cls.classification,
    });

    const inp = classifyTimingDelta(bPerf.inpMs, cPerf.inpMs, noiseFloorMs);
    performanceDeltas.push({
      route: cPerf.route,
      viewport: cPerf.viewport,
      metric: 'inpMs',
      baseline: bPerf.inpMs,
      candidate: cPerf.inpMs,
      delta: inp.deltaMs,
      classification: inp.classification,
    });
  }

  // Pair screenshots by route + viewport + label
  const screenshotMap = new Map<string, ScreenshotPair>();
  for (const art of baseline.artifacts) {
    if (art.kind !== 'screenshot') continue;
    const key = `${art.route}::${art.viewport}::${art.label}`;
    screenshotMap.set(key, {
      route: art.route,
      viewport: art.viewport,
      label: art.label,
      baselinePath: art.path,
    });
  }
  for (const art of candidate.artifacts) {
    if (art.kind !== 'screenshot') continue;
    const key = `${art.route}::${art.viewport}::${art.label}`;
    const existing = screenshotMap.get(key);
    if (existing) {
      existing.candidatePath = art.path;
    } else {
      screenshotMap.set(key, {
        route: art.route,
        viewport: art.viewport,
        label: art.label,
        candidatePath: art.path,
      });
    }
  }
  const screenshotPairs = Array.from(screenshotMap.values());
  const a11yTreeDiff = computeA11yTreeDiff(
    baseline.a11yTreeSnapshots,
    candidate.a11yTreeSnapshots,
  );

  // Determine honest overall verdict
  const fixedTasks = taskDeltas.filter((t) => t.change === 'fixed').length;
  const regressedTasks = taskDeltas.filter(
    (t) => t.change === 'regressed',
  ).length;
  const perfImproved = performanceDeltas.filter(
    (p) => p.classification === 'improved',
  ).length;
  const perfRegressed = performanceDeltas.filter(
    (p) => p.classification === 'regressed',
  ).length;

  const hasImprovements =
    resolvedFindings.length > 0 || fixedTasks > 0 || perfImproved > 0;
  const hasRegressions =
    newFindings.length > 0 || regressedTasks > 0 || perfRegressed > 0;

  let verdict: RunComparison['verdict'];
  if (!specMatch && !options?.forceDifferentSpec) {
    verdict = 'INCOMPARABLE';
  } else if (hasImprovements && hasRegressions) {
    verdict = 'MIXED';
  } else if (hasImprovements) {
    verdict = 'IMPROVED';
  } else if (hasRegressions) {
    verdict = 'REGRESSED';
  } else {
    verdict = 'UNCHANGED';
  }

  let summary: string;
  switch (verdict) {
    case 'INCOMPARABLE':
      summary = `Runs used different test specs (${baseline.specId} vs ${candidate.specId}); findings cannot be compared cleanly without re-running the identical scenario.`;
      break;
    case 'IMPROVED':
      summary = `Automated checks verified improvement: ${resolvedFindings.length} finding(s) resolved, ${fixedTasks} task scenario(s) fixed, and 0 new regressions (${persistingFindings.length} persisting).`;
      break;
    case 'REGRESSED':
      summary = `Automated checks detected regressions: ${newFindings.length} new finding(s) and ${regressedTasks} regressed task scenario(s) introduced.`;
      break;
    case 'MIXED':
      summary = `Mixed results: ${resolvedFindings.length} finding(s) resolved and ${fixedTasks} task(s) fixed, while ${newFindings.length} new finding(s) and ${regressedTasks} task regression(s) appeared.`;
      break;
    case 'UNCHANGED':
      summary = `No material UX or accessibility change detected between runs (${persistingFindings.length} persisting finding(s); lab timing differences within ${noiseFloorMs}ms noise floor).`;
      break;
  }

  return {
    schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
    baselineRunId: baseline.runId,
    candidateRunId: candidate.runId,
    comparedAtIso: new Date().toISOString(),
    specMatch,
    verdict,
    timingNoiseFloorMs: noiseFloorMs,
    resolvedFindings,
    newFindings,
    persistingFindings,
    taskDeltas,
    performanceDeltas,
    screenshotPairs,
    ...(a11yTreeDiff ? { a11yTreeDiff } : {}),
    summary,
    epistemicNote:
      'Comparison reflects automated browser, accessibility, heuristic, and lab performance checks only. It does not substitute for human usability participant testing.',
  };
}
