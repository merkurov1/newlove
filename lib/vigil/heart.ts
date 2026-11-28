/**
 * The Vigil is one Temple heart.
 *
 * Every entry point — the Temple home heart, `/vigil`, and the Telegram Mini
 * App — reads and mutates this single canonical row. There are no per-group,
 * per-chat or per-entry hearts or counters. Legacy `vigil_hearts` rows are
 * retained for data compatibility but are never targeted by a claim.
 */
export const VIGIL_CANONICAL_HEART_ID = 1;

/** True only for the one canonical heart id. */
export function isCanonicalVigilHeartId(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value === VIGIL_CANONICAL_HEART_ID
  );
}
