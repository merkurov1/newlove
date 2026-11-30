import {
  TEMPLE_AUDIT_BASELINE,
  buildTempleTelegramAudience,
  type TempleTelegramProfileRow,
} from '@/lib/temple/telegramAudience';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const DAY = 86_400_000;

function at(daysAgo: number): string {
  return new Date(NOW - daysAgo * DAY).toISOString();
}

function profile(
  overrides: Partial<TempleTelegramProfileRow> & { telegram_id: string }
): TempleTelegramProfileRow {
  return {
    last_seen_at: at(1),
    ...overrides,
  };
}

describe('Telegram profile audience', () => {
  it('never invents a profile total when the private ledger did not answer', () => {
    const audience = buildTempleTelegramAudience(null, { nowMs: NOW, windowDays: 30 });

    expect(audience.available).toBe(false);
    expect(audience.totalProfiles).toBeNull();
    expect(audience.active).toEqual({ day: null, week: null, month: null });
    expect(audience.newProfiles.available).toBe(false);
  });

  it('counts distinct profiles and trailing 1/7/30 day activity', () => {
    const audience = buildTempleTelegramAudience(
      [
        profile({ telegram_id: 'tg-1', last_seen_at: at(0.2) }),
        profile({ telegram_id: 'tg-2', last_seen_at: at(2) }),
        profile({ telegram_id: 'tg-3', last_seen_at: at(10) }),
        profile({ telegram_id: 'tg-4', last_seen_at: at(40) }),
        // A duplicate row for the same profile must not inflate the total.
        profile({ telegram_id: 'tg-2', last_seen_at: at(2) }),
      ],
      { nowMs: NOW, windowDays: 30 }
    );

    expect(audience.available).toBe(true);
    expect(audience.totalProfiles).toBe(4);
    expect(audience.active).toEqual({ day: 1, week: 2, month: 3 });
  });

  it('marks new-profile history unavailable without a first-seen timestamp', () => {
    const audience = buildTempleTelegramAudience(
      [profile({ telegram_id: 'tg-1' }), profile({ telegram_id: 'tg-2' })],
      { nowMs: NOW, windowDays: 30 }
    );

    expect(audience.totalProfiles).toBe(2);
    expect(audience.newProfiles.available).toBe(false);
    expect(audience.newProfiles.reason).toContain('first_seen_at');
    expect(audience.newProfiles.daily).toEqual([]);
  });

  it('builds exact daily/monthly new-profile series from first_seen_at', () => {
    const audience = buildTempleTelegramAudience(
      [
        profile({ telegram_id: 'tg-1', first_seen_at: at(20) }),
        profile({ telegram_id: 'tg-2', first_seen_at: at(20) }),
        profile({ telegram_id: 'tg-3', first_seen_at: at(5) }),
      ],
      { nowMs: NOW, windowDays: 30 }
    );

    expect(audience.newProfiles.available).toBe(true);
    expect(audience.newProfiles.sourceField).toBe('first_seen_at');
    expect(audience.newProfiles.coveredProfiles).toBe(3);
    expect(audience.newProfiles.reliableSince).toBe(at(20));

    const daily = audience.newProfiles.daily;
    expect(daily).toHaveLength(21);
    expect(daily[0]).toMatchObject({ key: '2026-11-10', newProfiles: 2 });
    expect(daily[daily.length - 1]).toMatchObject({ key: '2026-11-30', newProfiles: 0 });

    const monthly = audience.newProfiles.monthly;
    expect(monthly).toHaveLength(1);
    expect(monthly[0]).toMatchObject({ key: '2026-11', newProfiles: 3 });
  });

  it('falls back to legacy created_at and never emits raw identifiers', () => {
    const audience = buildTempleTelegramAudience(
      [
        profile({
          telegram_id: '1234567890',
          first_seen_at: null,
          created_at: at(3),
        }),
      ],
      { nowMs: NOW, windowDays: 7 }
    );

    expect(audience.newProfiles.sourceField).toBe('created_at');
    expect(JSON.stringify(audience)).not.toContain('1234567890');
  });

  it('discloses the audit baseline instead of treating it as history', () => {
    const audience = buildTempleTelegramAudience([], { nowMs: NOW, windowDays: 30 });

    expect(audience.totalProfiles).toBe(0);
    expect(audience.baseline).toBe(TEMPLE_AUDIT_BASELINE);
    expect(audience.baseline.note).toContain('not a complete visit history');
  });
});
