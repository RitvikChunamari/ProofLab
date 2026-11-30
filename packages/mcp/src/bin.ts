#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { startStdioServer } from './transports/stdio.js';
import { startStreamableHttpServer } from './transports/http.js';

function printUsage(): void {
  process.stderr.write(
    [
      'ProofLab 2.0 MCP Server',
      '',
      'Usage:',
      '  prooflab-mcp                                        Start stdio MCP server (default)',
      '  prooflab-mcp --http [--host 127.0.0.1] [--port 4179] Start Streamable HTTP MCP server',
      '',
      'Options:',
      '  --http             Use Streamable HTTP transport instead of stdio',
      '  --host <host>      Bind host for HTTP transport (default: 127.0.0.1)',
      '  --port <port>      Bind port for HTTP transport (default: 4179)',
      '  --path <path>      HTTP endpoint path (default: /mcp)',
      '  --token <token>    Bearer auth token (required for non-loopback hosts; or PROOFLAB_MCP_TOKEN)',
      '  -h, --help         Show this help text on stderr',
      '',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    strict: true,
    options: {
      http: { type: 'boolean', default: false },
      host: { type: 'string' },
      port: { type: 'string' },
      path: { type: 'string' },
      token: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    printUsage();
    return;
  }

  if (values.http) {
    const parsedPort =
      values.port !== undefined ? Number.parseInt(values.port, 10) : 4179;
    if (!Number.isInteger(parsedPort) || parsedPort < 0 || parsedPort > 65535) {
      throw new Error(`Invalid port "${values.port}". Expected integer 0-65535.`);
    }

    const started = await startStreamableHttpServer({
      host: values.host ?? '127.0.0.1',
      port: parsedPort,
      path: values.path ?? '/mcp',
      authToken: values.token,
    });

    const shutdown = async () => {
      await started.close();
      process.exit(0);
    };
    process.once('SIGINT', () => {
      void shutdown();
    });
    process.once('SIGTERM', () => {
      void shutdown();
    });
    return;
  }

  let shuttingDown = false;
  let startedRef: { close: () => Promise<void> } | null = null;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (startedRef) {
      await startedRef.close().catch(() => {});
    }
    process.exit(0);
  };

  const started = await startStdioServer(undefined, {
    onClose: () => {
      void shutdown();
    },
  });
  startedRef = started;
  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });
}

main().catch((err: unknown) => {
  process.stderr.write(
    `[prooflab-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exitCode = 1;
});
