import fs from 'node:fs/promises';
import http, { type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROOFLAB_V2_SCHEMA_VERSION,
  ProofLabError,
  assertPathInsideRoot,
  compareRuns,
  extractUnifiedFindings,
  getRunDirectory,
  inspectProject,
  listAuditRuns,
  type AuditRunResult,
  type RunComparison,
  type UnifiedFinding,
} from '@prooflab/core';
import { createDefaultCliEngine } from './engineFactory.js';

const STRICT_LOOPBACK_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '[::1]',
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SPA_ROUTES = new Set(['/', '/audits', '/results', '/presentation', '/click-test']);

export interface DashboardAuditsPayload {
  schemaVersion: typeof PROOFLAB_V2_SCHEMA_VERSION;
  projectName: string;
  projectRoot: string;
  runs: Array<{
    run: AuditRunResult;
    findings: UnifiedFinding[];
  }>;
  latestComparison?: RunComparison;
}

export interface DashboardServerOptions {
  projectRoot: string;
  distDir?: string;
  host?: string;
  port?: number;
}

export interface StartedDashboardServer {
  url: string;
  host: string;
  port: number;
  close: () => Promise<void>;
}

function isStrictLoopback(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return STRICT_LOOPBACK_HOSTS.has(normalized) || normalized.endsWith('.localhost');
}

function resolveDefaultDistDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', 'dist');
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
): void {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function parseSafeArtifactSegments(
  rawUrlPath: string,
): { runId: string; filename: string } | null {
  const prefix = '/api/prooflab/artifacts/';
  if (!rawUrlPath.startsWith(prefix)) return null;

  const rest = rawUrlPath.slice(prefix.length);
  const rawSegments = rest.split('/');
  if (rawSegments.length !== 2) return null;

  const [rawRunId, rawFilename] = rawSegments;
  if (!rawRunId || !rawFilename) return null;

  // Reject encoded path separators or dot-dot sequences before decoding
  const encodedTraversal = /%2e|%2f|%5c|%00/i;
  if (encodedTraversal.test(rawRunId) || encodedTraversal.test(rawFilename)) {
    return null;
  }

  let runId: string;
  let filename: string;
  try {
    runId = decodeURIComponent(rawRunId);
    filename = decodeURIComponent(rawFilename);
  } catch {
    return null;
  }

  if (
    runId.includes('..') ||
    filename.includes('..') ||
    runId.includes('/') ||
    runId.includes('\\') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    return null;
  }

  if (!/^[a-zA-Z0-9._-]+$/.test(runId) || runId === '.' || runId === '..') {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+\.png$/i.test(filename)) {
    return null;
  }

  return { runId, filename };
}

async function buildAuditsPayload(
  projectRoot: string,
): Promise<DashboardAuditsPayload> {
  const resolvedRoot = path.resolve(projectRoot);
  const runs = await listAuditRuns(resolvedRoot);
  const entries = runs.map((run) => ({
    run,
    findings: extractUnifiedFindings(run),
  }));

  let latestComparison: RunComparison | undefined;
  if (runs.length >= 2) {
    const newest = runs[0];
    const matchingBaseline = runs
      .slice(1)
      .find((candidate) => candidate.specId === newest.specId);
    if (matchingBaseline) {
      latestComparison = compareRuns(matchingBaseline, newest);
    }
  }

  let projectName = runs[0]?.target.projectName;
  if (!projectName) {
    try {
      const inspection = await inspectProject({
        projectRoot: resolvedRoot,
        probeServer: false,
      });
      projectName = inspection.projectName;
    } catch {
      projectName = path.basename(resolvedRoot) || 'project';
    }
  }

  return {
    schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
    projectName,
    projectRoot: resolvedRoot,
    runs: entries,
    ...(latestComparison ? { latestComparison } : {}),
  };
}

/**
 * Starts ProofLab's localhost-only dashboard server serving built `dist/` static assets
 * plus `/api/prooflab/audits` and path-jailed `/api/prooflab/artifacts/:runId/:filename`.
 */
export async function startDashboardServer(
  options: DashboardServerOptions,
): Promise<StartedDashboardServer> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4180;
  const projectRoot = path.resolve(options.projectRoot);
  const distDir = path.resolve(options.distDir ?? resolveDefaultDistDir());

  if (!isStrictLoopback(host)) {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      `ProofLab dashboard server is localhost-only and refused non-loopback host "${host}".`,
      { hint: 'Use --host 127.0.0.1 (default).' },
    );
  }

  const httpServer = http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const rawUrl = req.url ?? '/';
      const rawPathOnly = rawUrl.split('?')[0] ?? '/';

      // 0. Live two-URL A/B audit endpoint (POST /api/prooflab/audit-ab)
      if (rawPathOnly === '/api/prooflab/audit-ab') {
        if (method !== 'POST') {
          res.setHeader('Allow', 'POST');
          sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
          return;
        }
        const chunks: Buffer[] = [];
        let byteLen = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          byteLen += buf.byteLength;
          if (byteLen > 16_384) {
            sendJson(res, 413, { error: 'Request payload too large.' });
            return;
          }
          chunks.push(buf);
        }
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Request body must be valid JSON.' });
          return;
        }

        const urlA = typeof body.urlA === 'string' ? body.urlA.trim() : '';
        const urlB = typeof body.urlB === 'string' ? body.urlB.trim() : '';
        if (!urlA || !urlB) {
          sendJson(res, 400, {
            error: 'Please enter both Version A URL and Version B URL.',
          });
          return;
        }

        const engine = createDefaultCliEngine();
        try {
          const result = await engine.compareAbUrls({
            projectRoot,
            urlA,
            urlB,
            labelA:
              typeof body.labelA === 'string' && body.labelA.trim()
                ? body.labelA.trim()
                : 'Version A',
            labelB:
              typeof body.labelB === 'string' && body.labelB.trim()
                ? body.labelB.trim()
                : 'Version B',
            userGoal:
              typeof body.userGoal === 'string' && body.userGoal.trim()
                ? body.userGoal.trim()
                : undefined,
          });
          const toArtifactUrl = (runId: string, artifactPath?: string): string | undefined => {
            if (!artifactPath) return undefined;
            const filename = path.basename(artifactPath);
            if (!/^[a-zA-Z0-9._-]+\.png$/i.test(filename)) return undefined;
            return `/api/prooflab/artifacts/${encodeURIComponent(runId)}/${encodeURIComponent(filename)}`;
          };

          const toSiteSummary = (
            label: string,
            url: string,
            run: AuditRunResult,
            findings: UnifiedFinding[],
          ) => {
            const firstPerf = run.performanceMeasurements[0];
            const responseMs =
              firstPerf?.lcpMs ?? firstPerf?.domContentLoadedMs ?? run.durationMs;
            const pageBytes = firstPerf?.transferBytes ?? null;
            const a11yCount = run.accessibilityViolations.length;
            const uxCount = run.heuristicObservations.length;
            const caughtBeyondCount = findings.filter(
              (f) => f.caughtBeyondStaticScanners === true,
            ).length;
            const desktopArt = run.artifacts.find(
              (a) => a.kind === 'screenshot' && a.viewport.includes('desktop'),
            ) ?? run.artifacts.find((a) => a.kind === 'screenshot');
            const mobileArt = run.artifacts.find(
              (a) => a.kind === 'screenshot' && a.viewport.includes('mobile'),
            );
            const screenshotUrl = toArtifactUrl(run.runId, desktopArt?.path);
            const mobileScreenshotUrl = toArtifactUrl(run.runId, mobileArt?.path);

            return {
              label,
              url,
              runId: run.runId,
              ...(screenshotUrl ? { screenshotUrl } : {}),
              ...(mobileScreenshotUrl ? { mobileScreenshotUrl } : {}),
              responseMs: typeof responseMs === 'number' ? Math.round(responseMs) : null,
              pageBytes: typeof pageBytes === 'number' ? Math.round(pageBytes) : null,
              accessibilityIssueCount: a11yCount,
              uxIssueCount: uxCount,
              caughtBeyondStaticScannersCount: caughtBeyondCount,
              totalIssueCount: findings.length,
              highlights: [
                `${run.target.viewports.length} viewports checked (Desktop + Mobile)`,
                `${a11yCount} WCAG 2.2 AA accessibility ${a11yCount === 1 ? 'issue' : 'issues'}`,
                `${uxCount} interactive & mobile ${uxCount === 1 ? 'issue' : 'issues'}${caughtBeyondCount > 0 ? ` (${caughtBeyondCount} caught beyond Lighthouse/Axe)` : ''}`,
              ],
              findings: findings.map((f) => ({
                id: f.id,
                ruleId: f.ruleId,
                severity: f.severity,
                category:
                  f.bucket === 'accessibility_rule_violations'
                    ? 'accessibility'
                    : f.bucket === 'performance_measurements'
                      ? 'performance'
                      : f.ruleId.includes('overflow') || f.ruleId.includes('tap')
                        ? 'mobile'
                        : 'clarity',
                title: f.title,
                whyItMatters: f.userImpact,
                howToFix: f.suggestedFix,
                detail: [f.evidence.viewport, f.evidence.selector, f.evidence.measuredValue]
                  .filter(Boolean)
                  .join(' · ') || undefined,
                viewport: f.evidence.viewport,
                ...(f.evidence.selector ? { selector: f.evidence.selector } : {}),
                ...(f.evidence.boundingBox ? { boundingBox: f.evidence.boundingBox } : {}),
                ...(f.sourceLocation ? { sourceLocation: f.sourceLocation } : {}),
                ...(f.wcagCriterion ? { wcagCriterion: f.wcagCriterion } : {}),
                ...(f.codeFix ? { codeFix: f.codeFix } : {}),
                ...(f.caughtBeyondStaticScanners !== undefined
                  ? { caughtBeyondStaticScanners: f.caughtBeyondStaticScanners }
                  : {}),
              })),
            };
          };

          const siteA = toSiteSummary(
            result.labelA,
            result.urlA,
            result.runA,
            result.findingsA,
          );
          const siteB = toSiteSummary(
            result.labelB,
            result.urlB,
            result.runB,
            result.findingsB,
          );
          const verdict =
            siteB.totalIssueCount < siteA.totalIssueCount
              ? 'B_FEWER_ISSUES'
              : siteA.totalIssueCount < siteB.totalIssueCount
                ? 'A_FEWER_ISSUES'
                : 'TIED';
          const verdictHeadline =
            verdict === 'B_FEWER_ISSUES'
              ? `${siteB.label} has fewer issues (${siteB.totalIssueCount} vs. ${siteA.totalIssueCount})`
              : verdict === 'A_FEWER_ISSUES'
                ? `${siteA.label} has fewer issues (${siteA.totalIssueCount} vs. ${siteB.totalIssueCount})`
                : `Both versions have the same issue count (${siteA.totalIssueCount} each)`;

          sendJson(res, 200, {
            schemaVersion: PROOFLAB_V2_SCHEMA_VERSION,
            auditMode: 'local-playwright',
            auditModeLabel: 'Full Real-Browser Audit (Playwright + Axe WCAG 2.2 AA)',
            comparedAtIso: new Date().toISOString(),
            userGoal:
              typeof body.userGoal === 'string' && body.userGoal.trim()
                ? body.userGoal.trim()
                : undefined,
            verdict,
            verdictHeadline,
            verdictSummary: result.comparison.summary,
            epistemicNote:
              'Automated real-browser checks catch real bugs and layout issues, but do not replace human usability testing.',
            ...(result.comparison.a11yTreeDiff
              ? { a11yTreeDiff: result.comparison.a11yTreeDiff }
              : {}),
            siteA,
            siteB,
            ...result,
          });
        } catch (err: unknown) {
          const statusCode =
            err instanceof ProofLabError &&
            (err.code === 'INVALID_INPUT' || err.code === 'TARGET_BLOCKED_BY_POLICY')
              ? 400
              : 502;
          sendJson(res, statusCode, {
            error: err instanceof Error ? err.message : String(err),
            hint: err instanceof ProofLabError ? err.hint : undefined,
          });
        } finally {
          await engine.adapters.disposeAll();
        }
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      // 1. Audits API
      if (rawPathOnly === '/api/prooflab/audits') {
        const payload = await buildAuditsPayload(projectRoot);
        sendJson(res, 200, payload);
        return;
      }

      // 2. Path-jailed PNG artifact API
      if (rawPathOnly.startsWith('/api/prooflab/artifacts/')) {
        const parsed = parseSafeArtifactSegments(rawPathOnly);
        if (!parsed) {
          sendJson(res, 400, {
            error: {
              code: 'PATH_OUTSIDE_WORKSPACE',
              message: 'Invalid or unsafe artifact path.',
            },
          });
          return;
        }

        let runDir: string;
        let candidateFile: string;
        try {
          runDir = getRunDirectory(projectRoot, parsed.runId);
          candidateFile = assertPathInsideRoot(parsed.filename, runDir);
        } catch {
          sendJson(res, 403, {
            error: {
              code: 'PATH_OUTSIDE_WORKSPACE',
              message: 'Artifact path escapes run directory.',
            },
          });
          return;
        }

        try {
          const [realRunDir, realFile] = await Promise.all([
            fs.realpath(runDir),
            fs.realpath(candidateFile),
          ]);
          const rel = path.relative(realRunDir, realFile);
          if (rel.startsWith('..') || path.isAbsolute(rel)) {
            sendJson(res, 403, {
              error: {
                code: 'PATH_OUTSIDE_WORKSPACE',
                message: 'Symlink artifact escapes run directory.',
              },
            });
            return;
          }
          const stat = await fs.stat(realFile);
          if (!stat.isFile()) {
            sendJson(res, 404, { error: 'Artifact not found' });
            return;
          }
          const bytes = await fs.readFile(realFile);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Content-Length', String(bytes.byteLength));
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (method === 'HEAD') {
            res.end();
          } else {
            res.end(bytes);
          }
          return;
        } catch {
          sendJson(res, 404, { error: 'Artifact not found' });
          return;
        }
      }

      // Reject unknown /api/* routes cleanly
      if (rawPathOnly.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API endpoint not found' });
        return;
      }

      // 3. Static asset serving & SPA fallback
      if (/%2e|%5c|%00/i.test(rawPathOnly) || rawPathOnly.includes('..')) {
        sendJson(res, 400, { error: 'Invalid path' });
        return;
      }

      const decodedPath = decodeURIComponent(rawPathOnly);
      const isKnownSpaRoute =
        SPA_ROUTES.has(decodedPath) || !path.extname(decodedPath);

      const serveIndexHtml = async () => {
        const indexPath = assertPathInsideRoot('index.html', distDir);
        try {
          const html = await fs.readFile(indexPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          if (method === 'HEAD') {
            res.end();
          } else {
            res.end(html);
          }
        } catch {
          sendJson(res, 503, {
            error:
              'ProofLab dashboard UI build (dist/index.html) not found. Run `npm run build` first.',
          });
        }
      };

      if (decodedPath === '/' || SPA_ROUTES.has(decodedPath)) {
        await serveIndexHtml();
        return;
      }

      const relAsset = decodedPath.replace(/^\/+/, '');
      let assetPath: string;
      try {
        assetPath = assertPathInsideRoot(relAsset, distDir);
      } catch {
        sendJson(res, 403, { error: 'Path escapes dist directory' });
        return;
      }

      try {
        const stat = await fs.stat(assetPath);
        if (stat.isFile()) {
          const ext = path.extname(assetPath).toLowerCase();
          const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
          const bytes = await fs.readFile(assetPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Length', String(bytes.byteLength));
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (method === 'HEAD') {
            res.end();
          } else {
            res.end(bytes);
          }
          return;
        }
      } catch {
        // fall through to SPA fallback if extensionless route
      }

      if (isKnownSpaRoute) {
        await serveIndexHtml();
        return;
      }

      sendJson(res, 404, { error: 'Asset not found' });
    } catch (err: unknown) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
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
  const url = `http://${hostForUrl}:${actualPort}`;

  return {
    url,
    host,
    port: actualPort,
    async close() {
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
