/**
 * Pure owner-facing heart limits.
 *
 * The same policy is enforced by the `award_heart_fragments` RPC; this module
 * only describes the remaining allowance so the owner controls can render a
 * disabled Cast door and a "next in N days" label. It never receives Cast
 * answers, archetypes or any other private ritual output.
 */

import {
  CAST_COOLDOWN_MS,
  CAST_FRAGMENTS_PER_EVENT,
  HEART_DAILY_WINDOW_MS,
  MAX_FRAGMENTS_PER_24H,
  VIGIL_FRAGMENTS_PER_EVENT,
  type HeartAwardSource,
} from './awards';
import { HEART_FRAGMENT_TOTAL } from './constants';
import { buildHeartSummary, clampHeartFragments, type HeartSummary } from './state';

export type HeartLimitReason = 'available' | 'daily_limit' | 'cast_cooldown' | 'complete';

export type HeartRitualLimit = {
  source: HeartAwardSource;
  fragments: number;
  available: boolean;
  reason: HeartLimitReason;
  nextAt: string | null;
  nextInDays: number | null;
};

export type HeartLimits = {
  fragments: number;
  total: typeof HEART_FRAGMENT_TOTAL;
  state: HeartSummary['state'];
  daily: {
    used: number;
    remaining: number;
    max: number;
    windowHours: number;
    resetsAt: string | null;
  };
  vigil: HeartRitualLimit;
  cast: HeartRitualLimit;
  completedAt: string | null;
};

export type HeartLimitsInput = {
  fragments: number;
  dailyFragments: number;
  lastVigilAt?: Date | string | null;
  lastCastAt?: Date | string | null;
  completedAt?: string | null;
  now?: Date;
};

function toDate(value: Date | string | null | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

function nextInDays(target: Date, now: Date): number {
  return Math.max(1, Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
}

function iso(value: Date | null): string | null {
  return value && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}

/**
 * Builds the owner's current allowance. Both sources share the rolling 24h
 * budget; Cast additionally waits seven days after the previous positive Cast.
 */
export function buildHeartLimits(input: HeartLimitsInput): HeartLimits {
  const now = input.now instanceof Date ? input.now : new Date();
  const summary = buildHeartSummary(input.fragments);
  const dailyUsed = Math.max(
    0,
    Math.min(MAX_FRAGMENTS_PER_24H, Math.floor(Number(input.dailyFragments) || 0))
  );
  const dailyRemaining = Math.max(0, MAX_FRAGMENTS_PER_24H - dailyUsed);
  const remainingTotal = Math.max(0, HEART_FRAGMENT_TOTAL - summary.fragments);
  const completed = summary.state === 'complete';
  const lastCast = toDate(input.lastCastAt);
  const lastVigil = toDate(input.lastVigilAt);
  const castBlockedUntil =
    lastCast && lastCast.getTime() > now.getTime() - CAST_COOLDOWN_MS
      ? new Date(lastCast.getTime() + CAST_COOLDOWN_MS)
      : null;
  const dailyResetAt =
    dailyRemaining <= 0 && lastVigil ? new Date(lastVigil.getTime() + HEART_DAILY_WINDOW_MS) : null;

  let vigilReason: HeartLimitReason = 'available';
  let castReason: HeartLimitReason = 'available';
  let vigilAvailable = true;
  let castAvailable = true;

  if (completed) {
    vigilAvailable = false;
    castAvailable = false;
    vigilReason = 'complete';
    castReason = 'complete';
  } else if (castBlockedUntil) {
    castAvailable = false;
    castReason = 'cast_cooldown';
  }

  if (!completed && dailyRemaining <= 0) {
    vigilAvailable = false;
    vigilReason = 'daily_limit';

    if (!castBlockedUntil) {
      castAvailable = false;
      castReason = 'daily_limit';
    }
  }

  if (!completed && remainingTotal < VIGIL_FRAGMENTS_PER_EVENT) {
    vigilAvailable = false;
    vigilReason = 'complete';
  }

  if (!completed && remainingTotal < CAST_FRAGMENTS_PER_EVENT) {
    // A Cast may still award one fragment when exactly one cell remains.
    castAvailable = castAvailable && remainingTotal > 0;
  }

  return {
    fragments: summary.fragments,
    total: HEART_FRAGMENT_TOTAL,
    state: summary.state,
    daily: {
      used: dailyUsed,
      remaining: dailyRemaining,
      max: MAX_FRAGMENTS_PER_24H,
      windowHours: 24,
      resetsAt: iso(dailyResetAt),
    },
    vigil: {
      source: 'VIGIL_SPARK',
      fragments: VIGIL_FRAGMENTS_PER_EVENT,
      available: vigilAvailable,
      reason: vigilReason,
      nextAt: null,
      nextInDays: null,
    },
    cast: {
      source: 'CAST',
      fragments: Math.min(CAST_FRAGMENTS_PER_EVENT, remainingTotal),
      available: castAvailable,
      reason: castReason,
      nextAt: iso(castBlockedUntil ?? dailyResetAt),
      nextInDays:
        castBlockedUntil !== null
          ? nextInDays(castBlockedUntil, now)
          : dailyResetAt !== null
            ? nextInDays(dailyResetAt, now)
            : null,
    },
    completedAt: input.completedAt ?? null,
  };
}

export function heartLimitsForSummary(
  summary: HeartSummary,
  options: Omit<HeartLimitsInput, 'fragments'> = { dailyFragments: 0 }
): HeartLimits {
  return buildHeartLimits({
    ...options,
    fragments: clampHeartFragments(summary.fragments),
  });
}
