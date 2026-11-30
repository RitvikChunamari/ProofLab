import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AuditRunResultSchema,
  ProofLabError,
  type AuditRunResult,
} from '../types/audit.js';
import { assertPathInsideRoot } from '../security/targetPolicy.js';

export function getRunsDirectory(projectRoot: string): string {
  return assertPathInsideRoot(path.join('.prooflab', 'runs'), projectRoot);
}

export function getRunDirectory(projectRoot: string, runId: string): string {
  const safeId = runId.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeId || safeId !== runId) {
    throw new ProofLabError(
      'INVALID_INPUT',
      `Invalid runId "${runId}". Only alphanumeric characters, ".", "_", and "-" are permitted.`,
    );
  }
  return assertPathInsideRoot(
    path.join('.prooflab', 'runs', safeId),
    projectRoot,
  );
}

export async function saveAuditRun(
  projectRoot: string,
  run: AuditRunResult,
): Promise<string> {
  const validated = AuditRunResultSchema.parse(run);
  const runDir = getRunDirectory(projectRoot, validated.runId);
  await fs.mkdir(runDir, { recursive: true });
  const runFile = path.join(runDir, 'run.json');
  await fs.writeFile(runFile, JSON.stringify(validated, null, 2), 'utf8');
  return runFile;
}

export async function loadAuditRun(
  projectRoot: string,
  runId: string,
): Promise<AuditRunResult> {
  const runDir = getRunDirectory(projectRoot, runId);
  const runFile = path.join(runDir, 'run.json');
  try {
    const raw = await fs.readFile(runFile, 'utf8');
    return AuditRunResultSchema.parse(JSON.parse(raw));
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT'
    ) {
      throw new ProofLabError(
        'RUN_NOT_FOUND',
        `Audit run "${runId}" was not found under .prooflab/runs/.`,
        { hint: 'Run an audit first via run_ux_audit or prooflab audit.' },
      );
    }
    throw new ProofLabError(
      'INVALID_INPUT',
      `Failed to parse audit run "${runId}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export async function listAuditRuns(
  projectRoot: string,
): Promise<AuditRunResult[]> {
  const runsDir = getRunsDirectory(projectRoot);
  let entries;
  try {
    entries = await fs.readdir(runsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const runs: AuditRunResult[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const run = await loadAuditRun(projectRoot, entry.name);
      runs.push(run);
    } catch {
      // skip incomplete or malformed run folders without crashing history listing
    }
  }

  return runs.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}
