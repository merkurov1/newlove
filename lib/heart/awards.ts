/**
 * Pure heart-award policy and fragment-selection helpers.
 *
 * Everything here is deterministic and has no database, auth or network
 * access. The transactional writer is `lib/heart/fragments.server.ts`; this
 * module exists so the limits and selection rules can be tested without a
 * database.
 */

import { HEART_FRAGMENT_TOTAL } from './constants';
import { createSeededRandom } from './prng';

export const HEART_AWARD_SOURCES = ['VIGIL_SPARK', 'CAST'] as const;
export type HeartAwardSource = (typeof HEART_AWARD_SOURCES)[number];

export const HEART_OWNER_TYPES = ['supabase', 'telegram', 'link'] as const;
export type HeartOwnerType = (typeof HEART_OWNER_TYPES)[number];

export const MAX_FRAGMENTS_PER_24H = 3;
export const HEART_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const CAST_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** One Cast completion requests two cells; the daily allowance may grant 0/1/2. */
export const CAST_FRAGMENTS_PER_EVENT = 2;
export const VIGIL_FRAGMENTS_PER_EVENT = 1;

export type HeartOwner = {
  type: HeartOwnerType;
  id: string;
  /** Verified Supabase profile id when known; null for a Telegram-only owner. */
  supabaseUserId?: string | null;
};

export type HeartAwardStatus =
  | 'awarded'
  | 'daily_limit'
  | 'cast_cooldown'
  | 'complete'
  | 'no_capacity';

export type HeartAwardPlan = {
  source: HeartAwardSource;
  requestedFragments: number;
  awardedFragments: number;
  status: HeartAwardStatus;
  dailyFragmentsBefore: number;
  dailyFragmentsAfter: number;
  fragmentsBefore: number;
  fragmentsAfter: number;
  completed: boolean;
};

export type HeartAwardPlanInput = {
  source: HeartAwardSource;
  dailyFragments: number;
  currentFragments: number;
  lastCastAtMs?: number | null;
  nowMs?: number;
};

function clampInteger(value: unknown, minimum: number, maximum: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(numeric)) return minimum;

  return Math.max(minimum, Math.min(maximum, Math.floor(numeric)));
}

export function isHeartAwardSource(value: unknown): value is HeartAwardSource {
  return (
    typeof value === 'string' &&
    HEART_AWARD_SOURCES.includes(value.trim().toUpperCase() as HeartAwardSource)
  );
}

export function normalizeHeartAwardSource(value: unknown): HeartAwardSource | null {
  if (typeof value !== 'string') return null;

  const normalized = value.trim().toUpperCase();

  return HEART_AWARD_SOURCES.includes(normalized as HeartAwardSource)
    ? (normalized as HeartAwardSource)
    : null;
}

export function normalizeHeartOwnerType(value: unknown): HeartOwnerType | null {
  if (typeof value !== 'string') return null;

  switch (value.trim().toLowerCase()) {
    case 'supabase':
    case 'user':
    case 'sb':
      return 'supabase';
    case 'telegram':
    case 'tg':
      return 'telegram';
    case 'link':
    case 'lnk':
      return 'link';
    default:
      return null;
  }
}

export function requestedFragmentsForSource(source: HeartAwardSource): number {
  return source === 'CAST' ? CAST_FRAGMENTS_PER_EVENT : VIGIL_FRAGMENTS_PER_EVENT;
}

/**
 * Applies the daily fragment allowance, Cast cooldown and 100-cell cap.
 *
 * The daily counter measures fragments, not events. A Cast requests two cells,
 * therefore with one cell left in the 24h allowance it awards one, and with
 * none left it awards zero. The 100-cell cap is applied before the daily
 * allowance so a completed heart never reports a negative remainder.
 */
export function computeHeartAwardPlan(input: HeartAwardPlanInput): HeartAwardPlan {
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const dailyBefore = clampInteger(input.dailyFragments, 0, MAX_FRAGMENTS_PER_24H);
  const fragmentsBefore = clampInteger(input.currentFragments, 0, HEART_FRAGMENT_TOTAL);
  const requested = requestedFragmentsForSource(input.source);
  const remainingDaily = Math.max(0, MAX_FRAGMENTS_PER_24H - dailyBefore);
  const remainingTotal = Math.max(0, HEART_FRAGMENT_TOTAL - fragmentsBefore);
  const lastCastAtMs =
    typeof input.lastCastAtMs === 'number' && Number.isFinite(input.lastCastAtMs)
      ? input.lastCastAtMs
      : null;

  let awarded = 0;
  let status: HeartAwardStatus = 'awarded';

  if (fragmentsBefore >= HEART_FRAGMENT_TOTAL) {
    status = 'complete';
  } else if (
    input.source === 'CAST' &&
    lastCastAtMs !== null &&
    lastCastAtMs > nowMs - CAST_COOLDOWN_MS
  ) {
    status = 'cast_cooldown';
  } else if (remainingDaily <= 0) {
    status = 'daily_limit';
  } else {
    awarded = Math.min(requested, remainingDaily, remainingTotal);
    status = awarded > 0 ? 'awarded' : 'no_capacity';
  }

  const fragmentsAfter = Math.min(HEART_FRAGMENT_TOTAL, fragmentsBefore + awarded);

  return {
    source: input.source,
    requestedFragments: requested,
    awardedFragments: awarded,
    status,
    dailyFragmentsBefore: dailyBefore,
    dailyFragmentsAfter: Math.min(MAX_FRAGMENTS_PER_24H, dailyBefore + awarded),
    fragmentsBefore,
    fragmentsAfter,
    completed: fragmentsAfter >= HEART_FRAGMENT_TOTAL,
  };
}

/**
 * Deterministic server-side order of all 100 cells for one event.
 *
 * The heart seed is already an HMAC of a server secret and the owner. Adding
 * source + event id gives every accepted event an independent, reproducible
 * order without ever using `Math.random` or a client value.
 */
export function buildFragmentCandidateOrder(
  seed: string,
  source: HeartAwardSource,
  eventId: string
): number[] {
  const indices = Array.from({ length: HEART_FRAGMENT_TOTAL }, (_, index) => index);

  return createSeededRandom(`${seed}::${source}::${eventId}::fragment-order`).shuffle(indices);
}

/**
 * Selects free cells in the supplied server order.
 *
 * For Cast, a candidate is rejected when it is already a Cast cell or when it
 * is adjacent to an existing Cast cell or an earlier Cast cell selected in this
 * same event. This keeps Cast fragments visually non-adjacent while still
 * allowing Vigil to fill arbitrary remaining cells.
 */
export function selectAwardFragmentIndices(input: {
  count: number;
  source: HeartAwardSource;
  candidateOrder: readonly number[];
  occupiedIndices?: readonly number[];
  castIndices?: readonly number[];
  adjacency?: readonly (readonly number[])[];
}): number[] {
  const count = clampInteger(input.count, 0, MAX_FRAGMENTS_PER_24H);
  const occupied = new Set(input.occupiedIndices ?? []);
  const castBlocked = new Set(input.castIndices ?? []);
  const selected: number[] = [];

  if (count <= 0) return selected;

  for (const candidate of input.candidateOrder) {
    if (selected.length >= count) break;
    if (!Number.isInteger(candidate)) continue;
    if (candidate < 0 || candidate >= HEART_FRAGMENT_TOTAL) continue;
    if (occupied.has(candidate)) continue;

    if (input.source === 'CAST') {
      if (castBlocked.has(candidate)) continue;

      const neighbors = input.adjacency?.[candidate] ?? [];

      if (neighbors.some((neighbor) => castBlocked.has(neighbor))) {
        continue;
      }
    }

    selected.push(candidate);
    occupied.add(candidate);

    if (input.source === 'CAST') {
      castBlocked.add(candidate);
    }
  }

  return selected;
}
