import crypto from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { ProofLabEngine, ProofLabError } from '@prooflab/core';
import { createDefaultEngine } from '../engineFactory.js';
import { createProofLabMcpServer, PROOFLAB_MCP_SERVER_INFO } from '../server.js';

const STRICT_LOOPBACK_BIND_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '[::1]',
]);

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB

export function isStrictLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    STRICT_LOOPBACK_BIND_HOSTS.has(normalized) ||
    normalized.endsWith('.localhost')
  );
}

export interface StreamableHttpServerOptions {
  engine?: ProofLabEngine;
  host?: string;
  port?: number;
  path?: string;
  authToken?: string;
  allowedOrigins?: string[];
}

export interface StartedStreamableHttpServer {
  url: string;
  host: string;
  port: number;
  path: string;
  close: () => Promise<void>;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
): void {
  if (res.headersSent) return;
  const payload = JSON.stringify(body);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

function timingSafeTokenMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isOriginAllowed(
  originHeader: string,
  boundLoopback: boolean,
  allowedOrigins: readonly string[],
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (boundLoopback && isStrictLoopbackHost(parsed.hostname)) {
    return true;
  }

  const normalizedAllowed = new Set(
    allowedOrigins.map((o) => {
      try {
        return new URL(o).origin;
      } catch {
        return o.trim().replace(/\/+$/, '');
      }
    }),
  );
  return normalizedAllowed.has(parsed.origin);
}

function extractHostHeaderHostname(hostHeader: string): string | null {
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new ProofLabError('INVALID_INPUT', 'MCP request body exceeds 2 MiB limit.');
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return undefined;
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return undefined;
  return JSON.parse(raw) as unknown;
}

interface SessionEntry {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
}

/**
 * Starts the ProofLab MCP server over Streamable HTTP transport.
 * Binds to 127.0.0.1 by default, refuses non-loopback hosts without authToken / PROOFLAB_MCP_TOKEN,
 * and validates Origin & Host headers to mitigate DNS-rebinding attacks.
 */
export async function startStreamableHttpServer(
  options?: StreamableHttpServerOptions,
): Promise<StartedStreamableHttpServer> {
  const host = options?.host ?? '127.0.0.1';
  const port = options?.port ?? 4179;
  const endpointPath = options?.path ?? '/mcp';
  const boundLoopback = isStrictLoopbackHost(host);
  const authToken = options?.authToken ?? process.env.PROOFLAB_MCP_TOKEN;
  const allowedOrigins = options?.allowedOrigins ?? [];

  if (!boundLoopback && !authToken) {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      `Refusing to bind ProofLab MCP Streamable HTTP server to non-loopback host "${host}" without an authentication token.`,
      {
        hint: 'Bind to 127.0.0.1 (default) or set authToken / PROOFLAB_MCP_TOKEN before binding to a network interface.',
      },
    );
  }

  const sharedEngine = options?.engine ?? createDefaultEngine();
  const sessions = new Map<string, SessionEntry>();

  const httpServer = http.createServer(async (req, res) => {
    try {
      // DNS-rebinding protection: validate Host header when bound to loopback
      if (boundLoopback && req.headers.host) {
        const headerHostname = extractHostHeaderHostname(req.headers.host);
        if (!headerHostname || !isStrictLoopbackHost(headerHostname)) {
          sendJson(res, 403, {
            error: {
              code: 'TARGET_BLOCKED_BY_POLICY',
              message: 'Rejected request with non-loopback Host header.',
            },
          });
          return;
        }
      }

      // DNS-rebinding protection: validate Origin header whenever present
      const originHeader = req.headers.origin;
      if (typeof originHeader === 'string') {
        if (!isOriginAllowed(originHeader, boundLoopback, allowedOrigins)) {
          sendJson(res, 403, {
            error: {
              code: 'TARGET_BLOCKED_BY_POLICY',
              message: `Origin "${originHeader}" is not allowed by ProofLab MCP server policy.`,
            },
          });
          return;
        }
      }

      const urlObj = new URL(req.url ?? '/', `http://${host}`);

      if (req.method === 'GET' && urlObj.pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          server: PROOFLAB_MCP_SERVER_INFO.name,
          version: PROOFLAB_MCP_SERVER_INFO.version,
          transport: 'streamable-http',
        });
        return;
      }

      if (urlObj.pathname !== endpointPath) {
        sendJson(res, 404, {
          error: {
            code: 'INVALID_INPUT',
            message: `Not found. MCP endpoint is available at ${endpointPath}.`,
          },
        });
        return;
      }

      // Bearer token enforcement whenever configured (mandatory for non-loopback)
      if (authToken) {
        const authHeader = req.headers.authorization ?? '';
        const provided = authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length)
          : '';
        if (!provided || !timingSafeTokenMatch(authToken, provided)) {
          res.setHeader('WWW-Authenticate', 'Bearer');
          sendJson(res, 401, {
            error: {
              code: 'TARGET_BLOCKED_BY_POLICY',
              message: 'Valid Bearer authentication token required.',
            },
          });
          return;
        }
      }

      const rawSessionId = req.headers['mcp-session-id'];
      const sessionId =
        typeof rawSessionId === 'string' && rawSessionId.trim().length > 0
          ? rawSessionId.trim()
          : undefined;

      if (req.method === 'POST') {
        let parsedBody: unknown;
        try {
          parsedBody = await readJsonBody(req);
        } catch (parseErr: unknown) {
          sendJson(res, 400, {
            jsonrpc: '2.0',
            error: {
              code: -32700,
              message:
                parseErr instanceof Error
                  ? `Invalid JSON payload: ${parseErr.message}`
                  : 'Invalid JSON payload.',
            },
            id: null,
          });
          return;
        }

        if (sessionId) {
          const existing = sessions.get(sessionId);
          if (!existing) {
            sendJson(res, 404, {
              jsonrpc: '2.0',
              error: {
                code: -32001,
                message: 'Session not found.',
              },
              id: null,
            });
            return;
          }
          await existing.transport.handleRequest(req, res, parsedBody);
          return;
        }

        if (isInitializeRequest(parsedBody)) {
          const server = createProofLabMcpServer(sharedEngine);
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => crypto.randomUUID(),
            enableJsonResponse: true,
            onsessioninitialized: (sid) => {
              sessions.set(sid, { server, transport });
            },
            onsessionclosed: (sid) => {
              sessions.delete(sid);
            },
          });

          transport.onclose = () => {
            if (transport.sessionId) {
              sessions.delete(transport.sessionId);
            }
          };

          await server.connect(transport);
          await transport.handleRequest(req, res, parsedBody);
          return;
        }

        sendJson(res, 400, {
          jsonrpc: '2.0',
          error: {
            code: -32000,
            message: 'Bad Request: Missing Mcp-Session-Id for non-initialize request.',
          },
          id: null,
        });
        return;
      }

      if (req.method === 'GET' || req.method === 'DELETE') {
        if (!sessionId) {
          sendJson(res, 400, {
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Bad Request: Missing Mcp-Session-Id header.',
            },
            id: null,
          });
          return;
        }
        const existing = sessions.get(sessionId);
        if (!existing) {
          sendJson(res, 404, {
            jsonrpc: '2.0',
            error: {
              code: -32001,
              message: 'Session not found.',
            },
            id: null,
          });
          return;
        }
        await existing.transport.handleRequest(req, res);
        return;
      }

      res.setHeader('Allow', 'GET, POST, DELETE');
      sendJson(res, 405, {
        error: {
          code: 'INVALID_INPUT',
          message: `Method ${req.method ?? 'UNKNOWN'} not allowed.`,
        },
      });
    } catch (err: unknown) {
      process.stderr.write(
        `[prooflab-mcp] HTTP error: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      sendJson(res, 500, {
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal MCP server error.',
        },
        id: null,
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const address = httpServer.address() as AddressInfo;
  const actualPort = address.port;
  const hostForUrl = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  const url = `http://${hostForUrl}:${actualPort}${endpointPath}`;

  process.stderr.write(`[prooflab-mcp] Streamable HTTP server listening at ${url}\n`);

  return {
    url,
    host,
    port: actualPort,
    path: endpointPath,
    async close() {
      const closingSessions = Array.from(sessions.values()).map(async ({ server, transport }) => {
        try {
          await transport.close();
        } catch {
          // ignore close errors
        }
        try {
          await server.close();
        } catch {
          // ignore close errors
        }
      });
      sessions.clear();
      await Promise.all(closingSessions);

      await new Promise<void>((resolve, reject) => {
        httpServer.closeAllConnections?.();
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}
