/** @jest-environment node */

import { computeTempleMetrics } from '@/lib/telegram/ecosystem/metrics/temple';
import { createUtcWindow } from '@/lib/telegram/ecosystem/metrics/windows';
import {
  buildTempleDailyBlocks,
  buildTempleDailyBlocksFromPayload,
  buildTempleDailySnapshot,
  buildTempleTodayLine,
  parseTempleDailyPayload,
  templeDailyEventPayload,
  templeEventDay,
} from '../templeDaily';
import { normalized } from '../testing/fixtures';

const WINDOW = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');
const PREVIOUS = createUtcWindow('2026-11-26T00:00:00.000Z', '2026-11-27T00:00:00.000Z');
const RELIABLE_SINCE = '2026-11-01T00:00:00.000Z';

function temple(input: {
  analyticsRows: Array<Record<string, unknown>> | null;
  sessionRows?: Array<Record<string, unknown>> | null;
  lifetimeRow?: Record<string, unknown> | null;
  stableIdentityCount?: number | null;
}) {
  return computeTempleMetrics({
    analyticsRows: input.analyticsRows as never,
    sessionRows: (input.sessionRows ?? []) as never,
    outboxRows: [],
    lifetimeRow: input.lifetimeRow ?? null,
    stableIdentityCount: input.stableIdentityCount === undefined ? 2 : input.stableIdentityCount,
    letterRows: [],
    window: WINDOW,
    previousWindow: PREVIOUS,
    reliableSince: RELIABLE_SINCE,
  });
}

function sparkRow(key: string, at: string, visitor: string): Record<string, unknown> {
  return {
    event_key: key,
    event_name: 'ritual_complete',
    ritual: 'VIGIL_SPARK',
    occurred_at: at,
    visitor_key: visitor,
    session_key: `session-${key}`,
  };
}

describe('Daily Temple block', () => {
  it('renders only the heading and the single current-day metrics line', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [
          sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a'),
          sparkRow('spark-2', '2026-11-27T12:00:00.000Z', 'tg:private-b'),
          {
            event_key: 'open-1',
            event_name: 'ritual_open',
            ritual: 'CALM',
            occurred_at: '2026-11-27T11:00:00.000Z',
            visitor_key: 'tg:private-a',
            session_key: 's1',
          },
        ],
        sessionRows: [
          {
            session_key: 's1',
            visitor_key: 'tg:private-a',
            started_at: '2026-11-27T09:00:00.000Z',
          },
        ],
        lifetimeRow: {
          lifetime_total: 124,
          unique_participants: 56,
          returning_participants: 18,
          reliable_since: RELIABLE_SINCE,
        },
      }),
      WINDOW
    );
    const blocks = buildTempleDailyBlocks(snapshot);
    const text = blocks.map((block) => JSON.stringify(block)).join('\n');

    expect(blocks).toEqual([
      { kind: 'heading', level: 2, text: 'Храм сегодня' },
      { kind: 'paragraph', text: 'Храм сегодня: 2 искры · 2 устойчивые идентичности · 1 сессия.' },
    ]);
    expect(text).toContain('Храм сегодня');
    expect(text).toContain('Храм сегодня: 2 искры · 2 устойчивые идентичности · 1 сессия.');
    expect(text).not.toContain('Всего за всё время');
    expect(text).not.toContain('124');
    expect(text).not.toContain('56');
    expect(text).not.toContain('18 вернувшихся');
    expect(text).not.toContain('VIGIL_SPARK');
    expect(text).not.toContain('CALM');
    expect(text).not.toContain('завершений');
  });

  it('uses stable identities, never the analytics visitor key count', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [
          sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a'),
          sparkRow('spark-2', '2026-11-27T12:00:00.000Z', 'tg:private-b'),
          {
            event_key: 'view-1',
            event_name: 'page_view',
            occurred_at: '2026-11-27T12:30:00.000Z',
            visitor_key: 'guest:private-c',
            session_key: 's2',
          },
        ],
        stableIdentityCount: 1,
      }),
      WINDOW
    );

    expect(snapshot.daily.visitors).toBe(3);
    expect(snapshot.daily.identities).toBe(1);
    expect(buildTempleTodayLine(snapshot)).toBe(
      'Храм сегодня: 2 искры · 1 устойчивая идентичность · 0 сессий.'
    );
  });

  it('labels a missing metric instead of replacing it with zero', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({ analyticsRows: [], stableIdentityCount: null }),
      WINDOW
    );

    expect(buildTempleDailyBlocks(snapshot)).toEqual([
      { kind: 'heading', level: 2, text: 'Храм сегодня' },
      {
        kind: 'paragraph',
        text: 'Храм сегодня: 0 искр · нет данных по устойчивым идентичностям · 0 сессий.',
      },
    ]);
  });

  it('renders an older stored payload without its ritual breakdown or lifetime totals', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a')],
        sessionRows: [
          {
            session_key: 's1',
            visitor_key: 'tg:private-a',
            started_at: '2026-11-27T09:00:00.000Z',
          },
        ],
        lifetimeRow: {
          lifetime_total: 124,
          unique_participants: 56,
          returning_participants: 18,
          reliable_since: RELIABLE_SINCE,
        },
      }),
      WINDOW
    );
    const payload = templeDailyEventPayload(snapshot);
    const text = buildTempleDailyBlocksFromPayload(payload)
      .map((block) => JSON.stringify(block))
      .join('\n');

    expect(payload.dailyRituals).toEqual(['VIGIL_SPARK — 1 завершений']);
    expect(payload.dailyStableIdentities).toBe(2);
    expect(payload.cumulativeSparks).toBe(124);
    expect(text).toContain('Храм сегодня');
    expect(text).toContain('Храм сегодня: 1 искра · 2 устойчивые идентичности · 1 сессия.');
    expect(text).not.toContain('VIGIL_SPARK');
    expect(text).not.toContain('завершений');
    expect(text).not.toContain('Всего за всё время');
    expect(text).not.toContain('124');
  });

  it('does not treat an old dailyVisitors field as stable identities', () => {
    const legacyPayload = {
      title: 'Храм сегодня',
      dailyAvailable: true,
      dailySparks: 1,
      dailySessions: 2,
      dailyVisitors: 9,
      windowStart: WINDOW.start,
      windowEnd: WINDOW.end,
      day: '2026-11-27',
    };
    const snapshot = parseTempleDailyPayload(legacyPayload);

    expect(snapshot?.daily.visitors).toBe(9);
    expect(snapshot?.daily.identities).toBeNull();
    if (!snapshot) throw new Error('legacy payload did not parse');
    expect(buildTempleTodayLine(snapshot)).toBe(
      'Храм сегодня: 1 искра · нет данных по устойчивым идентичностям · 2 сессии.'
    );
    expect(buildTempleTodayLine(snapshot)).not.toContain('9 устойчивых');
  });

  it('does not put visitor identities or ritual content into the block', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a')],
        lifetimeRow: null,
      }),
      WINDOW
    );
    const text = buildTempleDailyBlocks(snapshot)
      .map((block) => JSON.stringify(block))
      .join('\n');

    expect(text).not.toContain('tg:private-a');
    expect(text).not.toContain('private-a');
    expect(text).not.toContain('session-spark-1');
  });

  it('shows a verified zero but omits a missing source', () => {
    const zero = buildTempleDailySnapshot(
      temple({ analyticsRows: [], stableIdentityCount: 0 }),
      WINDOW
    );
    const zeroText = buildTempleDailyBlocks(zero)
      .map((block) => JSON.stringify(block))
      .join('\n');

    expect(zero.dailyAvailable).toBe(true);
    expect(zeroText).toContain('Храм сегодня: 0 искр · 0 устойчивых идентичностей · 0 сессий.');
    expect(zeroText).not.toContain('Всего за всё время');

    const missing = buildTempleDailySnapshot(
      temple({ analyticsRows: null, lifetimeRow: null }),
      WINDOW
    );

    expect(missing.dailyAvailable).toBe(false);
    expect(missing.cumulativeAvailable).toBe(false);
    expect(buildTempleDailyBlocks(missing)).toEqual([]);
  });

  it('resolves the event day from the UTC window start, not local time', () => {
    const event = normalized({
      id: 'evt-temple-day',
      source: 'temple',
      sourceId: 'temple-day:2026-11-27',
      eventKind: 'temple_daily_metrics',
      occurredAt: '2026-11-27T23:59:59.000Z',
      payload: {
        dailyAvailable: true,
        dailySparks: 1,
        windowStart: '2026-11-27T00:00:00.000Z',
        windowEnd: '2026-11-28T00:00:00.000Z',
      },
    });

    expect(templeEventDay(event)).toBe('2026-11-27');
    expect(event.payload.windowEnd).toBe('2026-11-28T00:00:00.000Z');
  });

  it('serializes daily metrics and keeps lifetime provenance in the event payload', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a')],
        stableIdentityCount: 1,
        lifetimeRow: {
          lifetime_total: 7,
          unique_participants: 4,
          returning_participants: 1,
          reliable_since: RELIABLE_SINCE,
        },
      }),
      WINDOW
    );
    const payload = templeDailyEventPayload(snapshot);

    expect(payload).toMatchObject({
      dailySparks: 1,
      dailyStableIdentities: 1,
      cumulativeSparks: 7,
      cumulativeParticipants: 4,
      windowStart: WINDOW.start,
      windowEnd: WINDOW.end,
    });
    expect(JSON.stringify(payload)).not.toContain('tg:private-a');
  });
});
