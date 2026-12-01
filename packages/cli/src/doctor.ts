import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_AGENT_HARNESSES,
  detectDefaultTargetOs,
  isPlainObject,
  planHarnessConfig,
  readOptionalTextFile,
  resolveBundledSkillDir,
  resolveLocalMcpBin,
  type AgentHarnessId,
  type AgentHarnessSelection,
  type ConfigScope,
  type TargetOs,
} from './harnesses/index.js';

export type DoctorCheckStatus = 'pass' | 'warn' | 'fail';

export interface DoctorCheckItem {
  id: string;
  label: string;
  status: DoctorCheckStatus;
  detail: string;
}

export interface DoctorMcpHandshakeResult {
  ok: boolean;
  serverName?: string;
  serverVersion?: string;
  toolNames: string[];
  promptNames: string[];
  resourceUris: string[];
  schemaBytes: number;
  schemaCrossLlmSafe: boolean;
  cleanEofExit: boolean;
  durationMs: number;
  error?: string;
}

export interface DoctorAgentStatus {
  harness: AgentHarnessId;
  displayName: string;
  hostInstalled: boolean;
  hostDetectionDetail: string;
  projectConfigPath: string;
  projectConfigExists: boolean;
  projectConfigValid: boolean;
  projectServerConfigured: boolean;
  projectSkillInstalled: boolean;
  projectRulesConfigured: boolean;
  userConfigPath: string;
  userConfigExists: boolean;
  recommendedSetupCommand: string;
  issues: string[];
}

export interface DoctorReport {
  schemaVersion: '2.0';
  checkedAtIso: string;
  projectRoot: string;
  runtime: {
    nodeVersion: string;
    platform: NodeJS.Platform;
    arch: string;
    os: TargetOs;
  };
  checks: DoctorCheckItem[];
  mcpHandshake: DoctorMcpHandshakeResult;
  agents: DoctorAgentStatus[];
  overallStatus: 'healthy' | 'degraded' | 'error';
}

export interface RunDoctorOptions {
  projectRoot: string;
  agent?: AgentHarnessSelection;
  homeDir?: string;
  skipMcpProbe?: boolean;
  mcpBinPath?: string;
  targetOs?: TargetOs;
}

function resolveLocalCliBin(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, 'bin.js');
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function isExecutableOnPosix(filePath: string): Promise<boolean> {
  if (process.platform === 'win32') return fileExists(filePath);
  try {
    const stat = await fs.stat(filePath);
    return (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

async function commandExistsOnPath(binary: string): Promise<string | null> {
  const envPath = process.env.PATH ?? '';
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';')
      : [''];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, `${binary}${ext}`);
      if (await isExecutableOnPosix(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

async function detectHostInstallation(
  harness: AgentHarnessId,
): Promise<{ installed: boolean; detail: string }> {
  const cliMap: Partial<Record<AgentHarnessId, string[]>> = {
    codex: ['codex'],
    claude: ['claude'],
    opencode: ['opencode'],
    cursor: ['cursor'],
    vscode: ['code', 'code-insiders'],
    windsurf: ['windsurf'],
    gemini: ['gemini'],
    cline: ['cline'],
  };

  for (const bin of cliMap[harness] ?? []) {
    const found = await commandExistsOnPath(bin);
    if (found) {
      return { installed: true, detail: `CLI found at ${found}` };
    }
  }

  if (process.platform === 'darwin') {
    const appBundles: Partial<Record<AgentHarnessId, string[]>> = {
      antigravity: ['/Applications/Antigravity.app'],
      cursor: ['/Applications/Cursor.app'],
      vscode: ['/Applications/Visual Studio Code.app'],
      windsurf: ['/Applications/Windsurf.app'],
    };
    for (const appPath of appBundles[harness] ?? []) {
      if (await fileExists(appPath)) {
        return { installed: true, detail: `macOS app found at ${appPath}` };
      }
    }
  }

  return { installed: false, detail: 'Not detected on host PATH or /Applications' };
}

function inspectConfigContent(
  harness: AgentHarnessId,
  format: 'toml' | 'json',
  raw: string,
): { valid: boolean; configured: boolean; issue?: string } {
  if (format === 'toml') {
    const hasTable = /^\s*\[mcp_servers\.prooflab\]\s*(?:#.*)?$/m.test(raw);
    const hasCmdOrUrl =
      hasTable &&
      (/^\s*command\s*=/m.test(raw) || /^\s*url\s*=/m.test(raw));
    if (!hasTable) {
      return {
        valid: true,
        configured: false,
        issue: 'TOML config exists but is missing [mcp_servers.prooflab].',
      };
    }
    return {
      valid: hasCmdOrUrl,
      configured: hasCmdOrUrl,
      ...(hasCmdOrUrl
        ? {}
        : { issue: '[mcp_servers.prooflab] is missing command or url.' }),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err: unknown) {
    return {
      valid: false,
      configured: false,
      issue: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!isPlainObject(parsed)) {
    return { valid: false, configured: false, issue: 'Config root must be a JSON object.' };
  }

  if (harness === 'vscode') {
    if (isPlainObject(parsed.servers) && isPlainObject(parsed.servers.prooflab)) {
      return { valid: true, configured: true };
    }
    if (isPlainObject(parsed.mcpServers) && isPlainObject(parsed.mcpServers.prooflab)) {
      return {
        valid: false,
        configured: false,
        issue: 'VS Code requires root key "servers", but found "mcpServers".',
      };
    }
    return { valid: true, configured: false };
  }

  if (harness === 'opencode') {
    const mcp = parsed.mcp;
    if (isPlainObject(mcp)) {
      if (isPlainObject(mcp.prooflab)) {
        return { valid: true, configured: true };
      }
      if (isPlainObject(mcp.servers) && isPlainObject(mcp.servers.prooflab)) {
        return { valid: true, configured: true };
      }
    }
    return { valid: true, configured: false };
  }

  // claude, antigravity, cursor, windsurf, gemini, cline
  if (isPlainObject(parsed.mcpServers) && isPlainObject(parsed.mcpServers.prooflab)) {
    return { valid: true, configured: true };
  }
  return { valid: true, configured: false };
}

/**
 * Live zero-dependency MCP JSON-RPC 2.0 Stdio handshake probe.
 * Verifies initialize, tools/list (plus flat cross-LLM schema safety),
 * prompts/list, resources/list, and clean exit on stdin EOF.
 */
export async function probeMcpStdioHandshake(
  mcpBinPath: string = resolveLocalMcpBin(),
  timeoutMs = 12_000,
): Promise<DoctorMcpHandshakeResult> {
  const startedAt = Date.now();
  if (!(await fileExists(mcpBinPath))) {
    return {
      ok: false,
      toolNames: [],
      promptNames: [],
      resourceUris: [],
      schemaBytes: 0,
      schemaCrossLlmSafe: false,
      cleanEofExit: false,
      durationMs: Date.now() - startedAt,
      error: `MCP binary not found at ${mcpBinPath}. Run npm run build:v2 first.`,
    };
  }

  return new Promise<DoctorMcpHandshakeResult>((resolve) => {
    const child = spawn(process.execPath, [mcpBinPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = new Map<number, Record<string, unknown>>();
    let buffer = '';
    let stderrText = '';
    let settled = false;
    let exited = false;
    let exitCode: number | null = null;
    let eofCheckTimer: NodeJS.Timeout | null = null;

    const finish = (result: DoctorMcpHandshakeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(globalTimer);
      if (eofCheckTimer) clearTimeout(eofCheckTimer);
      if (!exited) {
        child.kill('SIGTERM');
      }
      resolve(result);
    };

    const globalTimer = setTimeout(() => {
      finish({
        ok: false,
        toolNames: [],
        promptNames: [],
        resourceUris: [],
        schemaBytes: 0,
        schemaCrossLlmSafe: false,
        cleanEofExit: false,
        durationMs: Date.now() - startedAt,
        error: `Timed out after ${timeoutMs}ms waiting for MCP stdio handshake. stderr: ${stderrText.trim()}`,
      });
    }, timeoutMs);

    const sendFrame = (payload: Record<string, unknown>) => {
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    };

    const evaluateWhenReady = () => {
      if (
        !responses.has(1) ||
        !responses.has(2) ||
        !responses.has(3) ||
        !responses.has(4)
      ) {
        return;
      }

      const initRes = responses.get(1) as {
        result?: { serverInfo?: { name?: string; version?: string } };
      };
      const toolsRes = responses.get(2) as {
        result?: { tools?: Array<{ name: string; inputSchema?: unknown }> };
      };
      const promptsRes = responses.get(3) as {
        result?: { prompts?: Array<{ name: string }> };
      };
      const resourcesRes = responses.get(4) as {
        result?: { resources?: Array<{ uri: string }> };
      };

      const tools = toolsRes.result?.tools ?? [];
      const prompts = promptsRes.result?.prompts ?? [];
      const resources = resourcesRes.result?.resources ?? [];
      const rawTools = JSON.stringify(tools);
      const schemaCrossLlmSafe =
        !rawTools.includes('"anyOf"') &&
        !rawTools.includes('"oneOf"') &&
        !rawTools.includes('"const"');

      // Test clean EOF shutdown by closing stdin
      child.stdin.end();
      const finalize = (cleanEofExit: boolean) => {
        finish({
          ok:
            tools.length >= 8 &&
            tools.some((t) => t.name === 'audit_flow') &&
            tools.some((t) => t.name === 'compare_ab_urls') &&
            schemaCrossLlmSafe &&
            cleanEofExit,
          serverName: initRes.result?.serverInfo?.name,
          serverVersion: initRes.result?.serverInfo?.version,
          toolNames: tools.map((t) => t.name),
          promptNames: prompts.map((p) => p.name),
          resourceUris: resources.map((r) => r.uri),
          schemaBytes: rawTools.length,
          schemaCrossLlmSafe,
          cleanEofExit,
          durationMs: Date.now() - startedAt,
          ...(tools.length < 8
            ? { error: `Expected at least 8 MCP tools, received ${tools.length}.` }
            : !schemaCrossLlmSafe
              ? { error: 'MCP tool schemas contain unsupported anyOf/oneOf/const keywords.' }
              : !cleanEofExit
                ? { error: `MCP server did not exit cleanly on stdin EOF (code=${String(exitCode)}).` }
                : {}),
        });
      };

      if (exited) {
        finalize(exitCode === 0);
        return;
      }

      child.once('exit', (code) => {
        exited = true;
        exitCode = code;
        finalize(code === 0);
      });

      eofCheckTimer = setTimeout(() => {
        finalize(false);
      }, 2_500);
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx >= 0) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line.length > 0) {
          try {
            const msg = JSON.parse(line) as { id?: number };
            if (typeof msg.id === 'number') {
              responses.set(msg.id, msg as Record<string, unknown>);
              if (msg.id === 1) {
                sendFrame({ jsonrpc: '2.0', method: 'notifications/initialized' });
                sendFrame({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
                sendFrame({ jsonrpc: '2.0', id: 3, method: 'prompts/list', params: {} });
                sendFrame({ jsonrpc: '2.0', id: 4, method: 'resources/list', params: {} });
              }
              evaluateWhenReady();
            }
          } catch {
            // ignore non-JSON frames
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderrText += chunk;
    });

    child.once('error', (err) => {
      finish({
        ok: false,
        toolNames: [],
        promptNames: [],
        resourceUris: [],
        schemaBytes: 0,
        schemaCrossLlmSafe: false,
        cleanEofExit: false,
        durationMs: Date.now() - startedAt,
        error: err.message,
      });
    });

    child.once('exit', (code) => {
      exited = true;
      exitCode = code;
      if (!settled && !responses.has(4)) {
        finish({
          ok: false,
          toolNames: [],
          promptNames: [],
          resourceUris: [],
          schemaBytes: 0,
          schemaCrossLlmSafe: false,
          cleanEofExit: false,
          durationMs: Date.now() - startedAt,
          error: `MCP server exited prematurely with code ${String(code)}. stderr: ${stderrText.trim()}`,
        });
      }
    });

    sendFrame({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'prooflab-doctor', version: '2.0.0' },
      },
    });
  });
}

async function checkPlaywrightChromium(): Promise<DoctorCheckItem> {
  try {
    const pw = await import('playwright-core');
    const exePath = pw.chromium.executablePath();
    if (exePath && (await fileExists(exePath))) {
      return {
        id: 'playwright-chromium',
        label: 'Playwright Chromium browser',
        status: 'pass',
        detail: `Installed at ${exePath}`,
      };
    }
    return {
      id: 'playwright-chromium',
      label: 'Playwright Chromium browser',
      status: 'warn',
      detail: 'Chromium executable not found. Run `npx playwright install chromium`.',
    };
  } catch (err: unknown) {
    return {
      id: 'playwright-chromium',
      label: 'Playwright Chromium browser',
      status: 'warn',
      detail: `Could not resolve playwright-core: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function runDoctor(options: RunDoctorOptions): Promise<DoctorReport> {
  const projectRoot = path.resolve(options.projectRoot);
  const targetOs = options.targetOs ?? detectDefaultTargetOs();
  const mcpBin = options.mcpBinPath ?? resolveLocalMcpBin();
  const cliBin = resolveLocalCliBin();
  const skillDir = resolveBundledSkillDir();

  const checks: DoctorCheckItem[] = [];

  // 1. Node.js version
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
  checks.push({
    id: 'node-version',
    label: 'Node.js runtime (>= 22)',
    status: nodeMajor >= 22 ? 'pass' : 'fail',
    detail: `Detected Node v${process.versions.node} on ${process.platform}/${process.arch}`,
  });

  // 2. Built binaries & executable bit
  const [mcpExec, cliExec] = await Promise.all([
    isExecutableOnPosix(mcpBin),
    isExecutableOnPosix(cliBin),
  ]);
  checks.push({
    id: 'mcp-bin',
    label: 'Built @prooflab/mcp binary',
    status: mcpExec ? 'pass' : 'fail',
    detail: mcpExec
      ? `Executable at ${mcpBin}`
      : `Missing or non-executable at ${mcpBin} (run npm run build:v2)`,
  });
  checks.push({
    id: 'cli-bin',
    label: 'Built @prooflab/cli binary',
    status: cliExec ? 'pass' : 'fail',
    detail: cliExec
      ? `Executable at ${cliBin}`
      : `Missing or non-executable at ${cliBin} (run npm run build:v2)`,
  });

  // 3. Bundled portable skill integrity
  const skillMdPath = path.join(skillDir, 'SKILL.md');
  const skillPresent = await fileExists(skillMdPath);
  checks.push({
    id: 'portable-skill',
    label: 'Canonical portable skill (skills/prooflab/SKILL.md)',
    status: skillPresent ? 'pass' : 'fail',
    detail: skillPresent ? `Verified at ${skillMdPath}` : `Missing at ${skillMdPath}`,
  });

  // 4. Playwright Chromium
  checks.push(await checkPlaywrightChromium());

  // 5. Live MCP stdio handshake probe
  const mcpHandshake = options.skipMcpProbe
    ? {
        ok: true,
        toolNames: [],
        promptNames: [],
        resourceUris: [],
        schemaBytes: 0,
        schemaCrossLlmSafe: true,
        cleanEofExit: true,
        durationMs: 0,
      }
    : await probeMcpStdioHandshake(mcpBin);

  checks.push({
    id: 'mcp-stdio-handshake',
    label: 'Live MCP stdio handshake (tools + prompts + resources + EOF exit)',
    status: mcpHandshake.ok ? 'pass' : 'fail',
    detail: mcpHandshake.ok
      ? `Connected (${mcpHandshake.toolNames.length} tools, ${mcpHandshake.promptNames.length} prompts, ${mcpHandshake.resourceUris.length} resources, ${mcpHandshake.schemaBytes}B flat cross-LLM schemas, clean EOF exit in ${mcpHandshake.durationMs}ms)`
      : (mcpHandshake.error ?? 'Handshake failed'),
  });

  // 6. Inspect selected agent harnesses (read-only)
  const selectedHarnesses: AgentHarnessId[] =
    !options.agent || options.agent === 'all'
      ? [...ALL_AGENT_HARNESSES]
      : [options.agent];

  const agents = await Promise.all(
    selectedHarnesses.map(async (harness): Promise<DoctorAgentStatus> => {
      const [hostInfo, projectPlan, userPlan] = await Promise.all([
        detectHostInstallation(harness),
        planHarnessConfig(harness, {
          projectRoot,
          scope: 'project' as ConfigScope,
          targetOs,
          command: 'node',
          args: [mcpBin],
          homeDir: options.homeDir,
        }),
        planHarnessConfig(harness, {
          projectRoot,
          scope: 'user' as ConfigScope,
          targetOs,
          command: 'node',
          args: [mcpBin],
          homeDir: options.homeDir,
        }),
      ]);

      const rawProject = await readOptionalTextFile(projectPlan.resolvedWritePath);
      const projectConfigExists = rawProject !== null;
      const parsedProject =
        rawProject !== null
          ? inspectConfigContent(harness, projectPlan.configFormat, rawProject)
          : { valid: true, configured: false };

      const [projectSkillInstalled, rawRules, userConfigExists] = await Promise.all([
        fileExists(path.join(projectPlan.resolvedSkillDir, 'SKILL.md')),
        readOptionalTextFile(projectPlan.resolvedRulesPath),
        fileExists(userPlan.resolvedWritePath),
      ]);

      const projectRulesConfigured = Boolean(
        rawRules && rawRules.includes('<!-- PROOFLAB:START -->'),
      );

      const issues: string[] = [];
      if (parsedProject.issue) {
        issues.push(parsedProject.issue);
      }

      return {
        harness,
        displayName: projectPlan.displayName,
        hostInstalled: hostInfo.installed,
        hostDetectionDetail: hostInfo.detail,
        projectConfigPath: projectPlan.configPath,
        projectConfigExists,
        projectConfigValid: parsedProject.valid,
        projectServerConfigured: parsedProject.configured,
        projectSkillInstalled,
        projectRulesConfigured,
        userConfigPath: userPlan.configPath,
        userConfigExists,
        recommendedSetupCommand: `node scripts/setup-agent.mjs ${harness} --scope project --local-bin --install-skill --install-rules --write --project "${projectRoot}"`,
        issues,
      };
    }),
  );

  const hasFailure =
    checks.some((c) => c.status === 'fail') ||
    agents.some((a) => a.projectConfigExists && !a.projectConfigValid);
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    schemaVersion: '2.0',
    checkedAtIso: new Date().toISOString(),
    projectRoot,
    runtime: {
      nodeVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      os: targetOs,
    },
    checks,
    mcpHandshake,
    agents,
    overallStatus: hasFailure ? 'error' : hasWarn ? 'degraded' : 'healthy',
  };
}
