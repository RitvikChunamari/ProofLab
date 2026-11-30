import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ListRootsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  ProofLabEngine,
  type ProjectInspection,
} from '@prooflab/core';
import {
  PROOFLAB_PROMPT_NAMES,
  PROOFLAB_RESOURCE_URIS,
  PROOFLAB_TOOL_NAMES,
  createProofLabMcpServer,
  startStreamableHttpServer,
} from '@prooflab/mcp';
import {
  ALL_AGENT_HARNESSES,
  PROOFLAB_RULES_START_MARKER,
  runCli,
  runDoctor,
  runInitAgent,
  type DoctorReport,
} from '@prooflab/cli';

const REPO_ROOT = process.cwd();
const MCP_BIN = path.join(REPO_ROOT, 'packages', 'mcp', 'dist', 'bin.js');

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

async function makeTempDir(
  prefix: string,
  files: Record<string, string> = {},
): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

describe('Universal Agent Compatibility — MCP Protocol, All 9 Harnesses, Rules, Windows & Doctor', () => {
  it('exposes flat cross-LLM-safe JSON Schemas (zero anyOf/oneOf/const), prompts, and resources over Stdio and Streamable HTTP', async () => {
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_BIN],
      stderr: 'pipe',
    });
    const stdioClient = new Client({ name: 'compat-stdio', version: '2.0.0' });
    await stdioClient.connect(stdioTransport);

    const httpServer = await startStreamableHttpServer({ host: '127.0.0.1', port: 0 });
    const httpTransport = new StreamableHTTPClientTransport(new URL(httpServer.url));
    const httpClient = new Client({ name: 'compat-http', version: '2.0.0' });
    await httpClient.connect(httpTransport);

    try {
      for (const client of [stdioClient, httpClient]) {
        const listed = await client.listTools();
        expect(listed.tools.map((t) => t.name)).toEqual([...PROOFLAB_TOOL_NAMES]);

        for (const tool of listed.tools) {
          expect(tool.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
          const serialized = JSON.stringify(tool.inputSchema);
          expect(serialized).not.toContain('"anyOf"');
          expect(serialized).not.toContain('"oneOf"');
          expect(serialized).not.toContain('"const"');
        }

        const totalBytes = JSON.stringify(listed.tools).length;
        expect(totalBytes).toBeLessThan(20_000);

        // Prompts discovery & retrieval
        const prompts = await client.listPrompts();
        expect(prompts.prompts.map((p) => p.name)).toEqual([...PROOFLAB_PROMPT_NAMES]);
        const auditPrompt = await client.getPrompt({
          name: 'prooflab_audit_app',
          arguments: { targetUrl: 'http://127.0.0.1:5173', userGoal: 'Complete checkout' },
        });
        expect(auditPrompt.messages[0]?.content.type).toBe('text');
        if (auditPrompt.messages[0]?.content.type === 'text') {
          expect(auditPrompt.messages[0].content.text).toContain('inspect_project');
          expect(auditPrompt.messages[0].content.text).toContain('explicit user approval');
        }

        // Resources discovery & read
        const resources = await client.listResources();
        expect(resources.resources.map((r) => r.uri)).toEqual([...PROOFLAB_RESOURCE_URIS]);
        const workflowDoc = await client.readResource({ uri: 'prooflab://guide/workflow' });
        expect(workflowDoc.contents[0]?.text).toContain('NEVER edit target project source files');
        const agentsDoc = await client.readResource({ uri: 'prooflab://guide/agents' });
        expect(agentsDoc.contents[0]?.text).toContain('vscode');
        expect(agentsDoc.contents[0]?.text).toContain('cursor');
      }

      // Runtime validation still rejects invalid scenario step shapes cleanly
      const projectDir = await makeTempDir('prooflab-strict-step-', {
        'index.html': '<!doctype html><html><body><h1>Hi</h1></body></html>',
      });
      const badScenario = (await stdioClient.callTool({
        name: 'create_test_spec',
        arguments: {
          projectRoot: projectDir,
          title: 'Invalid step check',
          userGoals: ['Test validation'],
          scenarios: [
            {
              id: 'bad-click',
              name: 'Click without selector',
              userGoal: 'Trigger validation error',
              given: 'On home page',
              when: 'Click step omits selector',
              then: 'Server rejects with INVALID_INPUT',
              route: '/',
              steps: [{ action: 'click' }],
            },
          ],
        },
      })) as { isError?: boolean; content: Array<{ type: string; text: string }> };

      expect(badScenario.isError).toBe(true);
      const errJson = JSON.parse(badScenario.content[0].text) as { error: { code: string } };
      expect(errJson.error.code).toBe('INVALID_INPUT');
    } finally {
      await stdioClient.close();
      await stdioTransport.close();
      await httpClient.close();
      await httpTransport.close();
      await httpServer.close();
    }
  });

  it('resolves projectRoot automatically from MCP client roots/list and file:// URIs', async () => {
    const workspaceDir = await makeTempDir('prooflab-roots-ws-', {
      'package.json': JSON.stringify({
        name: 'roots-vue-app',
        dependencies: { vue: '^3.5.0' },
      }),
      'index.html': '<!doctype html><html><body><h1>Roots Demo</h1></body></html>',
    });

    const engine = new ProofLabEngine([]);
    const server = createProofLabMcpServer(engine);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client(
      { name: 'ide-roots-client', version: '1.0.0' },
      { capabilities: { roots: { listChanged: false } } },
    );
    client.setRequestHandler(ListRootsRequestSchema, async () => ({
      roots: [{ uri: pathToFileURL(workspaceDir).href, name: 'roots-vue-app' }],
    }));

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // 1. Omitted projectRoot resolves automatically via MCP roots/list
      const viaRoots = (await client.callTool({
        name: 'inspect_project',
        arguments: { probeServer: false },
      })) as { isError?: boolean; content: Array<{ type: string; text: string }> };
      expect(viaRoots.isError).toBeFalsy();
      const parsedRoots = JSON.parse(viaRoots.content[0].text) as ProjectInspection;
      expect(parsedRoots.projectName).toBe('roots-vue-app');
      expect(parsedRoots.framework).toBe('vue');

      // 2. Explicit file:// URI resolves cleanly
      const viaFileUri = (await client.callTool({
        name: 'inspect_project',
        arguments: {
          projectRoot: pathToFileURL(workspaceDir).href,
          probeServer: false,
        },
      })) as { isError?: boolean; content: Array<{ type: string; text: string }> };
      expect(viaFileUri.isError).toBeFalsy();
      const parsedUri = JSON.parse(viaFileUri.content[0].text) as ProjectInspection;
      expect(parsedUri.projectName).toBe('roots-vue-app');
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('generates valid configs, Windows cmd/npx wrapping, remote URLs, skills, and idempotent rules for all 9 agents', async () => {
    const projectDir = await makeTempDir('prooflab-9agents-', {
      'AGENTS.md': '# Existing Team Guidelines\n\nKeep commits small.\n',
      'CLAUDE.md': '# Existing Claude Notes\n\nAlways run tests.\n',
      '.vscode/mcp.json': JSON.stringify(
        {
          servers: {
            existing_vscode_srv: { type: 'stdio', command: 'node', args: ['v.js'] },
          },
        },
        null,
        2,
      ),
    });

    // 1. Write all 9 agents with --local-bin, --install-skill, --install-rules
    const firstWrite = await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'project',
      localBin: true,
      installSkill: true,
      installRules: true,
      write: true,
    });

    expect(firstWrite.plans).toHaveLength(ALL_AGENT_HARNESSES.length);
    expect(firstWrite.plans).toHaveLength(9);

    // Verify VS Code uses "servers" root key (NOT "mcpServers") and preserved existing_vscode_srv
    const vscodeJson = JSON.parse(
      await fs.readFile(path.join(projectDir, '.vscode', 'mcp.json'), 'utf8'),
    ) as { servers: Record<string, { type: string; command: string; args: string[] }>; mcpServers?: unknown };
    expect(vscodeJson.mcpServers).toBeUndefined();
    expect(vscodeJson.servers.existing_vscode_srv).toBeDefined();
    expect(vscodeJson.servers.prooflab.type).toBe('stdio');
    expect(vscodeJson.servers.prooflab.command).toBe('node');

    // Verify Cursor, Windsurf, Gemini CLI, Cline configs
    const cursorJson = JSON.parse(
      await fs.readFile(path.join(projectDir, '.cursor', 'mcp.json'), 'utf8'),
    ) as { mcpServers: { prooflab: { command: string; args: string[] } } };
    expect(cursorJson.mcpServers.prooflab.args).toEqual([MCP_BIN]);

    const geminiJson = JSON.parse(
      await fs.readFile(path.join(projectDir, '.gemini', 'settings.json'), 'utf8'),
    ) as { mcpServers: { prooflab: { command: string; args: string[] } } };
    expect(geminiJson.mcpServers.prooflab.args).toEqual([MCP_BIN]);

    const clineJson = JSON.parse(
      await fs.readFile(path.join(projectDir, '.roo', 'mcp.json'), 'utf8'),
    ) as { mcpServers: { prooflab: { command: string; disabled: boolean } } };
    expect(clineJson.mcpServers.prooflab.disabled).toBe(false);

    // Verify Cursor MDC frontmatter & non-destructive AGENTS.md / CLAUDE.md merge
    const cursorRule = await fs.readFile(
      path.join(projectDir, '.cursor', 'rules', 'prooflab.mdc'),
      'utf8',
    );
    expect(cursorRule).toContain('alwaysApply: false');
    expect(cursorRule).toContain(PROOFLAB_RULES_START_MARKER);

    // Re-run --install-rules to prove idempotency (fenced block appears once, user text preserved)
    await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'project',
      localBin: true,
      installRules: true,
      write: true,
    });
    const agentsMd = await fs.readFile(path.join(projectDir, 'AGENTS.md'), 'utf8');
    expect(agentsMd).toContain('# Existing Team Guidelines');
    expect(agentsMd.split(PROOFLAB_RULES_START_MARKER)).toHaveLength(2);

    const claudeMd = await fs.readFile(path.join(projectDir, 'CLAUDE.md'), 'utf8');
    expect(claudeMd).toContain('# Existing Claude Notes');
    expect(claudeMd.split(PROOFLAB_RULES_START_MARKER)).toHaveLength(2);

    // 2. Verify Windows npx wrapping (`cmd /c npx`) vs Windows direct `node`
    const winNpx = await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'user',
      targetOs: 'windows',
      write: false,
    });
    const byWin = Object.fromEntries(winNpx.plans.map((p) => [p.harness, p]));
    expect(byWin.codex.snippet).toContain('command = "cmd"');
    expect(byWin.codex.snippet).toContain('args = ["/c", "npx", "-y", "@prooflab/mcp"]');
    expect(byWin.codex.cliAlternative).toContain('codex mcp add prooflab');
    expect(byWin.vscode.snippet).toContain('"command": "cmd"');
    expect(byWin.vscode.configPath).toBe('%APPDATA%\\Code\\User\\mcp.json');
    expect(byWin.cursor.snippet).toContain('"command": "cmd"');
    expect(byWin.gemini.snippet).toContain('"command": "cmd"');
    expect(byWin.gemini.cliAlternative).toContain('gemini mcp add');
    expect(byWin.windsurf.configPath).toBe('%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json');
    expect(byWin.cline.configPath).toContain('%APPDATA%\\Code\\User\\globalStorage');

    // 3. Verify --remote-url across all 9 harnesses
    const remoteAll = await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'project',
      remoteUrl: 'http://127.0.0.1:4179/mcp',
      write: false,
    });
    const byRemote = Object.fromEntries(remoteAll.plans.map((p) => [p.harness, p]));
    expect(byRemote.codex.snippet).toContain('url = "http://127.0.0.1:4179/mcp"');
    expect(byRemote.claude.snippet).toContain('"type": "http"');
    expect(byRemote.antigravity.snippet).toContain('"serverUrl": "http://127.0.0.1:4179/mcp"');
    expect(byRemote.opencode.snippet).toContain('"type": "remote"');
    expect(byRemote.cursor.snippet).toContain('"url": "http://127.0.0.1:4179/mcp"');
    expect(byRemote.vscode.snippet).toContain('"servers"');
    expect(byRemote.vscode.snippet).toContain('"type": "http"');
    expect(byRemote.windsurf.snippet).toContain('"serverUrl": "http://127.0.0.1:4179/mcp"');
    expect(byRemote.gemini.snippet).toContain('"httpUrl": "http://127.0.0.1:4179/mcp"');
    expect(byRemote.cline.snippet).toContain('"type": "streamableHttp"');
  });

  it('prooflab doctor verifies live MCP stdio handshake, all 9 configured agents, and detects malformed VS Code root keys', async () => {
    const projectDir = await makeTempDir('prooflab-doctor-ok-');
    await runInitAgent({
      harness: 'all',
      projectRoot: projectDir,
      scope: 'project',
      localBin: true,
      installSkill: true,
      installRules: true,
      write: true,
    });

    let stdout = '';
    const exitCode = await runCli(
      ['doctor', '--project', projectDir, '--json'],
      {
        stdout: (s) => {
          stdout += s;
        },
        stderr: () => {},
      },
    );

    expect(exitCode).toBe(0);
    const report = JSON.parse(stdout) as DoctorReport;
    expect(report.overallStatus).toBe('healthy');
    expect(report.mcpHandshake.ok).toBe(true);
    expect(report.mcpHandshake.toolNames).toEqual([...PROOFLAB_TOOL_NAMES]);
    expect(report.mcpHandshake.promptNames).toEqual([...PROOFLAB_PROMPT_NAMES]);
    expect(report.mcpHandshake.resourceUris).toEqual([...PROOFLAB_RESOURCE_URIS]);
    expect(report.mcpHandshake.schemaCrossLlmSafe).toBe(true);
    expect(report.mcpHandshake.cleanEofExit).toBe(true);
    expect(report.agents).toHaveLength(9);

    for (const agent of report.agents) {
      expect(agent.projectConfigExists).toBe(true);
      expect(agent.projectConfigValid).toBe(true);
      expect(agent.projectServerConfigured).toBe(true);
      expect(agent.projectSkillInstalled).toBe(true);
      expect(agent.projectRulesConfigured).toBe(true);
    }

    // Negative check: misconfigured .vscode/mcp.json using "mcpServers" instead of "servers"
    const badDir = await makeTempDir('prooflab-doctor-bad-vscode-', {
      '.vscode/mcp.json': JSON.stringify({
        mcpServers: {
          prooflab: { command: 'node', args: [MCP_BIN] },
        },
      }),
    });
    const badReport = await runDoctor({
      projectRoot: badDir,
      agent: 'vscode',
      skipMcpProbe: true,
    });
    expect(badReport.overallStatus).toBe('error');
    expect(badReport.agents[0]?.projectConfigValid).toBe(false);
    expect(badReport.agents[0]?.issues[0]).toContain('"servers"');
  });
});
