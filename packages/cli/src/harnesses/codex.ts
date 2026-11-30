import path from 'node:path';
import {
  escapeTomlString,
  formatPosixJoin,
  formatWindowsJoin,
  mergeTomlTable,
  readOptionalTextFile,
  resolveHomeDir,
  resolveOsStdioInvocation,
  type HarnessConfigPlan,
  type HarnessGenerationOptions,
} from './types.js';

function renderCodexProoflabBlock(
  command: string,
  args: readonly string[],
  remoteUrl?: string,
): string {
  if (remoteUrl) {
    return [
      '[mcp_servers.prooflab]',
      `url = "${escapeTomlString(remoteUrl)}"`,
      'tool_timeout_sec = 120',
    ].join('\n');
  }
  const formattedArgs = args.map((a) => `"${escapeTomlString(a)}"`).join(', ');
  return [
    '[mcp_servers.prooflab]',
    `command = "${escapeTomlString(command)}"`,
    `args = [${formattedArgs}]`,
    'tool_timeout_sec = 120',
  ].join('\n');
}

export async function planCodexConfig(
  options: HarnessGenerationOptions,
): Promise<HarnessConfigPlan> {
  const projectRoot = path.resolve(options.projectRoot);
  const homeDir = resolveHomeDir(options.homeDir);

  const macosPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.codex', 'config.toml')
      : '~/.codex/config.toml';
  const windowsPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.codex', 'config.toml')
      : '%USERPROFILE%\\.codex\\config.toml';

  const resolvedWritePath =
    options.scope === 'project'
      ? path.join(projectRoot, '.codex', 'config.toml')
      : path.join(homeDir, '.codex', 'config.toml');

  const macosSkillPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, '.agents', 'skills', 'prooflab', 'SKILL.md')
      : '~/.agents/skills/prooflab/SKILL.md';
  const windowsSkillPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, '.agents', 'skills', 'prooflab', 'SKILL.md')
      : '%USERPROFILE%\\.agents\\skills\\prooflab\\SKILL.md';
  const resolvedSkillDir =
    options.scope === 'project'
      ? path.join(projectRoot, '.agents', 'skills', 'prooflab')
      : path.join(homeDir, '.agents', 'skills', 'prooflab');

  const macosRulesPath =
    options.scope === 'project'
      ? formatPosixJoin(projectRoot, 'AGENTS.md')
      : '~/.codex/AGENTS.md';
  const windowsRulesPath =
    options.scope === 'project'
      ? formatWindowsJoin(projectRoot, 'AGENTS.md')
      : '%USERPROFILE%\\.codex\\AGENTS.md';
  const resolvedRulesPath =
    options.scope === 'project'
      ? path.join(projectRoot, 'AGENTS.md')
      : path.join(homeDir, '.codex', 'AGENTS.md');

  const invocation = resolveOsStdioInvocation(
    options.command,
    options.args,
    options.targetOs,
  );

  const existing = await readOptionalTextFile(resolvedWritePath);
  const snippet = renderCodexProoflabBlock(
    invocation.command,
    invocation.args,
    options.remoteUrl,
  );
  const mergedContent = mergeTomlTable(existing, 'mcp_servers.prooflab', snippet);

  const joinedArgs = invocation.args.join(' ');
  const cliAlternative = options.remoteUrl
    ? `codex mcp add prooflab --url ${options.remoteUrl}`
    : `codex mcp add prooflab -- ${invocation.command}${joinedArgs ? ` ${joinedArgs}` : ''}`;

  return {
    harness: 'codex',
    displayName: 'OpenAI Codex',
    scope: options.scope,
    os: options.targetOs,
    configFormat: 'toml',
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
    existingConfigFound: existing !== null,
    mergedContent,
    snippet: `${snippet}\n`,
    cliAlternative,
    notes: [
      'Codex reads project MCP config from .codex/config.toml (trusted projects) and user config from ~/.codex/config.toml (macOS/Linux) or %USERPROFILE%\\.codex\\config.toml (Windows).',
      `CLI alternative: ${cliAlternative}`,
      'Pass `--install-skill` for .agents/skills/prooflab/ and `--install-rules` to append the fenced ProofLab section to AGENTS.md.',
      'tool_timeout_sec = 120 accommodates multi-viewport real-browser Playwright + axe-core audits.',
      ...(invocation.wrappedForWindowsCmd
        ? ['Windows npx invocation is wrapped with `cmd /c npx` to avoid `spawn npx ENOENT`.']
        : []),
    ],
  };
}
