export const PROOFLAB_RULES_START_MARKER = '<!-- PROOFLAB:START -->' as const;
export const PROOFLAB_RULES_END_MARKER = '<!-- PROOFLAB:END -->' as const;

const PROOFLAB_RULES_BODY = [
  '## ProofLab UX Audit Rules',
  '',
  'When auditing UI/UX, accessibility, mobile responsiveness, or verifying post-edit web changes:',
  '1. Run `inspect_project` first, then `create_test_spec` (deterministic `specId`), `run_ux_audit`, and `get_findings` (or CLI fallback `prooflab inspect | spec | audit | findings --json`).',
  '2. Report findings across ProofLab\'s 5 separated evidence buckets (`automated_task_checks`, `accessibility_rule_violations`, `performance_measurements`, `heuristic_ux_observations`, `human_usability_evidence`). Never invent a single combined UX score and always preserve `isHumanUsabilityEvidence=false` for automated runs.',
  '3. Propose minimal fixes and ask for explicit user approval before modifying target project source files.',
  '4. After approved edits, re-run `run_ux_audit` with the exact same `specId` and verify with `compare_runs(baselineRunId, candidateRunId)`.',
].join('\n');

export function renderProofLabRulesBlock(format: 'markdown' | 'mdc'): string {
  const fenced = [
    PROOFLAB_RULES_START_MARKER,
    PROOFLAB_RULES_BODY,
    PROOFLAB_RULES_END_MARKER,
  ].join('\n');

  if (format === 'mdc') {
    return [
      '---',
      'description: Use ProofLab MCP or CLI to run real-browser UX, accessibility, responsive, and performance audits with approval-gated fixes.',
      'alwaysApply: false',
      '---',
      '',
      fenced,
      '',
    ].join('\n');
  }

  return `${fenced}\n`;
}

/**
 * Non-destructively merges the fenced ProofLab instructions block into an existing
 * AGENTS.md / CLAUDE.md / GEMINI.md / copilot-instructions.md / .mdc file.
 * Replaces only the fenced PROOFLAB block on re-run and preserves all user content.
 */
export function mergeProofLabRulesDocument(
  existingContent: string | null,
  format: 'markdown' | 'mdc',
): string {
  const freshDoc = renderProofLabRulesBlock(format);
  if (!existingContent || existingContent.trim().length === 0) {
    return freshDoc;
  }

  const normalized = existingContent.replace(/\r\n/g, '\n');
  const startIdx = normalized.indexOf(PROOFLAB_RULES_START_MARKER);
  const endIdx = normalized.indexOf(PROOFLAB_RULES_END_MARKER);

  const fenced = [
    PROOFLAB_RULES_START_MARKER,
    PROOFLAB_RULES_BODY,
    PROOFLAB_RULES_END_MARKER,
  ].join('\n');

  if (startIdx >= 0 && endIdx > startIdx) {
    const before = normalized.slice(0, startIdx).replace(/\n+$/, '');
    const after = normalized
      .slice(endIdx + PROOFLAB_RULES_END_MARKER.length)
      .replace(/^\n+/, '');
    const parts = [before, fenced, after].filter((part) => part.length > 0);
    return `${parts.join('\n\n')}\n`;
  }

  return `${normalized.replace(/\n+$/, '')}\n\n${fenced}\n`;
}
