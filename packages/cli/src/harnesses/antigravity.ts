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

export async function planAntigravityConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.agents', 'mcp_config.json')
      : '~/.gemini/config/mcp_config.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.agents', 'mcp_config.json')
      : '%USERPROFILE%\\.gemini\\config\\mcp_config.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.agents', 'mcp_config.json')
      : path.join(homeDir, '.gemini', 'config', 'mcp_config.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.agents', 'skills', 'prooflab', 'SKILL.md')
      : '~/.gemini/config/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.agents', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.gemini\\config\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.agents', 'skills', 'prooflab')
      : path.join(homeDir, '.gemini', 'config', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'AGENTS.md')
      : '~/.gemini/GEMINI.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'AGENTS.md')
      : '%USERPROFILE%\\.gemini\\GEMINI.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, 'AGENTS.md')
      : path.join(homeDir, '.gemini', 'GEMINI.md');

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
    ? { serverUrl: options.remoteUrl }
    : {
        command: invocation.command,
        args: invocation.args,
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
    harness: 'antigravity',
    displayName: 'Antigravity App',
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
    notes: [
      'Antigravity App reads workspace MCP config from .agents/mcp_config.json and user config from ~/.gemini/config/mcp_config.json (macOS/Linux) or %USERPROFILE%\\.gemini\\config\\mcp_config.json (Windows).',
      'For remote Streamable HTTP mode, start `prooflab-mcp --http --port 4179` and configure `"serverUrl": "http://127.0.0.1:4179/mcp"` (or pass `--remote-url`).',
      'Pass `--install-skill` for .agents/skills/prooflab/ and `--install-rules` for AGENTS.md.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
