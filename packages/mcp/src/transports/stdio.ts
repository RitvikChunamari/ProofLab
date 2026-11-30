import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { ProofLabEngine } from '@prooflab/core';
import { createProofLabMcpServer } from '../server.js';

export interface StartedStdioServer {
  server: McpServer;
  transport: StdioServerTransport;
  close: () => Promise<void>;
}

export interface StartStdioOptions {
  onClose?: () => void;
}

/**
 * Starts the ProofLab MCP server over stdio.
 * All diagnostics strictly target stderr; stdout is reserved exclusively for MCP JSON-RPC frames.
 * Automatically notifies `onClose` when stdin hits EOF so host reloads never leave zombie processes.
 */
export async function startStdioServer(
  engine?: ProofLabEngine,
  options?: StartStdioOptions,
): Promise<StartedStdioServer> {
  const server = createProofLabMcpServer(engine);
  const transport = new StdioServerTransport();
  let closed = false;

  const notifyClosed = () => {
    if (closed) return;
    closed = true;
    options?.onClose?.();
  };

  transport.onclose = () => {
    notifyClosed();
  };

  process.stdin.once('end', notifyClosed);
  process.stdin.once('close', notifyClosed);

  await server.connect(transport);
  process.stderr.write('[prooflab-mcp] listening on stdio transport\n');

  return {
    server,
    transport,
    async close() {
      if (closed) return;
      closed = true;
      await server.close();
    },
  };
}
