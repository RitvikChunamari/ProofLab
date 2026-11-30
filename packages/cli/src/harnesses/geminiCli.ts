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

export async function planGeminiCliConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.gemini', 'settings.json')
      : '~/.gemini/settings.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.gemini', 'settings.json')
      : '%USERPROFILE%\\.gemini\\settings.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.gemini', 'settings.json')
      : path.join(homeDir, '.gemini', 'settings.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.gemini', 'skills', 'prooflab', 'SKILL.md')
      : '~/.gemini/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.gemini', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.gemini\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.gemini', 'skills', 'prooflab')
      : path.join(homeDir, '.gemini', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'GEMINI.md')
      : '~/.gemini/GEMINI.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'GEMINI.md')
      : '%USERPROFILE%\\.gemini\\GEMINI.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, 'GEMINI.md')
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

  // Gemini CLI uses `httpUrl` for Streamable HTTP servers under `mcpServers`.
  const prooflabEntry = options.remoteUrl
    ? { httpUrl: options.remoteUrl }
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

  const scopeFlag = options.scope === 'project' ? '--scope project' : '--scope user';
  const joinedArgs = invocation.args.join(' ');
  const cliAlternative = options.remoteUrl
    ? `gemini mcp add --transport http ${scopeFlag} prooflab ${options.remoteUrl}`
    : `gemini mcp add ${scopeFlag} prooflab ${invocation.command}${joinedArgs ? ` ${joinedArgs}` : ''}`;

  return {
    harness: 'gemini',
    displayName: 'Gemini CLI',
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
      'Gemini CLI reads project MCP servers from .gemini/settings.json and user servers from ~/.gemini/settings.json.',
      `CLI alternative: ${cliAlternative}`,
      'ProofLab MCP tool schemas are strictly flat (zero `anyOf`/`oneOf`/`const`) for full Gemini FunctionDeclaration compatibility.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
