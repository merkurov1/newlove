import {
  MESSAGE_VISIBLE_MS,
  PRESENCE_TIMEOUT_MS,
  checkMessageRate,
  checkPokeRate,
  displayNameForUser,
  effectivePieroUsage,
  estimateCallCostUsd,
  estimateCostUsd,
  initialsForName,
  isBanActive,
  isFreshPresence,
  isMessageVisible,
  barNextStepForSilence,
  isPieroAddressed,
  isValidSeatId,
  parseAdminUserIds,
  pieroConfigFromEnv,
  pieroLimitStatus,
  shouldTriggerSilence,
  truncatePieroReply,
  validateGuestMessage,
} from '../logic';

describe('displayNameForUser', () => {
  it('prefers name, then full_name, then username', () => {
    expect(
      displayNameForUser({
        email: 'a@b.c',
        user_metadata: { name: ' Антон ', full_name: 'X', username: 'y' },
      })
    ).toBe('Антон');
    expect(displayNameForUser({ email: 'a@b.c', user_metadata: { full_name: 'Антон М' } })).toBe(
      'Антон М'
    );
    expect(displayNameForUser({ email: 'a@b.c', user_metadata: { username: 'merkurov' } })).toBe(
      'merkurov'
    );
  });

  it('falls back to the email prefix, then to Гость', () => {
    expect(displayNameForUser({ email: 'anton.merkurov@example.com' })).toBe('anton.merkurov');
    expect(displayNameForUser({ email: null, user_metadata: {} })).toBe('Гость');
    expect(displayNameForUser(null)).toBe('Гость');
  });
});

describe('initialsForName', () => {
  it('takes first letters of the first two words', () => {
    expect(initialsForName('Антон Меркуров')).toBe('АМ');
    expect(initialsForName('anton.merkurov')).toBe('AM');
    expect(initialsForName('Пьеро')).toBe('П');
    expect(initialsForName('  анна   мария  смирнова ')).toBe('АМ');
  });

  it('returns null for empty names', () => {
    expect(initialsForName(null)).toBeNull();
    expect(initialsForName('')).toBeNull();
    expect(initialsForName('...')).toBeNull();
  });
});

describe('validateGuestMessage', () => {
  it('accepts and trims a normal replica', () => {
    expect(validateGuestMessage('  привет  ')).toEqual({ ok: true, body: 'привет' });
  });

  it('rejects empty, whitespace-only and non-string input', () => {
    expect(validateGuestMessage('')).toEqual({ ok: false, error: 'empty' });
    expect(validateGuestMessage('   ')).toEqual({ ok: false, error: 'empty' });
    expect(validateGuestMessage(42)).toEqual({ ok: false, error: 'invalid' });
    expect(validateGuestMessage(undefined)).toEqual({ ok: false, error: 'invalid' });
  });

  it('enforces 240 characters', () => {
    expect(validateGuestMessage('а'.repeat(240)).ok).toBe(true);
    expect(validateGuestMessage('а'.repeat(241))).toEqual({
      ok: false,
      error: 'too_long',
    });
  });
});

describe('checkMessageRate (burst 5, then 1 per 1.5s)', () => {
  const t0 = 1_000_000;

  it('allows the first message and a burst of five', () => {
    expect(checkMessageRate([], t0).allowed).toBe(true);
    expect(checkMessageRate([t0, t0, t0, t0], t0).allowed).toBe(true);
  });

  it('blocks the sixth message of an instant burst', () => {
    const result = checkMessageRate([t0, t0, t0, t0, t0], t0);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBe(1_500);
  });

  it('refills one slot per 1.5s after a burst', () => {
    const burst = [t0, t0, t0, t0, t0];
    expect(checkMessageRate(burst, t0 + 1_499).allowed).toBe(false);
    expect(checkMessageRate(burst, t0 + 1_500).allowed).toBe(true);
    // One more spent at t0+1500: the next slot opens at t0+3000.
    const after = [...burst, t0 + 1_500];
    expect(checkMessageRate(after, t0 + 1_500).allowed).toBe(false);
    expect(checkMessageRate(after, t0 + 3_000).allowed).toBe(true);
  });

  it('steady 1-per-1.5s pacing is never blocked', () => {
    const stamps = Array.from({ length: 20 }, (_, i) => t0 + i * 1_500);
    expect(checkMessageRate(stamps, t0 + 20 * 1_500).allowed).toBe(true);
  });

  it('old history does not block', () => {
    const old = Array.from({ length: 10 }, () => t0 - 600_000);
    expect(checkMessageRate(old, t0).allowed).toBe(true);
  });
});

describe('checkPokeRate', () => {
  it('allows first poke, blocks repeats for 30s', () => {
    expect(checkPokeRate(null, 100_000).allowed).toBe(true);
    expect(checkPokeRate(100_000, 129_999)).toEqual({
      allowed: false,
      retryAfterMs: 1,
    });
    expect(checkPokeRate(100_000, 130_000).allowed).toBe(true);
  });
});

describe('isPieroAddressed', () => {
  it('matches «Пьеро» and «@Пьеро» as a word', () => {
    expect(isPieroAddressed('Пьеро, налей ещё')).toBe(true);
    expect(isPieroAddressed('@Пьеро ты тут?')).toBe(true);
    expect(isPieroAddressed('эй пьеро!')).toBe(true);
    expect(isPieroAddressed('спасибо, Пьеро')).toBe(true);
  });

  it('does not match derived words or unrelated text', () => {
    expect(isPieroAddressed('пьеровский костюм')).toBe(false);
    expect(isPieroAddressed('просто реплика')).toBe(false);
  });

  it('matches Latin Pierrot and Piero as a word', () => {
    expect(isPieroAddressed('Pierrot, one more please')).toBe(true);
    expect(isPieroAddressed('@pierrot are you here?')).toBe(true);
    expect(isPieroAddressed('hey Piero!')).toBe(true);
    expect(isPieroAddressed("Pierrot's bar is quiet tonight")).toBe(true);
    expect(isPieroAddressed('pierrots are not addressed here')).toBe(false);
    expect(isPieroAddressed('a pierogi, please')).toBe(false);
  });
});

describe('barNextStepForSilence', () => {
  it('allows a quiet next step only in one short window per half hour', () => {
    const at = (minutes: number) => barNextStepForSilence(minutes * 60_000);
    expect(at(0)).toBe('/temple');
    expect(at(2)).toBe('/temple');
    expect(at(3)).toBeNull();
    expect(at(29)).toBeNull();
    expect(at(30)).toBe('/kitchen');
    expect(at(59)).toBeNull();
    expect(at(60)).toBe('/temple');
  });
});

describe('isBanActive', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  it('null until means forever', () => {
    expect(isBanActive(null, now)).toBe(true);
  });
  it('future until is active, past until is not', () => {
    expect(isBanActive('2026-12-19T12:00:00Z', now)).toBe(true);
    expect(isBanActive('2026-12-17T12:00:00Z', now)).toBe(false);
  });
});

describe('pieroConfigFromEnv', () => {
  it('uses defaults: deepseek/deepseek-chat, 30 calls/hour, $1/day', () => {
    expect(pieroConfigFromEnv({})).toEqual({
      model: 'deepseek/deepseek-chat',
      maxCallsPerHour: 30,
      dailyBudgetUsd: 1,
    });
  });

  it('reads overrides and ignores garbage', () => {
    expect(
      pieroConfigFromEnv({
        PIERO_MODEL: 'some/model',
        PIERO_MAX_CALLS_PER_HOUR: '10',
        PIERO_DAILY_BUDGET_USD: '2.5',
      })
    ).toEqual({ model: 'some/model', maxCallsPerHour: 10, dailyBudgetUsd: 2.5 });
    expect(
      pieroConfigFromEnv({
        PIERO_MAX_CALLS_PER_HOUR: 'abc',
        PIERO_DAILY_BUDGET_USD: '-5',
      })
    ).toMatchObject({ maxCallsPerHour: 30, dailyBudgetUsd: 1 });
  });

  it('zero budget / zero calls act as a kill switch', () => {
    expect(
      pieroConfigFromEnv({
        PIERO_MAX_CALLS_PER_HOUR: '0',
        PIERO_DAILY_BUDGET_USD: '0',
      })
    ).toMatchObject({ maxCallsPerHour: 0, dailyBudgetUsd: 0 });
  });
});

describe('pieroLimitStatus', () => {
  const config = { model: 'm', maxCallsPerHour: 30, dailyBudgetUsd: 1 };
  const now = Date.parse('2026-12-18T12:00:00Z');

  it('not limited under both caps', () => {
    expect(
      pieroLimitStatus(
        {
          callsThisHour: 29,
          hourStartedAtMs: now - 60_000,
          spentTodayUsd: 0.5,
          day: '2026-12-18',
        },
        config,
        now
      )
    ).toEqual({ limited: false, reason: null });
  });

  it('limited by hourly calls', () => {
    expect(
      pieroLimitStatus(
        {
          callsThisHour: 30,
          hourStartedAtMs: now - 60_000,
          spentTodayUsd: 0,
          day: '2026-12-18',
        },
        config,
        now
      )
    ).toEqual({ limited: true, reason: 'calls' });
  });

  it('hour window expiry resets the call counter', () => {
    expect(
      pieroLimitStatus(
        {
          callsThisHour: 30,
          hourStartedAtMs: now - 3_600_001,
          spentTodayUsd: 0,
          day: '2026-12-18',
        },
        config,
        now
      ).limited
    ).toBe(false);
  });

  it('limited by daily budget, including the estimate', () => {
    const state = {
      callsThisHour: 0,
      hourStartedAtMs: now,
      spentTodayUsd: 0.999,
      day: '2026-12-18',
    };
    expect(pieroLimitStatus(state, config, now, 0.002)).toEqual({
      limited: true,
      reason: 'budget',
    });
    expect(pieroLimitStatus(state, config, now, 0).limited).toBe(false);
  });

  it('a new UTC day resets spend', () => {
    expect(
      pieroLimitStatus(
        {
          callsThisHour: 0,
          hourStartedAtMs: now,
          spentTodayUsd: 5,
          day: '2026-12-17',
        },
        config,
        now
      ).limited
    ).toBe(false);
  });
});

describe('shouldTriggerSilence', () => {
  const now = 10_000_000;
  const base = {
    occupiedCount: 2,
    lastMessageAtMs: now - 90_000,
    hallSinceMs: now - 600_000,
    lastSilenceAtMs: null,
    nowMs: now,
  };

  it('triggers after 90s of silence with guests present', () => {
    expect(shouldTriggerSilence(base)).toBe(true);
  });

  it('never triggers in an empty hall', () => {
    expect(shouldTriggerSilence({ ...base, occupiedCount: 0 })).toBe(false);
  });

  it('does not trigger before 90s', () => {
    expect(shouldTriggerSilence({ ...base, lastMessageAtMs: now - 89_999 })).toBe(false);
  });

  it('at most once per 3 minutes', () => {
    expect(shouldTriggerSilence({ ...base, lastSilenceAtMs: now - 179_999 })).toBe(false);
    expect(shouldTriggerSilence({ ...base, lastSilenceAtMs: now - 180_000 })).toBe(true);
  });

  it('uses hall-since when there are no messages yet', () => {
    expect(
      shouldTriggerSilence({
        ...base,
        lastMessageAtMs: null,
        hallSinceMs: now - 91_000,
      })
    ).toBe(true);
    expect(shouldTriggerSilence({ ...base, lastMessageAtMs: null, hallSinceMs: null })).toBe(false);
  });
});

describe('cost estimation', () => {
  it('is conservative and monotonic', () => {
    expect(estimateCostUsd(1_000_000, 0)).toBe(1);
    expect(estimateCostUsd(0, 1_000_000)).toBe(3);
    expect(estimateCostUsd(0, 0)).toBe(0);
    expect(estimateCallCostUsd(3_000)).toBeGreaterThan(0);
    expect(estimateCallCostUsd(30_000)).toBeGreaterThan(estimateCallCostUsd(3_000));
  });
});

describe('truncatePieroReply', () => {
  it('keeps at most two sentences', () => {
    expect(truncatePieroReply('Первое. Второе! Третье? Четвёртое.')).toBe('Первое. Второе!');
  });

  it('strips think blocks, labels and wrapping quotes', () => {
    expect(truncatePieroReply('<think>hm</think>Пьеро: «Тихая ночь.»')).toBe('Тихая ночь.');
  });

  it('caps at 280 characters', () => {
    const long = `${'слово '.repeat(100).trim()}.`;
    const result = truncatePieroReply(long);
    expect(Array.from(result).length).toBeLessThanOrEqual(280);
    expect(result.endsWith('…')).toBe(true);
  });

  it('returns empty string for empty output', () => {
    expect(truncatePieroReply('   ')).toBe('');
    expect(truncatePieroReply('<think>only</think>')).toBe('');
  });
});

describe('misc parsing', () => {
  it('parseAdminUserIds splits and trims', () => {
    expect(parseAdminUserIds(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
    expect(parseAdminUserIds(undefined)).toEqual([]);
  });

  it('isValidSeatId accepts only 1..15 integers', () => {
    expect(isValidSeatId(1)).toBe(true);
    expect(isValidSeatId(15)).toBe(true);
    expect(isValidSeatId(0)).toBe(false);
    expect(isValidSeatId(16)).toBe(false);
    expect(isValidSeatId(2.5)).toBe(false);
    expect(isValidSeatId('3')).toBe(false);
  });
});

describe('presence freshness and message visibility', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');

  it('treats missing, invalid and expired heartbeats as stale', () => {
    expect(isFreshPresence(null, now)).toBe(false);
    expect(isFreshPresence('not-a-date', now)).toBe(false);
    expect(isFreshPresence(new Date(now - PRESENCE_TIMEOUT_MS - 1).toISOString(), now)).toBe(false);
    expect(isFreshPresence(new Date(now - PRESENCE_TIMEOUT_MS).toISOString(), now)).toBe(true);
    expect(isFreshPresence(new Date(now - 1_000).toISOString(), now)).toBe(true);
  });

  it('shows a replica for one minute and hides it afterwards', () => {
    expect(isMessageVisible(new Date(now - MESSAGE_VISIBLE_MS + 1).toISOString(), now)).toBe(true);
    expect(isMessageVisible(new Date(now - MESSAGE_VISIBLE_MS).toISOString(), now)).toBe(false);
    expect(isMessageVisible('bad-date', now)).toBe(false);
  });

  it('resets hourly calls and daily spend using the effective window', () => {
    expect(
      effectivePieroUsage(
        {
          callsThisHour: 7,
          hourStartedAtMs: now - 60_000,
          spentTodayUsd: 0.42,
          day: '2026-12-18',
        },
        now
      )
    ).toEqual({ callsThisHour: 7, spentTodayUsd: 0.42, day: '2026-12-18' });

    expect(
      effectivePieroUsage(
        {
          callsThisHour: 7,
          hourStartedAtMs: now - 3_600_001,
          spentTodayUsd: 0.42,
          day: '2026-12-17',
        },
        now
      )
    ).toEqual({ callsThisHour: 0, spentTodayUsd: 0, day: '2026-12-18' });
  });
});
