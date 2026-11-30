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

export async function planVsCodeConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.vscode', 'mcp.json')
      : '~/Library/Application Support/Code/User/mcp.json';
  const linuxPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.vscode', 'mcp.json')
      : '~/.config/Code/User/mcp.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.vscode', 'mcp.json')
      : '%APPDATA%\\Code\\User\\mcp.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.vscode', 'mcp.json')
      : options.targetOs === 'macos'
        ? path.join(homeDir, 'Library', 'Application Support', 'Code', 'User', 'mcp.json')
        : options.targetOs === 'windows'
          ? path.join(homeDir, 'AppData', 'Roaming', 'Code', 'User', 'mcp.json')
          : path.join(homeDir, '.config', 'Code', 'User', 'mcp.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.github', 'skills', 'prooflab', 'SKILL.md')
      : '~/.copilot/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.github', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.copilot\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.github', 'skills', 'prooflab')
      : path.join(homeDir, '.copilot', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.github', 'copilot-instructions.md')
      : '~/.copilot/copilot-instructions.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.github', 'copilot-instructions.md')
      : '%USERPROFILE%\\.copilot\\copilot-instructions.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, '.github', 'copilot-instructions.md')
      : path.join(homeDir, '.copilot', 'copilot-instructions.md');

  const existingRaw = await readOptionalTextFile(resolvedWritePath);
  const existingObj = parseExistingJsonObject(existingRaw, resolvedWritePath);
  const existingServers = isPlainObject(existingObj.servers)
    ? { ...existingObj.servers }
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
      };

  // CRITICAL: VS Code / GitHub Copilot requires root key "servers", NOT "mcpServers".
  const mergedObj = {
    ...existingObj,
    servers: {
      ...existingServers,
      prooflab: prooflabEntry,
    },
  };

  const snippetObj = {
    servers: {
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
    harness: 'vscode',
    displayName: 'VS Code / GitHub Copilot',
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
      'VS Code / GitHub Copilot requires the top-level `"servers"` key in `.vscode/mcp.json` (NOT `"mcpServers"`).',
      'Pass `--install-skill` for `.github/skills/prooflab/` and `--install-rules` to append the fenced ProofLab block to `.github/copilot-instructions.md`.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
