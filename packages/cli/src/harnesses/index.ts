import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPathInsideRoot, ProofLabError } from '@prooflab/core';
import { planAntigravityConfig } from './antigravity.js';
import { planClaudeCodeConfig } from './claudeCode.js';
import { planClineConfig } from './cline.js';
import { planCodexConfig } from './codex.js';
import { planCursorConfig } from './cursor.js';
import { planGeminiCliConfig } from './geminiCli.js';
import { planOpenCodeConfig } from './opencode.js';
import { mergeProofLabRulesDocument } from './rules.js';
import {
  ALL_AGENT_HARNESSES,
  detectDefaultTargetOs,
  readOptionalTextFile,
  type AgentHarnessId,
  type AgentHarnessSelection,
  type ConfigScope,
  type HarnessConfigPlan,
  type HarnessGenerationOptions,
  type InitAgentResult,
  type TargetOs,
} from './types.js';
import { planVsCodeConfig } from './vscode.js';
import { planWindsurfConfig } from './windsurf.js';

export * from './types.js';
export * from './rules.js';
export { planCodexConfig } from './codex.js';
export { planClaudeCodeConfig } from './claudeCode.js';
export { planAntigravityConfig } from './antigravity.js';
export { OPENCODE_SCHEMA_URL, planOpenCodeConfig } from './opencode.js';
export { planCursorConfig } from './cursor.js';
export { planVsCodeConfig } from './vscode.js';
export { planWindsurfConfig } from './windsurf.js';
export { planGeminiCliConfig } from './geminiCli.js';
export { planClineConfig } from './cline.js';

export interface InitAgentOptions {
  harness: AgentHarnessSelection;
  projectRoot: string;
  scope?: ConfigScope;
  targetOs?: TargetOs;
  write?: boolean;
  confirmUserScope?: boolean;
  installSkill?: boolean;
  installRules?: boolean;
  skillSourceDir?: string;
  remoteUrl?: string;
  localBin?: boolean;
  command?: string;
  args?: string[];
  homeDir?: string;
}

export function resolveLocalMcpBin(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', 'mcp', 'dist', 'bin.js');
}

export function resolveBundledSkillDir(override?: string): string {
  if (override) return path.resolve(override);
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', '..', 'skills', 'prooflab');
}

async function copySkillTree(
  sourceDir: string,
  targetDir: string,
): Promise<string[]> {
  const skillMdPath = path.join(sourceDir, 'SKILL.md');
  try {
    await fs.access(skillMdPath);
  } catch {
    throw new ProofLabError(
      'INVALID_INPUT',
      `Bundled ProofLab skill not found at "${skillMdPath}".`,
      {
        hint: 'Ensure skills/prooflab/SKILL.md is present in the ProofLab checkout or pass a valid skill source directory.',
      },
    );
  }

  const copiedFiles: string[] = [];
  async function copyDir(src: string, dst: string): Promise<void> {
    await fs.mkdir(dst, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const srcPath = path.join(src, entry.name);
      const dstPath = path.join(dst, entry.name);
      if (entry.isDirectory()) {
        await copyDir(srcPath, dstPath);
      } else if (entry.isFile()) {
        const content = await fs.readFile(srcPath);
        await fs.writeFile(dstPath, content);
        copiedFiles.push(dstPath);
      }
    }
  }

  await copyDir(sourceDir, targetDir);
  return copiedFiles;
}

function expandSelection(selection: AgentHarnessSelection): AgentHarnessId[] {
  if (selection === 'all') {
    return [...ALL_AGENT_HARNESSES];
  }
  return [selection];
}

export async function planHarnessConfig(
  harness: AgentHarnessId,
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  switch (harness) {
    case 'codex':
      return planCodexConfig(options);
    case 'claude':
      return planClaudeCodeConfig(options);
    case 'antigravity':
      return planAntigravityConfig(options);
    case 'opencode':
      return planOpenCodeConfig(options);
    case 'cursor':
      return planCursorConfig(options);
    case 'vscode':
      return planVsCodeConfig(options);
    case 'windsurf':
      return planWindsurfConfig(options);
    case 'gemini':
      return planGeminiCliConfig(options);
    case 'cline':
      return planClineConfig(options);
  }
}

/**
 * Plans and optionally writes ProofLab MCP configuration, portable skills, and
 * non-destructive agent instruction rules for all 9 supported coding-agent harnesses.
 *
 * Consent gate:
 * - Defaults to dry-run (`write: false`) and writes nothing.
 * - `scope: 'project'` + `write: true` merges non-destructively inside `projectRoot`.
 * - `scope: 'user'` + `write: true` REFUSES unless `confirmUserScope: true` is explicitly passed.
 */
export async function runInitAgent(
  options: InitAgentOptions,
): Promise<InitAgentResult> {
  const scope: ConfigScope = options.scope ?? 'project';
  const targetOs: TargetOs = options.targetOs ?? detectDefaultTargetOs();
  const shouldWrite = options.write === true;
  const projectRoot = path.resolve(options.projectRoot);

  if (shouldWrite && scope === 'user' && options.confirmUserScope !== true) {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      'Refusing to write user-level agent configuration without explicit confirmation.',
      {
        hint: 'Re-run with --dry-run to preview changes, use --scope project --write for workspace-only setup, or pass --confirm-user-scope to explicitly approve modifying user home configs.',
        details: { scope, harness: options.harness },
      },
    );
  }

  let command = options.command ?? 'npx';
  let args = options.args ?? ['-y', '@prooflab/mcp'];
  if (options.localBin && !options.command) {
    command = 'node';
    args = [resolveLocalMcpBin()];
  }

  const genOpts: HarnessGenerationOptions = {
    projectRoot,
    scope,
    targetOs,
    command,
    args,
    remoteUrl: options.remoteUrl,
    homeDir: options.homeDir,
  };

  const targets = expandSelection(options.harness);
  const plans = await Promise.all(
    targets.map((harness) => planHarnessConfig(harness, genOpts)),
  );

  const wroteFiles: string[] = [];
  const installedSkillDirs: string[] = [];
  const installedRulesFiles: string[] = [];

  if (shouldWrite) {
    for (const plan of plans) {
      const targetPath =
        scope === 'project'
          ? assertPathInsideRoot(plan.resolvedWritePath, projectRoot)
          : plan.resolvedWritePath;
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, plan.mergedContent, 'utf8');
      wroteFiles.push(targetPath);
    }

    if (options.installSkill === true) {
      const sourceSkillDir = resolveBundledSkillDir(options.skillSourceDir);
      const seenSkillDirs = new Set<string>();
      for (const plan of plans) {
        const targetSkillDir =
          scope === 'project'
            ? assertPathInsideRoot(plan.resolvedSkillDir, projectRoot)
            : plan.resolvedSkillDir;
        if (seenSkillDirs.has(targetSkillDir)) continue;
        seenSkillDirs.add(targetSkillDir);
        const copied = await copySkillTree(sourceSkillDir, targetSkillDir);
        installedSkillDirs.push(targetSkillDir);
        wroteFiles.push(...copied);
      }
    }

    if (options.installRules === true) {
      const seenRulesPaths = new Set<string>();
      for (const plan of plans) {
        const targetRulesPath =
          scope === 'project'
            ? assertPathInsideRoot(plan.resolvedRulesPath, projectRoot)
            : plan.resolvedRulesPath;
        if (seenRulesPaths.has(targetRulesPath)) continue;
        seenRulesPaths.add(targetRulesPath);
        const existingRules = await readOptionalTextFile(targetRulesPath);
        const mergedRules = mergeProofLabRulesDocument(
          existingRules,
          plan.rulesFormat,
        );
        await fs.mkdir(path.dirname(targetRulesPath), { recursive: true });
        await fs.writeFile(targetRulesPath, mergedRules, 'utf8');
        installedRulesFiles.push(targetRulesPath);
        wroteFiles.push(targetRulesPath);
      }
    }
  }

  return {
    dryRun: !shouldWrite,
    scope,
    os: targetOs,
    wroteFiles,
    installedSkillDirs,
    installedRulesFiles,
    plans,
  };
}
