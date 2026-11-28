/** @jest-environment node */

import {
  computeTempleMetrics,
  countSentAnnouncements,
  countVigilSparks,
  type TempleAnalyticsMetricRow,
  type VigilOutboxMetricRow,
} from '../metrics/temple';
import { createUtcWindow, type UtcWindow } from '../metrics/windows';

const WINDOW: UtcWindow = createUtcWindow('2026-11-28T00:00:00.000Z', '2026-11-29T00:00:00.000Z');
const PREVIOUS: UtcWindow = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');

function spike(overrides: Partial<TempleAnalyticsMetricRow> = {}): TempleAnalyticsMetricRow {
  return {
    event_key: 'vigil_spark:heart:1',
    event_name: 'ritual_complete',
    occurred_at: '2026-11-28T10:00:00.000Z',
    ritual: 'VIGIL_SPARK',
    visitor_key: 'v1',
    session_key: 's1',
    channel: 'telegram',
    ...overrides,
  };
}

function outbox(overrides: Partial<VigilOutboxMetricRow> = {}): VigilOutboxMetricRow {
  return {
    event_key: 'outbox-1',
    status: 'sent',
    spark_at: '2026-11-28T10:00:00.000Z',
    sent_at: '2026-11-28T10:01:00.000Z',
    ...overrides,
  };
}

function metrics(input: {
  analyticsRows?: TempleAnalyticsMetricRow[] | null;
  outboxRows?: VigilOutboxMetricRow[] | null;
  lifetimeRow?: Record<string, unknown> | null;
  reliableSince?: string | null;
}) {
  return computeTempleMetrics({
    analyticsRows: input.analyticsRows === undefined ? [] : input.analyticsRows,
    sessionRows: [],
    outboxRows: input.outboxRows === undefined ? [] : input.outboxRows,
    lifetimeRow: input.lifetimeRow ?? null,
    letterRows: [],
    window: WINDOW,
    previousWindow: PREVIOUS,
    reliableSince: input.reliableSince ?? '2026-11-01T00:00:00.000Z',
  });
}

describe('Temple metrics', () => {
  it('returns null, never zero, when the analytics source is missing', () => {
    const result = metrics({ analyticsRows: null, outboxRows: null });

    expect(result.available).toBe(false);
    expect(result.sparks.value).toBeNull();
    expect(result.ritualCompletions.value).toBeNull();
    expect(result.announcements.value).toBeNull();
    expect(result.sparksDelta.value).toBeNull();
    expect(result.lifetime.total.value).toBeNull();
  });

  it('counts accepted Vigil sparks exactly once by event_key', () => {
    const rows = [
      spike({ event_key: 'spark-1' }),
      spike({ event_key: 'spark-1', occurred_at: '2026-11-28T11:00:00.000Z' }),
      spike({ event_key: 'spark-2', occurred_at: '2026-11-28T12:00:00.000Z' }),
    ];

    expect(countVigilSparks(rows, WINDOW)).toBe(2);
    expect(metrics({ analyticsRows: rows }).sparks.value).toBe(2);
  });

  it('never sums the outbox as a second spark count', () => {
    const result = metrics({
      analyticsRows: [spike({ event_key: 'spark-1' })],
      outboxRows: [outbox({ event_key: 'announcement-1' })],
    });

    expect(result.sparks.value).toBe(1);
    expect(result.announcements.value).toBe(1);
    expect(result.sparks.value).not.toBe(2);
  });

  it('counts only sent announcements in the window', () => {
    const rows = [
      outbox({ event_key: 'a', status: 'sent' }),
      outbox({ event_key: 'b', status: 'pending' }),
      outbox({
        event_key: 'c',
        status: 'sent',
        sent_at: '2026-11-27T12:00:00.000Z',
      }),
    ];

    expect(countSentAnnouncements(rows, WINDOW)).toBe(1);
  });

  it('keeps spark deltas valid only when reliableSince covers the comparison window', () => {
    const valid = metrics({
      analyticsRows: [
        spike({ event_key: 'current-1' }),
        spike({ event_key: 'current-2', occurred_at: '2026-11-28T11:00:00.000Z' }),
        spike({
          event_key: 'previous',
          occurred_at: '2026-11-27T12:00:00.000Z',
        }),
      ],
      reliableSince: '2026-11-01T00:00:00.000Z',
    });

    expect(valid.sparks.value).toBe(2);
    expect(valid.sparksDelta.value).toBe(1);

    const invalid = metrics({
      analyticsRows: [
        spike({ event_key: 'current' }),
        spike({
          event_key: 'previous',
          occurred_at: '2026-11-27T12:00:00.000Z',
        }),
      ],
      reliableSince: '2026-11-27T12:00:00.000Z',
    });

    expect(invalid.sparks.value).toBe(1);
    expect(invalid.sparksDelta.value).toBeNull();
    expect(invalid.sparksDelta.comparable).toBe(false);
  });

  it('groups rituals by canonical name and keeps unknown values out of named rituals', () => {
    const result = metrics({
      analyticsRows: [
        spike({ event_key: 'calm', ritual: 'CALM', event_name: 'ritual_complete' }),
        spike({ event_key: 'ash', ritual: 'LETITGO', event_name: 'ritual_complete' }),
        spike({ event_key: 'cast', ritual: 'CAST', event_name: 'ritual_complete' }),
        spike({ event_key: 'unknown', ritual: 'MYSTERY', event_name: 'ritual_complete' }),
      ],
    });

    expect(result.byRitual.value).toMatchObject({
      MEDITATION: { completions: 1 },
      ASH: { completions: 1 },
      CAST: { completions: 1 },
      UNKNOWN: { completions: 1 },
    });
  });

  it('uses lifetime identity metrics only when the view answered', () => {
    const unavailable = metrics({ lifetimeRow: null });
    expect(unavailable.lifetime.total.value).toBeNull();
    expect(unavailable.lifetime.participants.value).toBeNull();

    const available = metrics({
      lifetimeRow: {
        lifetime_total: 42,
        unique_participants: 20,
        returning_participants: 5,
        telegram_participants: 10,
        supabase_participants: 10,
        reliable_since: '2026-11-16T00:00:00.000Z',
      },
    });

    expect(available.lifetime.total.value).toBe(42);
    expect(available.lifetime.participants.value).toBe(20);
    expect(available.lifetime.repeatRate.value).toBe(0.25);
  });
});
