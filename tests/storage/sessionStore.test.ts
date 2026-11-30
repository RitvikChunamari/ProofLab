import { afterEach, describe, expect, it, vi } from 'vitest';
import { VESPERA_STUDY } from '../../src/domain/studyDefinition';
import type { ExperimentSession } from '../../src/domain/types';
import {
  PROOFLAB_STORAGE_KEY,
  createBrowserSessionStore,
} from '../../src/storage/sessionStore';
import {
  getSharedCollectionStatus,
  submitSessionToSharedBackend,
  type SharedSubmissionPayload,
} from '../../src/storage/sharedBackendAdapter';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem(key: string): string | null {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    removeItem(key: string): void {
      map.delete(key);
    },
  };
}

function makeSession(
  sessionId = 'exp-001',
  presentationOrder: 'AB' | 'BA' = 'AB'
): ExperimentSession {
  return {
    schemaVersion: 1,
    sessionId,
    studyId: VESPERA_STUDY.studyId,
    presentationOrder,
    createdAtIso: '2026-11-15T10:00:00.000Z',
    variantA: {
      variantId: 'A',
      blindedLabel: presentationOrder === 'AB' ? 'Interface 01' : 'Interface 02',
      testedFirst: presentationOrder === 'AB',
      status: 'completed',
      succeeded: true,
      elapsedMs: 12400,
      completionInputMethod: 'pointer',
      incorrectClicks: [
        {
          id: 'err-1',
          timestampOffsetMs: 2400,
          category: 'decoy',
          targetId: 'poetic-ritual-cta',
          label: 'Initiate Ritual',
          reason: 'Poetic CTA label does not clarify purchase type or product',
          inputMethod: 'pointer',
        },
      ],
      incorrectClickCount: 1,
      startedAtIso: '2026-11-15T10:00:01.000Z',
      endedAtIso: '2026-11-15T10:00:13.400Z',
    },
    variantB: {
      variantId: 'B',
      blindedLabel: presentationOrder === 'AB' ? 'Interface 02' : 'Interface 01',
      testedFirst: presentationOrder === 'BA',
      status: 'completed',
      succeeded: true,
      elapsedMs: 3150,
      completionInputMethod: 'keyboard',
      incorrectClicks: [],
      incorrectClickCount: 0,
      startedAtIso: '2026-11-15T10:00:20.000Z',
      endedAtIso: '2026-11-15T10:00:23.150Z',
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sessionStore', () => {
  it('uses the canonical prooflab.sessions.v1 storage key', () => {
    expect(PROOFLAB_STORAGE_KEY).toBe('prooflab.sessions.v1');
  });

  it('returns empty persistent_ok when storage key is missing or empty', () => {
    const storage = makeMemoryStorage();
    const store = createBrowserSessionStore(storage);

    expect(store.readSessions()).toEqual({
      sessions: [],
      status: 'persistent_ok',
    });

    storage.setItem(PROOFLAB_STORAGE_KEY, '');
    expect(store.readSessions()).toEqual({
      sessions: [],
      status: 'persistent_ok',
    });
  });

  it('persists, appends, and replaces sessions by sessionId', () => {
    const storage = makeMemoryStorage();
    const store = createBrowserSessionStore(storage);
    const s1 = makeSession('exp-001', 'AB');
    const s2 = makeSession('exp-002', 'BA');

    const r1 = store.saveSession(s1);
    expect(r1).toEqual({ sessions: [s1], status: 'persistent_ok' });

    const r2 = store.saveSession(s2);
    expect(r2).toEqual({ sessions: [s1, s2], status: 'persistent_ok' });

    const updatedS1: ExperimentSession = {
      ...s1,
      variantA: {
        ...s1.variantA,
        status: 'abandoned',
        succeeded: false,
        completionInputMethod: null,
        elapsedMs: 9900,
        incorrectClicks: [
          ...s1.variantA.incorrectClicks,
          {
            id: 'err-2',
            timestampOffsetMs: 4100,
            category: 'dead-surface',
            targetId: 'roast-pill',
            label: 'Roast Level 02 badge',
            reason: 'Decorative metadata badge visually resembles an interactive filter chip',
            inputMethod: 'keyboard',
          },
        ],
        incorrectClickCount: 2,
      },
    };
    const r3 = store.saveSession(updatedS1);
    expect(r3).toEqual({ sessions: [updatedS1, s2], status: 'persistent_ok' });
    expect(store.readSessions()).toEqual({
      sessions: [updatedS1, s2],
      status: 'persistent_ok',
    });
  });

  it('recovers cleanly from corrupted JSON without throwing and quarantines unreadable payload', () => {
    const storage = makeMemoryStorage({
      [PROOFLAB_STORAGE_KEY]: '{corrupted-json',
    });
    const store = createBrowserSessionStore(storage);

    const result = store.readSessions();
    expect(result).toEqual({
      sessions: [],
      status: 'corrupted_recovered',
    });
    expect(storage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(`${PROOFLAB_STORAGE_KEY}.quarantine`)).toBe(
      '{corrupted-json'
    );

    // Repeated reads before clearAll/saveSession continue surfacing recovery status
    expect(store.readSessions()).toEqual({
      sessions: [],
      status: 'corrupted_recovered',
    });

    // Saving a fresh valid session returns to persistent_ok
    const fresh = makeSession('exp-fresh', 'AB');
    expect(store.saveSession(fresh)).toEqual({
      sessions: [fresh],
      status: 'persistent_ok',
    });
  });

  it('quarantines non-array JSON and entries failing strict schema validation', () => {
    const invalidPayloads: unknown[] = [
      { notAnArray: true },
      [{ ...makeSession('exp-bad-ver'), schemaVersion: 2 }],
      [{ ...makeSession('exp-bad-id'), sessionId: 42 }],
      [{ ...makeSession('exp-bad-order'), presentationOrder: 'XY' }],
      [
        (() => {
          const s = makeSession('exp-neg-ms');
          s.variantA.elapsedMs = -10;
          return s;
        })(),
      ],
      [
        (() => {
          const s = makeSession('exp-bad-status');
          (s.variantB as unknown as { status: string }).status = 'unknown';
          return s;
        })(),
      ],
      [
        (() => {
          const s = makeSession('exp-bad-clicks');
          (s.variantA as unknown as { incorrectClicks: string }).incorrectClicks =
            'not-an-array';
          return s;
        })(),
      ],
      [
        (() => {
          const s = makeSession('exp-bad-click-item');
          (s.variantA.incorrectClicks as unknown[]).push({
            id: 'x',
            timestampOffsetMs: -5,
            category: 'decoy',
            targetId: 'btn',
            label: 'Btn',
            reason: 'bad',
            inputMethod: 'pointer',
          });
          return s;
        })(),
      ],
    ];

    for (const payload of invalidPayloads) {
      const storage = makeMemoryStorage({
        [PROOFLAB_STORAGE_KEY]: JSON.stringify(payload),
      });
      const store = createBrowserSessionStore(storage);
      expect(store.readSessions()).toEqual({
        sessions: [],
        status: 'corrupted_recovered',
      });
      expect(storage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
    }
  });

  it('falls back to in-memory storage on QuotaExceededError and preserves sessions in tab', () => {
    const s0 = makeSession('exp-000', 'AB');
    const backing = makeMemoryStorage({
      [PROOFLAB_STORAGE_KEY]: JSON.stringify([s0]),
    });
    const quotaStorage = {
      getItem: (key: string) => backing.getItem(key),
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
      removeItem: (key: string) => backing.removeItem(key),
    };

    const store = createBrowserSessionStore(quotaStorage);
    const s1 = makeSession('exp-001', 'BA');
    const saved = store.saveSession(s1);

    expect(saved).toEqual({
      sessions: [s0, s1],
      status: 'memory_fallback',
    });

    // Subsequent reads in the same tab reflect in-memory fallback instead of stale storage
    expect(store.readSessions()).toEqual({
      sessions: [s0, s1],
      status: 'memory_fallback',
    });
  });

  it('handles SecurityError on window.localStorage access and null storage cleanly', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new DOMException('Access denied', 'SecurityError');
      },
    });

    const implicitStore = createBrowserSessionStore();
    expect(implicitStore.readSessions()).toEqual({
      sessions: [],
      status: 'memory_fallback',
    });

    const s1 = makeSession('exp-sec-1', 'AB');
    expect(implicitStore.saveSession(s1)).toEqual({
      sessions: [s1],
      status: 'memory_fallback',
    });
    expect(implicitStore.clearAll()).toEqual({
      sessions: [],
      status: 'memory_fallback',
    });

    const explicitNullStore = createBrowserSessionStore(null);
    expect(explicitNullStore.readSessions()).toEqual({
      sessions: [],
      status: 'memory_fallback',
    });
  });

  it('handles SecurityError on getItem/setItem/removeItem cleanly', () => {
    const blockedStorage = {
      getItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
      removeItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };
    const store = createBrowserSessionStore(blockedStorage);

    expect(store.readSessions()).toEqual({
      sessions: [],
      status: 'memory_fallback',
    });

    const s1 = makeSession('exp-blocked', 'AB');
    expect(store.saveSession(s1)).toEqual({
      sessions: [s1],
      status: 'memory_fallback',
    });

    expect(store.clearAll()).toEqual({
      sessions: [],
      status: 'memory_fallback',
    });
  });

  it('exports formatted JSON with study metadata and clears all stored sessions', () => {
    const storage = makeMemoryStorage();
    const store = createBrowserSessionStore(storage);
    const s1 = makeSession('exp-001', 'AB');
    const s2 = makeSession('exp-002', 'BA');

    store.saveSession(s1);
    store.saveSession(s2);

    const exportedRaw = store.exportSessionsJson([s1, s2]);
    const parsed = JSON.parse(exportedRaw) as {
      exportedAtIso: string;
      schemaVersion: number;
      studyId: string;
      methodologicalCaveat: string;
      sessionCount: number;
      sessions: ExperimentSession[];
    };

    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.studyId).toBe(VESPERA_STUDY.studyId);
    expect(parsed.methodologicalCaveat).toBe(VESPERA_STUDY.methodologicalCaveat);
    expect(parsed.sessionCount).toBe(2);
    expect(parsed.sessions).toEqual([s1, s2]);
    expect(Number.isNaN(Date.parse(parsed.exportedAtIso))).toBe(false);
    expect(exportedRaw).toContain('\n  ');

    const cleared = store.clearAll();
    expect(cleared).toEqual({
      sessions: [],
      status: 'persistent_ok',
    });
    expect(storage.getItem(PROOFLAB_STORAGE_KEY)).toBeNull();
    expect(store.readSessions()).toEqual({
      sessions: [],
      status: 'persistent_ok',
    });
  });

  it('saves and persists optional participantOpinion via updateSessionOpinion without altering objective telemetry', () => {
    const storage = makeMemoryStorage();
    const store = createBrowserSessionStore(storage);
    const s1 = makeSession('exp-opinion-1', 'AB');

    store.saveSession(s1);
    const updated = store.updateSessionOpinion('exp-opinion-1', {
      preferredInterface: 'Interface 02',
      comment: 'I clicked Initiate Ritual thinking it was checkout.',
      recordedAtIso: '2026-11-15T20:05:00.000Z',
    });

    expect(updated.status).toBe('persistent_ok');
    expect(updated.sessions[0]?.participantOpinion).toEqual({
      preferredInterface: 'Interface 02',
      comment: 'I clicked Initiate Ritual thinking it was checkout.',
      recordedAtIso: '2026-11-15T20:05:00.000Z',
    });
    expect(updated.sessions[0]?.variantA).toEqual(s1.variantA);
    expect(updated.sessions[0]?.variantB).toEqual(s1.variantB);

    const reloadedStore = createBrowserSessionStore(storage);
    const reloaded = reloadedStore.readSessions();
    expect(reloaded.status).toBe('persistent_ok');
    expect(reloaded.sessions[0]?.participantOpinion?.preferredInterface).toBe(
      'Interface 02'
    );
  });
});

describe('sharedBackendAdapter', () => {
  it('reports unconfigured local-only status when endpointUrl is unset or invalid', () => {
    expect(getSharedCollectionStatus()).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(getSharedCollectionStatus(null)).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(getSharedCollectionStatus('   ')).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(getSharedCollectionStatus('http://remote.example.com/ingest')).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(getSharedCollectionStatus('http://localhost.evil.com/ingest')).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(
      getSharedCollectionStatus('https://user:secret@telemetry.example.org/ingest')
    ).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
    expect(getSharedCollectionStatus('not-a-url')).toMatchObject({
      configured: false,
      endpointOrigin: null,
    });
  });

  it('accepts https:, http://localhost, and http://127.0.0.1 endpoints', () => {
    expect(
      getSharedCollectionStatus('https://telemetry.example.org/api/sessions')
    ).toMatchObject({
      configured: true,
      endpointOrigin: 'https://telemetry.example.org',
    });
    expect(
      getSharedCollectionStatus('http://localhost:8787/ingest')
    ).toMatchObject({
      configured: true,
      endpointOrigin: 'http://localhost:8787',
    });
    expect(
      getSharedCollectionStatus('http://127.0.0.1:8787/ingest')
    ).toMatchObject({
      configured: true,
      endpointOrigin: 'http://127.0.0.1:8787',
    });
  });

  it('never calls fetch and returns local_only when endpointUrl is unset', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const result = await submitSessionToSharedBackend(
      makeSession('exp-local'),
      undefined,
      fetchSpy
    );

    expect(result.submitted).toBe(false);
    expect(result.mode).toBe('local_only');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects insecure or malformed endpoints without calling fetch', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const result = await submitSessionToSharedBackend(
      makeSession('exp-insecure'),
      { endpointUrl: 'http://example.com/collect' },
      fetchSpy
    );

    expect(result.submitted).toBe(false);
    expect(result.mode).toBe('shared_endpoint_error');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('posts only minimal de-identified aggregate metrics without raw timestamps or PII', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true }), { status: 202 });
    });

    const session = makeSession('exp-share-1', 'BA');
    const result = await submitSessionToSharedBackend(
      session,
      { endpointUrl: 'https://metrics.example.org/v1/sessions' },
      fetchSpy
    );

    expect(result).toEqual({
      submitted: true,
      mode: 'shared_endpoint',
      statusCode: 202,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://metrics.example.org/v1/sessions');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('omit');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
    });

    const body = JSON.parse(String(init?.body)) as SharedSubmissionPayload &
      Record<string, unknown>;
    expect(body).toEqual({
      schemaVersion: 1,
      studyId: VESPERA_STUDY.studyId,
      sessionId: 'exp-share-1',
      presentationOrder: 'BA',
      variantA: {
        status: 'completed',
        elapsedMs: 12400,
        incorrectClickCount: 1,
        testedFirst: false,
      },
      variantB: {
        status: 'completed',
        elapsedMs: 3150,
        incorrectClickCount: 0,
        testedFirst: true,
      },
    });
    expect(body.createdAtIso).toBeUndefined();
    expect((body.variantA as Record<string, unknown>).startedAtIso).toBeUndefined();
    expect((body.variantA as Record<string, unknown>).endedAtIso).toBeUndefined();
    expect((body.variantA as Record<string, unknown>).incorrectClicks).toBeUndefined();
  });

  it('returns shared_endpoint_error on non-2xx responses and network failures without faking success', async () => {
    const httpErrorFetch = vi.fn<typeof fetch>(async () => {
      return new Response('Unavailable', {
        status: 503,
        statusText: 'Service Unavailable',
      });
    });

    const httpFailure = await submitSessionToSharedBackend(
      makeSession('exp-503'),
      { endpointUrl: 'http://localhost:8787/ingest' },
      httpErrorFetch
    );
    expect(httpFailure.submitted).toBe(false);
    expect(httpFailure.mode).toBe('shared_endpoint_error');

    const networkErrorFetch = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });

    const networkFailure = await submitSessionToSharedBackend(
      makeSession('exp-offline'),
      { endpointUrl: 'https://metrics.example.org/v1/sessions' },
      networkErrorFetch
    );
    expect(networkFailure.submitted).toBe(false);
    expect(networkFailure.mode).toBe('shared_endpoint_error');
  });
});
