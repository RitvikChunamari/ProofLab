import path from 'node:path';
import { ProofLabError, type TaskScenario } from '../types/audit.js';

export interface ResolvedSecurityPolicy {
  projectRoot: string;
  allowedOrigins: string[];
  allowMutations: boolean;
  maxRunDurationMs: number;
  maxRoutes: number;
  maxStepsPerScenario: number;
  maxScreenshots: number;
}

export const DEFAULT_EXECUTION_LIMITS = {
  maxRunDurationMs: 120_000,
  maxRoutes: 12,
  maxStepsPerScenario: 25,
  maxScreenshots: 20,
} as const;

const LOOPBACK_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  '0.0.0.0',
]);

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return LOOPBACK_HOSTS.has(normalized) || normalized.endsWith('.localhost');
}

export function assertPathInsideRoot(
  candidatePath: string,
  rootDir: string,
): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(resolvedRoot, candidatePath);
  const relative = path.relative(resolvedRoot, resolvedCandidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new ProofLabError(
      'PATH_OUTSIDE_WORKSPACE',
      `Path "${candidatePath}" escapes approved project root "${resolvedRoot}".`,
      {
        hint: 'Keep inspected paths, static directories, and exported reports inside projectRoot.',
      },
    );
  }
  return resolvedCandidate;
}

export function validateTargetUrl(
  rawUrl: string,
  allowedOrigins: readonly string[] = [],
): { url: URL; isLoopback: boolean } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ProofLabError(
      'INVALID_INPUT',
      `Target URL "${rawUrl}" is not a valid absolute HTTP(S) URL.`,
      { hint: 'Pass a full URL such as http://127.0.0.1:5173 or http://localhost:3000.' },
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      `Protocol "${parsed.protocol}" is blocked. Only http: and https: browser targets are permitted.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      'Target URL must not contain embedded username/password credentials.',
    );
  }

  const loopback = isLoopbackHostname(parsed.hostname);
  if (loopback) {
    return { url: parsed, isLoopback: true };
  }

  const normalizedAllowed = new Set(
    allowedOrigins
      .map((origin) => {
        try {
          return new URL(origin).origin;
        } catch {
          return origin.trim().replace(/\/+$/, '');
        }
      })
      .filter(Boolean),
  );

  if (!normalizedAllowed.has(parsed.origin)) {
    throw new ProofLabError(
      'TARGET_BLOCKED_BY_POLICY',
      `Non-loopback target origin "${parsed.origin}" is blocked by default security policy.`,
      {
        hint: `Add "${parsed.origin}" to .prooflab/config.json under "allowedOrigins" only if you own and authorize testing that target.`,
        details: { blockedOrigin: parsed.origin },
      },
    );
  }

  return { url: parsed, isLoopback: false };
}

const DESTRUCTIVE_SELECTOR_PATTERN =
  /delete|remove|destroy|drop|purge|reset-prod|checkout|pay|charge|purchase|transfer|unsubscribe|cancel-subscription/i;

export function assertScenariosRespectMutationPolicy(
  targetUrl: string,
  scenarios: readonly TaskScenario[],
  policy: ResolvedSecurityPolicy,
): void {
  const { isLoopback, url } = validateTargetUrl(
    targetUrl,
    policy.allowedOrigins,
  );
  if (isLoopback || policy.allowMutations) {
    return;
  }

  for (const scenario of scenarios) {
    for (const [idx, step] of scenario.steps.entries()) {
      const explicitMutating = 'mutating' in step && step.mutating === true;
      const selectorMutating =
        'selector' in step &&
        typeof step.selector === 'string' &&
        (step.action === 'click' || step.action === 'fill') &&
        DESTRUCTIVE_SELECTOR_PATTERN.test(step.selector);

      if (explicitMutating || selectorMutating) {
        throw new ProofLabError(
          'MUTATION_BLOCKED_BY_POLICY',
          `Blocked potentially mutating step #${idx + 1} (${step.action}) against non-loopback target "${url.origin}".`,
          {
            hint: 'Run against a local development server, or explicitly opt in with allowMutations: true on an approved staging origin.',
            details: {
              scenarioId: scenario.id,
              stepIndex: idx,
              origin: url.origin,
            },
          },
        );
      }
    }
  }
}

export function createSecurityPolicy(options: {
  projectRoot: string;
  allowedOrigins?: string[];
  allowMutations?: boolean;
  maxRunDurationMs?: number;
  maxRoutes?: number;
  maxStepsPerScenario?: number;
  maxScreenshots?: number;
}): ResolvedSecurityPolicy {
  return {
    projectRoot: path.resolve(options.projectRoot),
    allowedOrigins: options.allowedOrigins ?? [],
    allowMutations: options.allowMutations ?? false,
    maxRunDurationMs: Math.min(
      options.maxRunDurationMs ?? DEFAULT_EXECUTION_LIMITS.maxRunDurationMs,
      300_000,
    ),
    maxRoutes: Math.min(
      options.maxRoutes ?? DEFAULT_EXECUTION_LIMITS.maxRoutes,
      20,
    ),
    maxStepsPerScenario: Math.min(
      options.maxStepsPerScenario ??
        DEFAULT_EXECUTION_LIMITS.maxStepsPerScenario,
      50,
    ),
    maxScreenshots: Math.min(
      options.maxScreenshots ?? DEFAULT_EXECUTION_LIMITS.maxScreenshots,
      40,
    ),
  };
}
