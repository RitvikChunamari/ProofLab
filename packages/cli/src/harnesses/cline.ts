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

export async function planClineConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.roo', 'mcp.json')
      : '~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json';
  const linuxPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.roo', 'mcp.json')
      : '~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.roo', 'mcp.json')
      : '%APPDATA%\\Code\\User\\globalStorage\\saoudrizwan.claude-dev\\settings\\cline_mcp_settings.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.roo', 'mcp.json')
      : options.targetOs === 'macos'
        ? path.join(
            homeDir,
            'Library',
            'Application Support',
            'Code',
            'User',
            'globalStorage',
            'saoudrizwan.claude-dev',
            'settings',
            'cline_mcp_settings.json',
          )
        : options.targetOs === 'windows'
          ? path.join(
              homeDir,
              'AppData',
              'Roaming',
              'Code',
              'User',
              'globalStorage',
              'saoudrizwan.claude-dev',
              'settings',
              'cline_mcp_settings.json',
            )
          : path.join(
              homeDir,
              '.config',
              'Code',
              'User',
              'globalStorage',
              'saoudrizwan.claude-dev',
              'settings',
              'cline_mcp_settings.json',
            );

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.clinerules', 'skills', 'prooflab', 'SKILL.md')
      : '~/.clinerules/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.clinerules', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.clinerules\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.clinerules', 'skills', 'prooflab')
      : path.join(homeDir, '.clinerules', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.clinerules', 'prooflab.md')
      : '~/.clinerules/prooflab.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.clinerules', 'prooflab.md')
      : '%USERPROFILE%\\.clinerules\\prooflab.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, '.clinerules', 'prooflab.md')
      : path.join(homeDir, '.clinerules', 'prooflab.md');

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
        type: 'streamableHttp' as const,
        url: options.remoteUrl,
        disabled: false,
      }
    : {
        command: invocation.command,
        args: invocation.args,
        env: {},
        disabled: false,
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

  const configPath =
    options.targetOs === 'windows'
      ? windowsPath
      : options.targetOs === 'linux'
        ? linuxPath
        : macosPath;

  return {
    harness: 'cline',
    displayName: 'Cline / Roo Code',
    scope: options.scope,
    os: options.targetOs,
    configFormat: 'json',
    configPath,
    resolvedWritePath,
    macosPath,
    linuxPath,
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
      'Roo Code reads project MCP config from .roo/mcp.json; Cline reads user MCP config from cline_mcp_settings.json under VS Code globalStorage.',
      'Pass `--install-rules` to add workspace rules at .clinerules/prooflab.md.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
