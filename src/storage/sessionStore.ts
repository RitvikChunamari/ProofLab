import { VESPERA_STUDY } from '../domain/studyDefinition';
import type {
  ExperimentSession,
  IncorrectClickEvent,
  InputMethod,
  ParticipantOpinion,
  StorageHealthStatus,
  VariantId,
  VariantRunResult,
} from '../domain/types';

export const PROOFLAB_STORAGE_KEY = 'prooflab.sessions.v1';

const PROOFLAB_QUARANTINE_KEY = `${PROOFLAB_STORAGE_KEY}.quarantine`;

export interface SessionStorageResult {
  sessions: ExperimentSession[];
  status: StorageHealthStatus;
}

export interface SessionStore {
  readSessions(): SessionStorageResult;
  saveSession(session: ExperimentSession): SessionStorageResult;
  updateSessionOpinion(
    sessionId: string,
    opinion: ParticipantOpinion
  ): SessionStorageResult;
  clearAll(): SessionStorageResult;
  exportSessionsJson(sessions: readonly ExperimentSession[]): string;
}

type BrowserStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function resolveBrowserStorage(
  storage?: BrowserStorage | null
): BrowserStorage | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    return typeof window !== 'undefined' ? (window.localStorage ?? null) : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isInputMethod(value: unknown): value is InputMethod {
  return value === 'pointer' || value === 'keyboard';
}

function isValidIncorrectClickEvent(value: unknown): value is IncorrectClickEvent {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isNonEmptyString(value.id) &&
    isFiniteNonNegativeNumber(value.timestampOffsetMs) &&
    (value.category === 'decoy' || value.category === 'dead-surface') &&
    isNonEmptyString(value.targetId) &&
    typeof value.label === 'string' &&
    typeof value.reason === 'string' &&
    isInputMethod(value.inputMethod)
  );
}

function isValidVariantRunResult(
  value: unknown,
  expectedVariantId: VariantId
): value is VariantRunResult {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.variantId === expectedVariantId &&
    (value.blindedLabel === 'Interface 01' ||
      value.blindedLabel === 'Interface 02') &&
    typeof value.testedFirst === 'boolean' &&
    (value.status === 'completed' || value.status === 'abandoned') &&
    typeof value.succeeded === 'boolean' &&
    value.succeeded === (value.status === 'completed') &&
    isFiniteNonNegativeNumber(value.elapsedMs) &&
    (value.completionInputMethod === null ||
      isInputMethod(value.completionInputMethod)) &&
    Array.isArray(value.incorrectClicks) &&
    value.incorrectClicks.every(isValidIncorrectClickEvent) &&
    isFiniteNonNegativeNumber(value.incorrectClickCount) &&
    Number.isInteger(value.incorrectClickCount) &&
    value.incorrectClickCount === value.incorrectClicks.length &&
    isNonEmptyString(value.startedAtIso) &&
    isNonEmptyString(value.endedAtIso)
  );
}

function isValidParticipantOpinion(value: unknown): value is ParticipantOpinion {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.preferredInterface === 'Interface 01' ||
      value.preferredInterface === 'Interface 02' ||
      value.preferredInterface === 'no_preference') &&
    typeof value.comment === 'string' &&
    isNonEmptyString(value.recordedAtIso)
  );
}

function isValidExperimentSession(value: unknown): value is ExperimentSession {
  if (!isRecord(value)) {
    return false;
  }
  if (
    value.participantOpinion !== undefined &&
    !isValidParticipantOpinion(value.participantOpinion)
  ) {
    return false;
  }
  return (
    value.schemaVersion === 1 &&
    isNonEmptyString(value.sessionId) &&
    isNonEmptyString(value.studyId) &&
    (value.presentationOrder === 'AB' || value.presentationOrder === 'BA') &&
    isNonEmptyString(value.createdAtIso) &&
    isValidVariantRunResult(value.variantA, 'A') &&
    isValidVariantRunResult(value.variantB, 'B') &&
    value.variantA.testedFirst !== value.variantB.testedFirst &&
    value.variantA.blindedLabel !== value.variantB.blindedLabel
  );
}

function quarantineCorruptedPayload(
  storage: BrowserStorage,
  rawPayload: string
): void {
  try {
    storage.setItem(PROOFLAB_QUARANTINE_KEY, rawPayload);
  } catch {
    // Ignore quota or security errors when preserving quarantined bytes.
  }
  try {
    storage.removeItem(PROOFLAB_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors; in-memory recovery still succeeds cleanly.
  }
}

export function createBrowserSessionStore(
  storage?: BrowserStorage | null
): SessionStore {
  const resolvedStorage = resolveBrowserStorage(storage);
  let memorySessions: ExperimentSession[] = [];
  let memoryFallbackActive = resolvedStorage === null;
  let quarantinedCorruption = false;

  function readSessions(): SessionStorageResult {
    if (memoryFallbackActive || !resolvedStorage) {
      return {
        sessions: [...memorySessions],
        status: 'memory_fallback',
      };
    }

    let raw: string | null;
    try {
      raw = resolvedStorage.getItem(PROOFLAB_STORAGE_KEY);
    } catch {
      memoryFallbackActive = true;
      return {
        sessions: [...memorySessions],
        status: 'memory_fallback',
      };
    }

    if (raw === null || raw.trim() === '') {
      return {
        sessions: [],
        status: quarantinedCorruption ? 'corrupted_recovered' : 'persistent_ok',
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      quarantineCorruptedPayload(resolvedStorage, raw);
      quarantinedCorruption = true;
      return {
        sessions: [],
        status: 'corrupted_recovered',
      };
    }

    if (!Array.isArray(parsed) || !parsed.every(isValidExperimentSession)) {
      quarantineCorruptedPayload(resolvedStorage, raw);
      quarantinedCorruption = true;
      return {
        sessions: [],
        status: 'corrupted_recovered',
      };
    }

    quarantinedCorruption = false;
    memorySessions = [...parsed];
    return {
      sessions: [...parsed],
      status: 'persistent_ok',
    };
  }

  function persistSessions(
    nextSessions: ExperimentSession[]
  ): SessionStorageResult {
    if (resolvedStorage) {
      try {
        resolvedStorage.setItem(
          PROOFLAB_STORAGE_KEY,
          JSON.stringify(nextSessions)
        );
        memoryFallbackActive = false;
        quarantinedCorruption = false;
        memorySessions = [...nextSessions];
        return {
          sessions: [...nextSessions],
          status: 'persistent_ok',
        };
      } catch {
        memoryFallbackActive = true;
        memorySessions = [...nextSessions];
        return {
          sessions: [...nextSessions],
          status: 'memory_fallback',
        };
      }
    }

    memoryFallbackActive = true;
    memorySessions = [...nextSessions];
    return {
      sessions: [...nextSessions],
      status: 'memory_fallback',
    };
  }

  function saveSession(session: ExperimentSession): SessionStorageResult {
    const current = readSessions().sessions;
    const existingIndex = current.findIndex(
      (item) => item.sessionId === session.sessionId
    );
    const nextSessions =
      existingIndex >= 0
        ? current.map((item, index) =>
            index === existingIndex ? session : item
          )
        : [...current, session];

    return persistSessions(nextSessions);
  }

  function updateSessionOpinion(
    sessionId: string,
    opinion: ParticipantOpinion
  ): SessionStorageResult {
    const currentResult = readSessions();
    const current = currentResult.sessions;
    const existingIndex = current.findIndex(
      (item) => item.sessionId === sessionId
    );
    if (existingIndex < 0) {
      return currentResult;
    }

    const sanitizedOpinion: ParticipantOpinion = {
      preferredInterface: opinion.preferredInterface,
      comment: opinion.comment.trim(),
      recordedAtIso: opinion.recordedAtIso,
    };

    const nextSessions = current.map((item, index) =>
      index === existingIndex
        ? { ...item, participantOpinion: sanitizedOpinion }
        : item
    );

    return persistSessions(nextSessions);
  }

  function clearAll(): SessionStorageResult {
    memorySessions = [];
    quarantinedCorruption = false;

    let storageAvailable = false;
    if (resolvedStorage) {
      try {
        resolvedStorage.removeItem(PROOFLAB_STORAGE_KEY);
        try {
          resolvedStorage.removeItem(PROOFLAB_QUARANTINE_KEY);
        } catch {
          // Ignore secondary quarantine cleanup error.
        }
        storageAvailable = true;
      } catch {
        storageAvailable = false;
      }
    }

    memoryFallbackActive = !storageAvailable;
    return {
      sessions: [],
      status: storageAvailable ? 'persistent_ok' : 'memory_fallback',
    };
  }

  function exportSessionsJson(sessions: readonly ExperimentSession[]): string {
    return JSON.stringify(
      {
        exportedAtIso: new Date().toISOString(),
        schemaVersion: 1,
        studyId: VESPERA_STUDY.studyId,
        methodologicalCaveat: VESPERA_STUDY.methodologicalCaveat,
        sessionCount: sessions.length,
        sessions,
      },
      null,
      2
    );
  }

  return {
    readSessions,
    saveSession,
    updateSessionOpinion,
    clearAll,
    exportSessionsJson,
  };
}
