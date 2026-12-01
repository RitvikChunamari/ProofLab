import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ExportedAuditReportSchema,
  PROOFLAB_V2_SCHEMA_VERSION,
  type AuditRunResult,
  type ExportedAuditReport,
  type RedactionSummary,
  type RunComparison,
  type UnifiedFinding,
} from '../types/audit.js';
import { assertPathInsideRoot } from '../security/targetPolicy.js';
import { SecretRedactor } from '../security/redactor.js';
import { extractUnifiedFindings } from '../explainer/plainLanguage.js';

export type ExportReportFormat = 'json' | 'markdown' | 'html';

export interface ExportReportOptions {
  projectRoot: string;
  run: AuditRunResult;
  comparison?: RunComparison;
  format: ExportReportFormat;
  outputPath?: string;
}

export interface ExportReportOutput {
  reportPath: string;
  format: ExportReportFormat;
  schemaVersion: typeof PROOFLAB_V2_SCHEMA_VERSION;
  redactionSummary: RedactionSummary;
  dashboardImportCompatible: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdownReport(report: ExportedAuditReport): string {
  const { run, findings, comparison } = report;
  const lines: string[] = [
    `# ProofLab 2.0 Engineering Audit Report — ${run.target.projectName}`,
    '',
    `- **Run ID:** \`${run.runId}\``,
    `- **Spec:** \`${run.specId}\` (${run.specTitle})`,
    `- **Target:** \`${run.target.origin}\` (${run.target.frameworkDetected})`,
    `- **Routes Audited:** ${run.target.routesAudited.join(', ')}`,
    `- **Timestamp:** ${run.createdAtIso}`,
    `- **Evidence Classification:** Automated Engineering Audit (\`isHumanUsabilityEvidence: false\`)`,
    '',
    '> **Epistemic Boundary:** Automated browser, accessibility, heuristic, and lab performance checks do **not** represent human usability participants and are never combined into a synthetic UX score.',
    '',
  ];

  if (comparison) {
    lines.push(
      `## Before / After Comparison (\`${comparison.baselineRunId}\` -> \`${comparison.candidateRunId}\`)`,
      '',
      `- **Verdict:** **${comparison.verdict}**`,
      `- **Summary:** ${comparison.summary}`,
      `- **Resolved Findings:** ${comparison.resolvedFindings.length}`,
      `- **New Findings:** ${comparison.newFindings.length}`,
      `- **Persisting Findings:** ${comparison.persistingFindings.length}`,
      ...(comparison.a11yTreeDiff
        ? [`- **Accessibility Tree Diff:** ${comparison.a11yTreeDiff.summary}`]
        : []),
      '',
    );
  }

  lines.push(`## 1. Automated Task Checks (${run.automatedTaskChecks.length})`, '');
  if (run.automatedTaskChecks.length === 0) {
    lines.push('_No multi-step task scenarios were defined for this run._', '');
  } else {
    for (const task of run.automatedTaskChecks) {
      lines.push(
        `- **[${task.status.toUpperCase()}]** ${task.name} (\`${task.route}\`, \`${task.viewport}\`, ${Math.round(task.durationMs)}ms)` +
          (task.failureReason ? ` — ${task.failureReason}` : ''),
      );
    }
    lines.push('');
  }

  lines.push(
    `## 2. Accessibility Rule Violations (${run.accessibilityViolations.length})`,
    '',
  );
  if (run.accessibilityViolations.length === 0) {
    lines.push(
      '_0 automated axe-core violations detected (manual keyboard & screen-reader verification still required for full WCAG 2.2 AA assurance)._',
      '',
    );
  } else {
    for (const v of run.accessibilityViolations) {
      lines.push(
        `- **[${v.impact.toUpperCase()}]** \`${v.ruleId}\` on \`${v.route}\` (\`${v.viewport}\`): ${v.help} — selectors: \`${v.selectors.slice(0, 3).join(', ')}\``,
      );
    }
    lines.push('');
  }

  lines.push(
    `## 3. Lab Performance Measurements (${run.performanceMeasurements.length})`,
    '',
    '| Route | Viewport | Lab LCP | Lab CLS | Lab INP | External Requests |',
    '|---|---|---|---|---|---|',
  );
  for (const p of run.performanceMeasurements) {
    lines.push(
      `| \`${p.route}\` | \`${p.viewport}\` | ${p.lcpMs !== null ? `${Math.round(p.lcpMs)}ms` : 'n/a'} | ${p.cls !== null ? p.cls.toFixed(3) : 'n/a'} | ${p.inpMs !== null ? `${Math.round(p.inpMs)}ms` : 'n/a'} | ${p.externalRequestCount} |`,
    );
  }
  lines.push('');

  lines.push(
    `## 4. Heuristic UX Observations & Plain-Language Recommendations (${findings.length})`,
    '',
  );
  if (findings.length === 0) {
    lines.push('_No automated findings recorded._', '');
  } else {
    for (const f of findings) {
      lines.push(
        `### [${f.severity.toUpperCase()}] ${f.title}${f.caughtBeyondStaticScanners ? ' _(Caught Beyond Lighthouse/Axe)_' : ''}`,
        `- **Evidence Category:** \`${f.bucket}\``,
        `- **Location:** \`${f.evidence.route}\` @ \`${f.evidence.viewport}\`${f.evidence.selector ? ` · \`${f.evidence.selector}\`` : ''}`,
        ...(f.wcagCriterion
          ? [`- **WCAG 2.2:** [${f.wcagCriterion.id} ${f.wcagCriterion.title} (${f.wcagCriterion.level})](${f.wcagCriterion.url})`]
          : []),
        ...(f.sourceLocation
          ? [`- **Source Location:** \`${f.sourceLocation.filePath}:${f.sourceLocation.line}\` (${f.sourceLocation.matchReason})`]
          : []),
        `- **What happened:** ${f.plainLanguageSummary}`,
        `- **User impact:** ${f.userImpact}`,
        `- **Suggested fix:** ${f.suggestedFix}`,
        ...(f.codeFix ? ['', '```html', f.codeFix, '```'] : []),
        ...(f.evidence.screenshotPath
          ? [`- **Screenshot:** \`${f.evidence.screenshotPath}\``]
          : []),
        '',
      );
    }
  }

  lines.push(
    '## 5. Human Usability Evidence',
    '',
    `- **Status:** \`${run.humanUsabilityEvidence.status}\` (${run.humanUsabilityEvidence.sessionCount} human session(s))`,
    `- **Note:** ${run.humanUsabilityEvidence.note}`,
    '',
  );

  return lines.join('\n');
}

function renderHtmlReport(report: ExportedAuditReport): string {
  const { run, findings, comparison } = report;
  const rows = findings
    .map(
      (f: UnifiedFinding) => `
      <article class="finding">
        <div class="meta"><strong>${escapeHtml(f.severity.toUpperCase())}</strong> · ${escapeHtml(f.bucket)} · ${escapeHtml(f.evidence.route)} (${escapeHtml(f.evidence.viewport)})</div>
        <h3>${escapeHtml(f.title)}</h3>
        <p>${escapeHtml(f.plainLanguageSummary)}</p>
        <p><strong>Impact:</strong> ${escapeHtml(f.userImpact)}</p>
        <p><strong>Recommended fix:</strong> ${escapeHtml(f.suggestedFix)}</p>
      </article>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ProofLab 2.0 Audit Report — ${escapeHtml(run.target.projectName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #FAF9F6; color: #101218; max-width: 960px; margin: 0 auto; padding: 32px 20px; line-height: 1.55; }
    header { border-top: 2px solid #101218; border-bottom: 1px solid #DDDAD0; padding: 20px 0; margin-bottom: 24px; }
    .notice { background: #EEF1FD; border: 1px solid #143CE6; padding: 12px 16px; margin: 16px 0; font-size: 14px; }
    .finding { background: #FFFFFF; border: 1px solid #DDDAD0; padding: 16px; margin-bottom: 12px; }
    .meta { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: #434956; margin-bottom: 6px; }
  </style>
</head>
<body>
  <header>
    <h1>ProofLab 2.0 Audit — ${escapeHtml(run.target.projectName)}</h1>
    <div class="meta">Run ${escapeHtml(run.runId)} · Target ${escapeHtml(run.target.origin)} (${escapeHtml(run.target.frameworkDetected)}) · ${escapeHtml(run.createdAtIso)}</div>
  </header>
  <div class="notice"><strong>Epistemic Boundary:</strong> Automated engineering audit (<code>isHumanUsabilityEvidence: false</code>). Automated checks do not substitute for real human usability testing.</div>
  ${comparison ? `<section><h2>Comparison: ${escapeHtml(comparison.verdict)}</h2><p>${escapeHtml(comparison.summary)}</p></section>` : ''}
  <section><h2>Findings (${findings.length})</h2>${rows || '<p>No automated findings detected.</p>'}</section>
</body>
</html>`;
}

export async function exportAuditReport(
  options: ExportReportOptions,
): Promise<ExportReportOutput> {
  const redactor = new SecretRedactor();
  const findings = extractUnifiedFindings(options.run);

  const rawReport: ExportedAuditReport = ExportedAuditReportSchema.parse({
    schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
    exportedAtIso: new Date().toISOString(),
    run: options.run,
    findings,
    ...(options.comparison ? { comparison: options.comparison } : {}),
  });

  const safeReport = redactor.redactValue(rawReport);
  const ext =
    options.format === 'json'
      ? 'json'
      : options.format === 'html'
        ? 'html'
        : 'md';

  const defaultRelPath = path.join(
    '.prooflab',
    'reports',
    `prooflab-audit-${options.run.runId}.${ext}`,
  );
  const targetPath = assertPathInsideRoot(
    options.outputPath ?? defaultRelPath,
    options.projectRoot,
  );
  await fs.mkdir(path.dirname(targetPath), { recursive: true });

  const content =
    options.format === 'json'
      ? JSON.stringify(safeReport, null, 2)
      : options.format === 'html'
        ? renderHtmlReport(safeReport)
        : renderMarkdownReport(safeReport);

  await fs.writeFile(targetPath, content, 'utf8');

  const summary = redactor.getSummary();
  return {
    reportPath: targetPath,
    format: options.format,
    schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
    redactionSummary: {
      redactedCount:
        summary.redactedCount + options.run.redactionSummary.redactedCount,
      categories: Array.from(
        new Set([
          ...summary.categories,
          ...options.run.redactionSummary.categories,
        ]),
      ).sort(),
      maskedDomInputsCount: options.run.redactionSummary.maskedDomInputsCount,
    },
    dashboardImportCompatible: options.format === 'json',
  };
}
