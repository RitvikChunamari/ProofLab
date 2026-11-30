import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { ProofLabError } from '@prooflab/core';

export interface EphemeralStaticServer {
  origin: string;
  close: () => Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function hasTraversalSegment(rawPath: string): boolean {
  if (rawPath.includes('\0') || rawPath.includes('\\')) {
    return true;
  }
  const segments = rawPath.split('/');
  return segments.some((seg) => seg === '..');
}

function isInsideRoot(candidate: string, root: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export async function startEphemeralStaticServer(
  rootDir: string,
): Promise<EphemeralStaticServer> {
  const resolvedRoot = path.resolve(rootDir);
  let realRoot: string;
  try {
    const stat = await fs.stat(resolvedRoot);
    if (!stat.isDirectory()) {
      throw new ProofLabError(
        'INVALID_INPUT',
        `staticDir "${rootDir}" is not a directory.`,
      );
    }
    realRoot = await fs.realpath(resolvedRoot);
  } catch (err) {
    if (err instanceof ProofLabError) {
      throw err;
    }
    throw new ProofLabError(
      'INVALID_INPUT',
      `staticDir "${rootDir}" does not exist or is not accessible.`,
      {
        hint: 'Provide an existing directory containing index.html inside projectRoot.',
      },
    );
  }

  const server = http.createServer((req, res) => {
    void (async () => {
      const method = req.method ?? 'GET';
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, {
          Allow: 'GET, HEAD',
          'Content-Type': 'text/plain; charset=utf-8',
        });
        res.end('Method Not Allowed');
        return;
      }

      const rawUrl = req.url ?? '/';
      const queryIdx = rawUrl.indexOf('?');
      const rawPathOnly = queryIdx >= 0 ? rawUrl.slice(0, queryIdx) : rawUrl;

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawPathOnly);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      if (hasTraversalSegment(rawPathOnly) || hasTraversalSegment(decodedPath)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const strippedPath = decodedPath.replace(/^\/+/, '');
      let candidatePath = path.resolve(
        realRoot,
        strippedPath === '' ? 'index.html' : strippedPath,
      );

      if (!isInsideRoot(candidatePath, realRoot)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      try {
        let stat = await fs.stat(candidatePath);
        if (stat.isDirectory()) {
          candidatePath = path.join(candidatePath, 'index.html');
          stat = await fs.stat(candidatePath);
        }

        const realFilePath = await fs.realpath(candidatePath);
        if (!isInsideRoot(realFilePath, realRoot)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        const ext = path.extname(realFilePath).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
        const body = method === 'HEAD' ? null : await fs.readFile(realFilePath);

        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': String(stat.size),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        if (body !== null) {
          res.end(body);
        } else {
          res.end();
        }
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'ENOENT' || code === 'ENOTDIR') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo | null;
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new ProofLabError(
      'ADAPTER_ERROR',
      'Failed to bind ephemeral static server on 127.0.0.1.',
    );
  }

  let closed = false;
  return {
    origin: `http://127.0.0.1:${addr.port}`,
    close: async () => {
      if (closed) return;
      closed = true;
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
