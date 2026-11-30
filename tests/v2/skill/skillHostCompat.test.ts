import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();
const SKILL_DIR = path.join(REPO_ROOT, 'skills', 'prooflab');
const SKILL_MD_PATH = path.join(SKILL_DIR, 'SKILL.md');
const WORKFLOW_REF_PATH = path.join(
  SKILL_DIR,
  'references',
  'workflow-and-epistemics.md',
);
const HARNESS_REF_PATH = path.join(
  SKILL_DIR,
  'references',
  'harness-setup.md',
);

const ALLOWED_FRONTMATTER_KEYS = new Set([
  'name',
  'description',
  'license',
  'metadata',
  'allowed-tools',
]);

const FORBIDDEN_FRONTMATTER_KEYS = ['origin', 'version', 'argument-hint'];

const CLAUDE_ONLY_SUBSTITUTIONS = [
  '${CLAUDE_SESSION_ID}',
  '${CLAUDE_SKILL_DIR}',
  '${CLAUDE_PLUGIN_ROOT}',
  '${CLAUDE_PROJECT_DIR}',
  '$ARGUMENTS',
];

function extractFrontmatter(markdown: string): {
  raw: string;
  topLevelKeys: string[];
  values: Record<string, string>;
} {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    throw new Error('SKILL.md is missing YAML frontmatter block.');
  }
  const raw = match[1];
  const topLevelKeys: string[] = [];
  const values: Record<string, string> = {};

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) continue; // nested metadata entry
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      topLevelKeys.push(kv[1]);
      values[kv[1]] = kv[2].trim();
    }
  }

  return { raw, topLevelKeys, values };
}

describe('skills/prooflab host compatibility & epistemic contract', () => {
  it('uses strictly cross-host safe YAML frontmatter (Codex, Claude Code, Antigravity, OpenCode)', async () => {
    const content = await fs.readFile(SKILL_MD_PATH, 'utf8');
    const fm = extractFrontmatter(content);

    expect(fm.values.name).toBe('prooflab');
    expect(fm.values.description?.length ?? 0).toBeGreaterThan(20);
    expect(fm.values.license).toBe('MIT');
    expect(fm.topLevelKeys).toContain('metadata');

    for (const key of fm.topLevelKeys) {
      expect(ALLOWED_FRONTMATTER_KEYS.has(key)).toBe(true);
    }
    for (const forbidden of FORBIDDEN_FRONTMATTER_KEYS) {
      expect(fm.topLevelKeys).not.toContain(forbidden);
    }
  });

  it('contains zero Claude-only substitutions across SKILL.md and reference docs', async () => {
    const files = [SKILL_MD_PATH, WORKFLOW_REF_PATH, HARNESS_REF_PATH];
    for (const file of files) {
      const text = await fs.readFile(file, 'utf8');
      for (const token of CLAUDE_ONLY_SUBSTITUTIONS) {
        expect(text).not.toContain(token);
      }
    }
  });

  it('documents all 6 MCP tools, CLI --json fallback, user approval gate, epistemic honesty, and host triggering caveat', async () => {
    const text = await fs.readFile(SKILL_MD_PATH, 'utf8');
    const lower = text.toLowerCase();

    // All 6 MCP tools
    for (const tool of [
      'inspect_project',
      'create_test_spec',
      'run_ux_audit',
      'get_findings',
      'compare_runs',
      'export_report',
    ]) {
      expect(text).toContain(tool);
    }

    // CLI fallback commands
    for (const cmd of [
      'prooflab inspect',
      'prooflab spec',
      'prooflab audit',
      'prooflab findings',
      'prooflab compare',
      'prooflab export',
    ]) {
      expect(text).toContain(cmd);
    }
    expect(text).toContain('--json');

    // Explicit approval gate before editing target project code
    expect(lower).toContain('approval');
    expect(lower).toContain('before editing');
    expect(lower).toContain('never edits target project source code');

    // All 5 separated evidence buckets & epistemic honesty rules
    for (const bucket of [
      'automated_task_checks',
      'accessibility_rule_violations',
      'performance_measurements',
      'heuristic_ux_observations',
      'human_usability_evidence',
    ]) {
      expect(text).toContain(bucket);
    }
    expect(lower).toContain('ishumanusabilityevidence');
    expect(lower).toContain('ux score');
    expect(lower).toContain('human usability');

    // Explicit caveat that automatic skill invocation is not guaranteed on every host
    expect(lower).toContain('not guaranteed on every client');
  });

  it('ships complete workflow-and-epistemics and macOS + Windows harness-setup reference docs', async () => {
    const workflow = await fs.readFile(WORKFLOW_REF_PATH, 'utf8');
    expect(workflow).toContain('TaskScenario');
    expect(workflow).toContain('INCOMPARABLE');
    expect(workflow).toContain('timingNoiseFloorMs');

    const harness = await fs.readFile(HARNESS_REF_PATH, 'utf8');
    // All 4 harnesses
    expect(harness).toContain('OpenAI Codex');
    expect(harness).toContain('Claude Code');
    expect(harness).toContain('Antigravity App');
    expect(harness).toContain('OpenCode');
    // macOS/Linux AND Windows paths
    expect(harness).toContain('~/.codex/config.toml');
    expect(harness).toContain('%USERPROFILE%\\.codex\\config.toml');
    expect(harness).toContain('~/.claude.json');
    expect(harness).toContain('%USERPROFILE%\\.claude.json');
    expect(harness).toContain('~/.gemini/config/mcp_config.json');
    expect(harness).toContain('%USERPROFILE%\\.gemini\\config\\mcp_config.json');
    expect(harness).toContain('~/.config/opencode/opencode.json');
    expect(harness).toContain('%USERPROFILE%\\.config\\opencode\\opencode.json');
    expect(harness).toContain('https://opencode.ai/config.json');
    expect(harness).toContain('--confirm-user-scope');
  });
});
