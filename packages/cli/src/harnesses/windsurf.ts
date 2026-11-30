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

export async function planWindsurfConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.windsurf', 'mcp_config.json')
      : '~/.codeium/windsurf/mcp_config.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.windsurf', 'mcp_config.json')
      : '%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.windsurf', 'mcp_config.json')
      : path.join(homeDir, '.codeium', 'windsurf', 'mcp_config.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.windsurf', 'skills', 'prooflab', 'SKILL.md')
      : '~/.codeium/windsurf/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.windsurf', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.codeium\\windsurf\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.windsurf', 'skills', 'prooflab')
      : path.join(homeDir, '.codeium', 'windsurf', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.windsurf', 'rules', 'prooflab.md')
      : '~/.codeium/windsurf/memories/global_rules.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.windsurf', 'rules', 'prooflab.md')
      : '%USERPROFILE%\\.codeium\\windsurf\\memories\\global_rules.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, '.windsurf', 'rules', 'prooflab.md')
      : path.join(homeDir, '.codeium', 'windsurf', 'memories', 'global_rules.md');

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

  // Windsurf uses `serverUrl` (not `url`) for remote Streamable HTTP MCP endpoints.
  const prooflabEntry = options.remoteUrl
    ? { serverUrl: options.remoteUrl }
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
    harness: 'windsurf',
    displayName: 'Windsurf',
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
      'Windsurf reads MCP config globally from ~/.codeium/windsurf/mcp_config.json (or ~/.config/devin/mcp_config.json on Devin Desktop). Use `--scope user --write --confirm-user-scope` to update the global file; `--scope project` writes a workspace reference at .windsurf/mcp_config.json.',
      'Windsurf requires `"serverUrl"` (not `"url"`) for remote Streamable HTTP servers.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
