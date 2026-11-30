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

export const OPENCODE_SCHEMA_URL = 'https://opencode.ai/config.json' as const;

export async function planOpenCodeConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'opencode.json')
      : '~/.config/opencode/opencode.json';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'opencode.json')
      : '%USERPROFILE%\\.config\\opencode\\opencode.json';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, 'opencode.json')
      : path.join(homeDir, '.config', 'opencode', 'opencode.json');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.opencode', 'skills', 'prooflab', 'SKILL.md')
      : '~/.config/opencode/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.opencode', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.config\\opencode\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.opencode', 'skills', 'prooflab')
      : path.join(homeDir, '.config', 'opencode', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'AGENTS.md')
      : '~/.config/opencode/AGENTS.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'AGENTS.md')
      : '%USERPROFILE%\\.config\\opencode\\AGENTS.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, 'AGENTS.md')
      : path.join(homeDir, '.config', 'opencode', 'AGENTS.md');

  const existingRaw = await readOptionalTextFile(resolvedWritePath);
  const existingObj = parseExistingJsonObject(existingRaw, resolvedWritePath);
  const existingMcp = isPlainObject(existingObj.mcp) ? { ...existingObj.mcp } : {};
  const usesV2ServersShape = isPlainObject(existingMcp.servers);

  const invocation = resolveOsStdioInvocation(
    options.command,
    options.args,
    options.targetOs,
  );

  const prooflabV1Entry = options.remoteUrl
    ? {
        type: 'remote' as const,
        url: options.remoteUrl,
        enabled: true,
      }
    : {
        type: 'local' as const,
        command: [invocation.command, ...invocation.args],
        enabled: true,
        environment: {},
      };

  const prooflabV2Entry = options.remoteUrl
    ? {
        type: 'remote' as const,
        url: options.remoteUrl,
        disabled: false,
      }
    : {
        type: 'local' as const,
        command: [invocation.command, ...invocation.args],
        environment: {},
        disabled: false,
      };

  const mergedMcp = usesV2ServersShape
    ? {
        ...existingMcp,
        servers: {
          ...(existingMcp.servers as Record<string, unknown>),
          prooflab: prooflabV2Entry,
        },
      }
    : {
        ...existingMcp,
        prooflab: prooflabV1Entry,
      };

  const mergedObj: Record<string, unknown> = {
    $schema:
      typeof existingObj.$schema === 'string'
        ? existingObj.$schema
        : OPENCODE_SCHEMA_URL,
    ...existingObj,
    mcp: mergedMcp,
  };

  const snippetObj = {
    $schema: OPENCODE_SCHEMA_URL,
    mcp: usesV2ServersShape
      ? { servers: { prooflab: prooflabV2Entry } }
      : { prooflab: prooflabV1Entry },
  };

  const globalFlag = options.scope === 'user' ? ' --global' : '';
  const joinedArgs = invocation.args.join(' ');
  const cliAlternative = options.remoteUrl
    ? `opencode mcp add${globalFlag} --url ${options.remoteUrl} prooflab`
    : `opencode mcp add${globalFlag} prooflab -- ${invocation.command}${joinedArgs ? ` ${joinedArgs}` : ''}`;

  return {
    harness: 'opencode',
    displayName: 'OpenCode',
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
      'OpenCode uses opencode.json (project) or ~/.config/opencode/opencode.json (macOS/Linux) / %USERPROFILE%\\.config\\opencode\\opencode.json (Windows).',
      'OpenCode requires `"type": "local"`, a single `"command"` array (not separate args), and `"environment"` (not "env"). Existing OpenCode v2 `mcp.servers` maps are preserved cleanly.',
      `CLI alternative (OpenCode v2+): ${cliAlternative}`,
      'Pass `--install-skill` for .opencode/skills/prooflab/ and `--install-rules` for AGENTS.md.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
