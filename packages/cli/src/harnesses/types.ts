import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ProofLabError } from '@prooflab/core';

export type AgentHarnessId =
  | 'codex'
  | 'claude'
  | 'antigravity'
  | 'opencode'
  | 'cursor'
  | 'vscode'
  | 'windsurf'
  | 'gemini'
  | 'cline';

export type AgentHarnessSelection = AgentHarnessId | 'all';
export type TargetOs = 'macos' | 'linux' | 'windows';
export type ConfigScope = 'project' | 'user';

export const ALL_AGENT_HARNESSES: readonly AgentHarnessId[] = [
  'codex',
  'claude',
  'antigravity',
  'opencode',
  'cursor',
  'vscode',
  'windsurf',
  'gemini',
  'cline',
] as const;

export interface HarnessGenerationOptions {
  projectRoot: string;
  scope: ConfigScope;
  targetOs: TargetOs;
  command: string;
  args: string[];
  remoteUrl?: string;
  homeDir?: string;
}

export interface HarnessConfigPlan {
  harness: AgentHarnessId;
  displayName: string;
  scope: ConfigScope;
  os: TargetOs;
  configFormat: 'toml' | 'json';
  configPath: string;
  resolvedWritePath: string;
  macosPath: string;
  windowsPath: string;
  linuxPath?: string;
  skillPath: string;
  resolvedSkillDir: string;
  macosSkillPath: string;
  windowsSkillPath: string;
  rulesPath: string;
  resolvedRulesPath: string;
  rulesFormat: 'markdown' | 'mdc';
  existingConfigFound: boolean;
  mergedContent: string;
  snippet: string;
  cliAlternative?: string;
  notes: string[];
}

export interface InitAgentResult {
  dryRun: boolean;
  scope: ConfigScope;
  os: TargetOs;
  wroteFiles: string[];
  installedSkillDirs: string[];
  installedRulesFiles: string[];
  plans: HarnessConfigPlan[];
}

export function detectDefaultTargetOs(
  platform: NodeJS.Platform = process.platform,
): TargetOs {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  return 'linux';
}

/**
 * On Windows, spawning `npx` directly from MCP clients frequently fails with
 * `spawn npx ENOENT` unless invoked via `cmd /c npx ...`. Local `node` binaries
 * (`--local-bin`) execute directly without a shell wrapper on every OS.
 */
export function resolveOsStdioInvocation(
  command: string,
  args: readonly string[],
  targetOs: TargetOs,
): { command: string; args: string[]; wrappedForWindowsCmd: boolean } {
  if (targetOs === 'windows' && command.trim().toLowerCase() === 'npx') {
    return {
      command: 'cmd',
      args: ['/c', 'npx', ...args],
      wrappedForWindowsCmd: true,
    };
  }
  return {
    command,
    args: [...args],
    wrappedForWindowsCmd: false,
  };
}

export function formatPosixJoin(base: string, ...segments: string[]): string {
  const cleanBase = base.replace(/\\/g, '/').replace(/\/+$/, '');
  const cleanSegs = segments.map((s) => s.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''));
  return [cleanBase, ...cleanSegs].filter(Boolean).join('/');
}

export function formatWindowsJoin(base: string, ...segments: string[]): string {
  const cleanBase = base.replace(/\//g, '\\').replace(/\\+$/, '');
  const cleanSegs = segments.map((s) => s.replace(/\//g, '\\').replace(/^\\+|\\+$/g, ''));
  return [cleanBase, ...cleanSegs].filter(Boolean).join('\\');
}

export function resolveHomeDir(override?: string): string {
  return override ? path.resolve(override) : os.homedir();
}

export async function readOptionalTextFile(
  filePath: string,
): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT'
    ) {
      return null;
    }
    throw err;
  }
}

export function parseExistingJsonObject(
  raw: string | null,
  filePath: string,
): Record<string, unknown> {
  if (raw === null || raw.trim().length === 0) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err: unknown) {
    throw new ProofLabError(
      'INVALID_INPUT',
      `Existing config file at "${filePath}" contains invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      {
        hint: 'Fix the JSON syntax error before running init-agent --write so existing settings are not overwritten.',
      },
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ProofLabError(
      'INVALID_INPUT',
      `Existing config file at "${filePath}" must be a JSON object.`,
    );
  }
  return { ...(parsed as Record<string, unknown>) };
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function escapeTomlString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

/**
 * Non-destructively merges a TOML table block (e.g. `[mcp_servers.prooflab]`)
 * into an existing TOML document, preserving comments, ordering, and other sections.
 */
export function mergeTomlTable(
  existingContent: string | null,
  tableHeader: string,
  tableBlock: string,
): string {
  const normalizedBlock = tableBlock.trim();
  if (!existingContent || existingContent.trim().length === 0) {
    return `${normalizedBlock}\n`;
  }

  const lines = existingContent.replace(/\r\n/g, '\n').split('\n');
  const escapedHeader = tableHeader.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headerRegex = new RegExp(`^\\s*\\[${escapedHeader}\\]\\s*(?:#.*)?$`);
  const anyTableRegex = /^\s*\[[^\]]+\]\s*(?:#.*)?$/;

  let startIdx = -1;
  let endIdx = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    if (headerRegex.test(lines[i])) {
      startIdx = i;
      for (let j = i + 1; j < lines.length; j += 1) {
        if (anyTableRegex.test(lines[j])) {
          endIdx = j;
          break;
        }
      }
      break;
    }
  }

  if (startIdx >= 0) {
    const before = lines.slice(0, startIdx);
    const after = lines.slice(endIdx);
    const replacementLines = normalizedBlock.split('\n');
    const needsBlankAfter = after.length > 0 && after[0].trim().length > 0;
    const combined = [
      ...before,
      ...replacementLines,
      ...(needsBlankAfter ? [''] : []),
      ...after,
    ];
    return `${combined.join('\n').replace(/\n+$/, '')}\n`;
  }

  const trimmedExisting = existingContent.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  return `${trimmedExisting}\n\n${normalizedBlock}\n`;
}
