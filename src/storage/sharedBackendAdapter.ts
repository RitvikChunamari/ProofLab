import type { ExperimentSession } from '../domain/types';

export interface SharedBackendConfig {
  endpointUrl?: string | null;
}

export interface SharedSubmissionPayload {
  schemaVersion: 1;
  studyId: string;
  sessionId: string;
  presentationOrder: 'AB' | 'BA';
  variantA: {
    status: string;
    elapsedMs: number;
    incorrectClickCount: number;
    testedFirst: boolean;
  };
  variantB: {
    status: string;
    elapsedMs: number;
    incorrectClickCount: number;
    testedFirst: boolean;
  };
}

export type SharedSubmissionResult =
  | { submitted: false; mode: 'local_only'; reason: string }
  | { submitted: true; mode: 'shared_endpoint'; statusCode: number }
  | { submitted: false; mode: 'shared_endpoint_error'; reason: string };

type EndpointValidation =
  | { kind: 'unset' }
  | { kind: 'valid'; url: URL }
  | { kind: 'invalid'; reason: string };

function validateEndpointUrl(endpointUrl?: string | null): EndpointValidation {
  if (endpointUrl == null) {
    return { kind: 'unset' };
  }

  const trimmed = endpointUrl.trim();
  if (trimmed.length === 0) {
    return { kind: 'unset' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      kind: 'invalid',
      reason: 'Shared endpoint URL is not a valid absolute URL.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      kind: 'invalid',
      reason:
        'Shared endpoint URL must not contain embedded credentials or secrets.',
    };
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (!isHttps && !isLocalHttp) {
    return {
      kind: 'invalid',
      reason:
        'Shared endpoint URL must use https: (or http://localhost / http://127.0.0.1 for local development).',
    };
  }

  return { kind: 'valid', url: parsed };
}

function buildDeidentifiedPayload(
  session: ExperimentSession
): SharedSubmissionPayload {
  return {
    schemaVersion: 1,
    studyId: session.studyId,
    sessionId: session.sessionId,
    presentationOrder: session.presentationOrder,
    variantA: {
      status: session.variantA.status,
      elapsedMs: session.variantA.elapsedMs,
      incorrectClickCount: session.variantA.incorrectClickCount,
      testedFirst: session.variantA.testedFirst,
    },
    variantB: {
      status: session.variantB.status,
      elapsedMs: session.variantB.elapsedMs,
      incorrectClickCount: session.variantB.incorrectClickCount,
      testedFirst: session.variantB.testedFirst,
    },
  };
}

export function getSharedCollectionStatus(endpointUrl?: string | null): {
  configured: boolean;
  endpointOrigin: string | null;
  summary: string;
} {
  const validation = validateEndpointUrl(endpointUrl);

  if (validation.kind === 'unset') {
    return {
      configured: false,
      endpointOrigin: null,
      summary:
        'Local-only mode: all experiment telemetry stays in this browser.',
    };
  }

  if (validation.kind === 'invalid') {
    return {
      configured: false,
      endpointOrigin: null,
      summary: `Shared collection disabled: ${validation.reason}`,
    };
  }

  return {
    configured: true,
    endpointOrigin: validation.url.origin,
    summary: `Optional de-identified metric submission enabled for ${validation.url.origin}.`,
  };
}

export async function submitSessionToSharedBackend(
  session: ExperimentSession,
  config?: SharedBackendConfig,
  fetchImpl?: typeof fetch
): Promise<SharedSubmissionResult> {
  const validation = validateEndpointUrl(config?.endpointUrl);

  if (validation.kind === 'unset') {
    return {
      submitted: false,
      mode: 'local_only',
      reason:
        'No shared collection endpoint configured; session remains local to this browser.',
    };
  }

  if (validation.kind === 'invalid') {
    return {
      submitted: false,
      mode: 'shared_endpoint_error',
      reason: validation.reason,
    };
  }

  const fetcher =
    fetchImpl ??
    (typeof globalThis.fetch === 'function'
      ? globalThis.fetch.bind(globalThis)
      : undefined);

  if (!fetcher) {
    return {
      submitted: false,
      mode: 'shared_endpoint_error',
      reason: 'Fetch API is unavailable in this environment.',
    };
  }

  const payload = buildDeidentifiedPayload(session);

  try {
    const response = await fetcher(validation.url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'omit',
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const statusDetail = response.statusText
        ? ` (${response.statusText})`
        : '';
      return {
        submitted: false,
        mode: 'shared_endpoint_error',
        reason: `Shared endpoint returned HTTP ${response.status}${statusDetail}.`,
      };
    }

    return {
      submitted: true,
      mode: 'shared_endpoint',
      statusCode: response.status,
    };
  } catch (error) {
    const detail =
      error instanceof Error && error.message
        ? error.message
        : 'Network request failed';
    return {
      submitted: false,
      mode: 'shared_endpoint_error',
      reason: `Shared endpoint unreachable: ${detail}.`,
    };
  }
}
