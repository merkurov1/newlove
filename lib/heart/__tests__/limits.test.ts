/** @jest-environment node */

import { buildHeartLimits } from '@/lib/heart/limits';
import { CAST_COOLDOWN_MS, HEART_DAILY_WINDOW_MS, MAX_FRAGMENTS_PER_24H } from '@/lib/heart/awards';

const NOW = new Date('2026-11-30T12:00:00.000Z');

describe('profile heart limits', () => {
  it('describes the initial owner allowance without inventing fragments', () => {
    const limits = buildHeartLimits({
      fragments: 0,
      dailyFragments: 0,
      now: NOW,
    });

    expect(limits.fragments).toBe(0);
    expect(limits.total).toBe(100);
    expect(limits.state).toBe('empty');
    expect(limits.daily).toEqual({
      used: 0,
      remaining: MAX_FRAGMENTS_PER_24H,
      max: MAX_FRAGMENTS_PER_24H,
      windowHours: 24,
      resetsAt: null,
    });
    expect(limits.vigil).toMatchObject({
      fragments: 1,
      available: true,
      reason: 'available',
    });
    expect(limits.cast).toMatchObject({
      fragments: 2,
      available: true,
      reason: 'available',
      nextInDays: null,
    });
  });

  it('disables Cast and reports the next-in-N-days after a positive Cast', () => {
    const limits = buildHeartLimits({
      fragments: 12,
      dailyFragments: 2,
      lastCastAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      now: NOW,
    });

    expect(limits.cast.available).toBe(false);
    expect(limits.cast.reason).toBe('cast_cooldown');
    expect(limits.cast.nextInDays).toBe(5);
    expect(limits.cast.nextAt).toBe(
      new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000 + CAST_COOLDOWN_MS).toISOString()
    );
    // Vigil is still allowed while Cast cools down, subject to the daily budget.
    expect(limits.vigil.available).toBe(true);
  });

  it('disables both doors when the rolling 24h fragment budget is spent', () => {
    const limits = buildHeartLimits({
      fragments: 40,
      dailyFragments: MAX_FRAGMENTS_PER_24H,
      lastVigilAt: new Date(NOW.getTime() - 60 * 60 * 1000),
      now: NOW,
    });

    expect(limits.daily.remaining).toBe(0);
    expect(limits.vigil).toMatchObject({ available: false, reason: 'daily_limit' });
    expect(limits.cast).toMatchObject({ available: false, reason: 'daily_limit' });
    expect(limits.cast.nextInDays).toBe(1);
    expect(limits.cast.nextAt).toBe(
      new Date(NOW.getTime() - 60 * 60 * 1000 + HEART_DAILY_WINDOW_MS).toISOString()
    );
  });

  it('never exceeds the 100-fragment cap and closes both doors when complete', () => {
    const limits = buildHeartLimits({
      fragments: 99,
      dailyFragments: 0,
      now: NOW,
    });
    expect(limits.cast.fragments).toBe(1);
    expect(limits.vigil.available).toBe(true);

    const complete = buildHeartLimits({
      fragments: 100,
      dailyFragments: 0,
      now: NOW,
    });
    expect(complete.state).toBe('complete');
    expect(complete.vigil).toMatchObject({ available: false, reason: 'complete' });
    expect(complete.cast).toMatchObject({ available: false, reason: 'complete' });
  });

  it('clamps malformed counts instead of throwing', () => {
    const limits = buildHeartLimits({
      fragments: Number.NaN,
      dailyFragments: -10,
      now: NOW,
    });

    expect(limits.fragments).toBe(0);
    expect(limits.daily.used).toBe(0);
    expect(limits.daily.remaining).toBe(MAX_FRAGMENTS_PER_24H);
  });
});
