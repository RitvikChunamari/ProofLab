import path from 'node:path';
import {
  formatPosixJoin,
  formatWindowsJoin,
  isPlainObject,
  parseExistingJsonObject,
  readOptionalTextFile,
  resolveHomeDir,
  resolveOsStdioInvocation,
  type HarnessConfigPlan,
  type HarnessGenerationOptions,
} from './types.js';

export async function planClaudeCodeConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.mcp.json')
      : '~/.claude.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.mcp.json')
      : '%USERPROFILE%\\.claude.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.mcp.json')
      : path.join(homeDir, '.claude.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.claude', 'skills', 'prooflab', 'SKILL.md')
      : '~/.claude/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.claude', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.claude\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.claude', 'skills', 'prooflab')
      : path.join(homeDir, '.claude', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'CLAUDE.md')
      : '~/.claude/CLAUDE.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'CLAUDE.md')
      : '%USERPROFILE%\\.claude\\CLAUDE.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, 'CLAUDE.md')
      : path.join(homeDir, '.claude', 'CLAUDE.md');

  const existingRaw = await readOptionalTextFile(resolvedWritePath);
  const existingObj = parseExistingJsonObject(existingRaw, resolvedWritePath);
  const existingServers = isPlainObject(existingObj.mcpServers)
    ? { ...existingObj.mcpServers }
    : {};

  const invocation = resolveOsStdioInvocation(
    options.command,
    options.args,
    options.targetOs,
  );

  const prooflabEntry = options.remoteUrl
    ? {
        type: 'http' as const,
        url: options.remoteUrl,
      }
    : {
        type: 'stdio' as const,
        command: invocation.command,
        args: invocation.args,
        env: {},
      };

  const mergedObj = {
    ...existingObj,
    mcpServers: {
      ...existingServers,
      prooflab: prooflabEntry,
    },
  };

  const snippetObj = {
    mcpServers: {
      prooflab: prooflabEntry,
    },
  };

  const scopeFlag = options.scope === 'project' ? '--scope project' : '--scope user';
  const joinedArgs = invocation.args.join(' ');
  const cliAlternative = options.remoteUrl
    ? `claude mcp add --transport http ${scopeFlag} prooflab ${options.remoteUrl}`
    : `claude mcp add --transport stdio ${scopeFlag} prooflab -- ${invocation.command}${joinedArgs ? ` ${joinedArgs}` : ''}`;

  return {
    harness: 'claude',
    displayName: 'Claude Code',
    scope: options.scope,
    os: options.targetOs,
    configFormat: 'json',
    configPath: options.targetOs === 'windows' ? windowsPath : macosPath,
    resolvedWritePath,
    macosPath,
    windowsPath,
    skillPath: options.targetOs === 'windows' ? windowsSkillPath : macosSkillPath,
    resolvedSkillDir,
    macosSkillPath,
    windowsSkillPath,
    rulesPath: options.targetOs === 'windows' ? windowsRulesPath : macosRulesPath,
    resolvedRulesPath,
    rulesFormat: 'markdown',
    existingConfigFound: existingRaw !== null,
    mergedContent: `${JSON.stringify(mergedObj, null, 2)}\n`,
    snippet: `${JSON.stringify(snippetObj, null, 2)}\n`,
    cliAlternative,
    notes: [
      'Claude Code reads project-scoped MCP servers from .mcp.json and user-scoped servers from ~/.claude.json (macOS/Linux) or %USERPROFILE%\\.claude.json (Windows).',
      `CLI alternative: ${cliAlternative}`,
      'Pass `--install-skill` for .claude/skills/prooflab/ and `--install-rules` to append the fenced ProofLab section to CLAUDE.md.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
