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

export async function planCursorConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.cursor', 'mcp.json')
      : '~/.cursor/mcp.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.cursor', 'mcp.json')
      : '%USERPROFILE%\\.cursor\\mcp.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.cursor', 'mcp.json')
      : path.join(homeDir, '.cursor', 'mcp.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.cursor', 'skills', 'prooflab', 'SKILL.md')
      : '~/.cursor/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.cursor', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.cursor\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.cursor', 'skills', 'prooflab')
      : path.join(homeDir, '.cursor', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.cursor', 'rules', 'prooflab.mdc')
      : '~/.cursor/rules/prooflab.mdc';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.cursor', 'rules', 'prooflab.mdc')
      : '%USERPROFILE%\\.cursor\\rules\\prooflab.mdc';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, '.cursor', 'rules', 'prooflab.mdc')
      : path.join(homeDir, '.cursor', 'rules', 'prooflab.mdc');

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
    ? { url: options.remoteUrl }
    : {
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

  return {
    harness: 'cursor',
    displayName: 'Cursor',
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
    rulesFormat: 'mdc',
    existingConfigFound: existingRaw !== null,
    mergedContent: `${JSON.stringify(mergedObj, null, 2)}\n`,
    snippet: `${JSON.stringify(snippetObj, null, 2)}\n`,
    notes: [
      'Cursor reads project MCP config from .cursor/mcp.json and global config from ~/.cursor/mcp.json (macOS/Linux) or %USERPROFILE%\\.cursor\\mcp.json (Windows).',
      'Pass `--install-skill` to install skills/prooflab/ into .cursor/skills/prooflab/ and `--install-rules` to add .cursor/rules/prooflab.mdc.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
