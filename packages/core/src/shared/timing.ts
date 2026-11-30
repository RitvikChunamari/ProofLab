/**
 * Pure timing and measurement-noise primitives shared across ProofLab v1 & v2.
 * Mirrors the 300ms equivalence floor established in src/domain/experimentEngine.ts
 * so repeated lab measurements never claim spurious improvements from minor jitter.
 */
export const PROOFLAB_TIMING_NOISE_FLOOR_MS = 300;
export const PROOFLAB_CLS_NOISE_FLOOR = 0.02;

export function formatElapsedSeconds(elapsedMs: number): string {
  const safe = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return `${(safe / 1000).toFixed(2)}s`;
}

export function classifyTimingDelta(
  baselineMs: number | null,
  candidateMs: number | null,
  noiseFloorMs = PROOFLAB_TIMING_NOISE_FLOOR_MS,
): {
  deltaMs: number | null;
  classification: 'improved' | 'regressed' | 'within_noise_floor' | 'unavailable';
} {
  if (
    baselineMs === null ||
    candidateMs === null ||
    !Number.isFinite(baselineMs) ||
    !Number.isFinite(candidateMs)
  ) {
    return { deltaMs: null, classification: 'unavailable' };
  }

  const deltaMs = Math.round((candidateMs - baselineMs) * 100) / 100;
  if (Math.abs(deltaMs) <= noiseFloorMs) {
    return { deltaMs, classification: 'within_noise_floor' };
  }
  return {
    deltaMs,
    classification: deltaMs < 0 ? 'improved' : 'regressed',
  };
}

export function classifyClsDelta(
  baselineCls: number | null,
  candidateCls: number | null,
  noiseFloor = PROOFLAB_CLS_NOISE_FLOOR,
): {
  delta: number | null;
  classification: 'improved' | 'regressed' | 'within_noise_floor' | 'unavailable';
} {
  if (
    baselineCls === null ||
    candidateCls === null ||
    !Number.isFinite(baselineCls) ||
    !Number.isFinite(candidateCls)
  ) {
    return { delta: null, classification: 'unavailable' };
  }
  const delta = Math.round((candidateCls - baselineCls) * 10000) / 10000;
  if (Math.abs(delta) <= noiseFloor) {
    return { delta, classification: 'within_noise_floor' };
  }
  return {
    delta,
    classification: delta < 0 ? 'improved' : 'regressed',
  };
}
