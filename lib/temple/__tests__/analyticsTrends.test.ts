import { buildTempleAnalyticsReport, type TempleAnalyticsEventRow } from '@/lib/temple/analytics';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const DAY = 86_400_000;

function at(daysAgo: number, hour: number = 10): string {
  return new Date(NOW - daysAgo * DAY + hour * 3_600_000).toISOString();
}

function row(
  overrides: Partial<TempleAnalyticsEventRow> & {
    event_key: string;
    event_name: string;
    occurred_at: string;
  }
): TempleAnalyticsEventRow {
  return {
    visitor_key: 'v1:a',
    session_key: 'session-a',
    identity_kind: 'guest',
    channel: 'web',
    source: 'direct',
    path: '/temple',
    ritual: null,
    ...overrides,
  };
}

function fixture(): TempleAnalyticsEventRow[] {
  return [
    row({
      event_key: 'v1-day20',
      event_name: 'page_view',
      occurred_at: at(10),
      visitor_key: 'v1:a',
      session_key: 'a-1',
    }),
    row({
      event_key: 'v1-day21',
      event_name: 'page_view',
      occurred_at: at(9),
      visitor_key: 'v1:a',
      session_key: 'a-2',
    }),
    row({
      event_key: 'v2-day21',
      event_name: 'page_view',
      occurred_at: at(9, 11),
      visitor_key: 'v1:b',
      session_key: 'b-1',
      channel: 'telegram',
      source: 't.me',
    }),
    // Retried key must not inflate the trend.
    row({
      event_key: 'v2-day21',
      event_name: 'page_view',
      occurred_at: at(9, 12),
      visitor_key: 'v1:other',
      session_key: 'other',
      channel: 'telegram',
    }),
    row({
      event_key: 'v3-open',
      event_name: 'ritual_open',
      occurred_at: at(5),
      visitor_key: 'v1:c',
      session_key: 'c-1',
      ritual: 'MEDITATION',
    }),
    row({
      event_key: 'v3-complete',
      event_name: 'ritual_complete',
      occurred_at: at(5, 11),
      visitor_key: 'v1:c',
      session_key: 'c-1',
      ritual: 'MEDITATION',
    }),
    row({
      event_key: 'outside-window',
      event_name: 'page_view',
      occurred_at: at(40),
      visitor_key: 'v1:old',
      session_key: 'old',
    }),
  ];
}

describe('Temple analytics trends', () => {
  it('starts daily/monthly trends only where events are reliable', () => {
    const report = buildTempleAnalyticsReport(fixture(), {
      nowMs: NOW,
      windowDays: 30,
    });

    expect(report.trends.daily.available).toBe(true);
    expect(report.trends.daily.reliableSince).toBe(at(10));
    expect(report.trends.daily.points[0]).toMatchObject({
      key: '2026-11-20',
      newVisitors: 1,
      activeVisitors: 1,
    });
    expect(report.trends.daily.points).toHaveLength(11);
    expect(report.trends.monthly.points).toHaveLength(1);
    expect(report.trends.monthly.points[0]).toMatchObject({
      key: '2026-11',
      newVisitors: 3,
      activeVisitors: 3,
    });
  });

  it('deduplicates event keys and keeps web and Telegram sessions separate', () => {
    const report = buildTempleAnalyticsReport(fixture(), {
      nowMs: NOW,
      windowDays: 30,
    });

    expect(report.pageViews).toBe(3);
    expect(report.uniqueVisitors).toBe(3);
    expect(report.sessions).toBe(4);
    expect(report.byChannel.web).toMatchObject({
      visitors: 2,
      sessions: 3,
      pageViews: 2,
      ritualStarts: 1,
      ritualCompletions: 1,
    });
    expect(report.byChannel.telegram).toMatchObject({
      visitors: 1,
      sessions: 1,
      pageViews: 1,
    });

    const nov21 = report.trends.daily.points.find((point) => point.key === '2026-11-21');
    expect(nov21).toMatchObject({ newVisitors: 1, activeVisitors: 2, sessions: 2 });
    expect(nov21?.byChannel.web?.sessions).toBe(1);
    expect(nov21?.byChannel.telegram?.sessions).toBe(1);
  });

  it('counts ritual starts/completions in the right daily bucket', () => {
    const report = buildTempleAnalyticsReport(fixture(), {
      nowMs: NOW,
      windowDays: 30,
    });

    const nov25 = report.trends.daily.points.find((point) => point.key === '2026-11-25');
    expect(nov25).toMatchObject({
      newVisitors: 1,
      ritualStarts: 1,
      ritualCompletions: 1,
    });
    expect(report.byRitual.MEDITATION).toEqual({ starts: 1, completions: 1 });
  });

  it('uses the verified Tribute ledger without double-counting analytics events', () => {
    const report = buildTempleAnalyticsReport(fixture(), {
      nowMs: NOW,
      windowDays: 30,
      tributeCompletions: 4,
    });

    expect(report.tributeCompletions).toBe(4);
    expect(report.byRitual.TRIBUTE).toEqual({ starts: 0, completions: 4 });
    // Tribute has no reliable start event, so it must not inflate conversions.
    expect(report.ritualCompletions).toBe(1);
    expect(report.conversionRate).toBe(1);
  });

  it('honours a later reliableSince instead of backfilling earlier buckets', () => {
    const report = buildTempleAnalyticsReport(fixture(), {
      nowMs: NOW,
      windowDays: 30,
      reliableSince: at(8),
    });

    expect(report.trends.daily.reliableSince).toBe(at(8));
    expect(report.trends.daily.points[0].key).toBe('2026-11-22');
    expect(report.trends.daily.points.some((point) => point.key === '2026-11-20')).toBe(false);
  });

  it('returns no trend and no invented zeros when the source is empty', () => {
    const report = buildTempleAnalyticsReport([], { nowMs: NOW, windowDays: 30 });

    expect(report.trends.daily.available).toBe(false);
    expect(report.trends.monthly.available).toBe(false);
    expect(report.trends.daily.points).toEqual([]);
    expect(report.reliableSince).toBeNull();
  });
});
