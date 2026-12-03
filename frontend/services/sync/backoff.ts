export const SYNC_BACKOFF_DELAYS_MS = [5_000, 15_000, 45_000, 120_000, 300_000] as const;

/**
 * Calcula la espera antes del siguiente reintento para errores de red o 5xx:
 * 5s, 15s, 45s, 2m, 5m.
 */
export function getBackoffDelayMs(retryCount: number): number {
  const index = Math.max(0, Math.min(retryCount - 1, SYNC_BACKOFF_DELAYS_MS.length - 1));
  return SYNC_BACKOFF_DELAYS_MS[index] ?? 300_000;
}

export function computeNextRetryIso(retryCount: number, nowMs = Date.now()): string {
  return new Date(nowMs + getBackoffDelayMs(retryCount)).toISOString();
}
