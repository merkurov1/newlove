import { VIGIL_FLAME_WINDOW_MS } from '@/lib/vigil/flame';

/**
 * The Vigil ring is a read-only projection of the shared flame's remaining
 * window. It never owns a timer or a count of its own: the caller passes the
 * server-derived remaining milliseconds, so the arc reaches zero exactly when
 * the authoritative flame expires.
 *
 * Returns a bounded 0..1 fraction for the CSS conic-gradient. Invalid or
 * expired values resolve to 0 rather than a negative or partial ring.
 */
export function vigilRingProgress(
  remainingMs: number,
  windowMs: number = VIGIL_FLAME_WINDOW_MS
): number {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 0;
  if (!Number.isFinite(windowMs) || windowMs <= 0) return 0;

  return Math.max(0, Math.min(1, remainingMs / windowMs));
}
