/** @jest-environment node */

import { computeTempleMetrics } from '@/lib/telegram/ecosystem/metrics/temple';
import { createUtcWindow } from '@/lib/telegram/ecosystem/metrics/windows';
import {
  buildTempleDailyBlocks,
  buildTempleDailyBlocksFromPayload,
  buildTempleDailySnapshot,
  templeDailyEventPayload,
} from '../templeDaily';

const WINDOW = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');
const PREVIOUS = createUtcWindow('2026-11-26T00:00:00.000Z', '2026-11-27T00:00:00.000Z');
const RELIABLE_SINCE = '2026-11-01T00:00:00.000Z';

function temple(input: {
  analyticsRows: Array<Record<string, unknown>> | null;
  sessionRows?: Array<Record<string, unknown>> | null;
  lifetimeRow?: Record<string, unknown> | null;
}) {
  return computeTempleMetrics({
    analyticsRows: input.analyticsRows as never,
    sessionRows: (input.sessionRows ?? []) as never,
    outboxRows: [],
    lifetimeRow: input.lifetimeRow ?? null,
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
      { kind: 'heading', level: 2, text: 'Сегодня в Храме' },
      { kind: 'paragraph', text: 'За сегодня: 2 искры, 2 устойчивые идентичности, 1 сессия.' },
    ]);
    expect(text).toContain('Сегодня в Храме');
    expect(text).toContain('За сегодня: 2 искры, 2 устойчивые идентичности, 1 сессия.');
    expect(text).not.toContain('Всего за всё время');
    expect(text).not.toContain('124');
    expect(text).not.toContain('56');
    expect(text).not.toContain('18 вернувшихся');
    expect(text).not.toContain('VIGIL_SPARK');
    expect(text).not.toContain('CALM');
    expect(text).not.toContain('завершений');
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
    expect(payload.cumulativeSparks).toBe(124);
    expect(text).toContain('Сегодня в Храме');
    expect(text).toContain('За сегодня: 1 искра, 1 устойчивая идентичность, 1 сессия.');
    expect(text).not.toContain('VIGIL_SPARK');
    expect(text).not.toContain('завершений');
    expect(text).not.toContain('Всего за всё время');
    expect(text).not.toContain('124');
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
    const zero = buildTempleDailySnapshot(temple({ analyticsRows: [], lifetimeRow: null }), WINDOW);
    const zeroText = buildTempleDailyBlocks(zero)
      .map((block) => JSON.stringify(block))
      .join('\n');

    expect(zero.dailyAvailable).toBe(true);
    expect(zeroText).toContain('За сегодня: 0 искр, 0 устойчивых идентичностей, 0 сессий.');
    expect(zeroText).not.toContain('Всего за всё время');

    const missing = buildTempleDailySnapshot(
      temple({ analyticsRows: null, lifetimeRow: null }),
      WINDOW
    );

    expect(missing.dailyAvailable).toBe(false);
    expect(missing.cumulativeAvailable).toBe(false);
    expect(buildTempleDailyBlocks(missing)).toEqual([]);
  });

  it('serializes daily metrics and keeps lifetime provenance in the event payload', () => {
    const snapshot = buildTempleDailySnapshot(
      temple({
        analyticsRows: [sparkRow('spark-1', '2026-11-27T10:00:00.000Z', 'tg:private-a')],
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
      cumulativeSparks: 7,
      cumulativeParticipants: 4,
      windowStart: WINDOW.start,
      windowEnd: WINDOW.end,
    });
    expect(JSON.stringify(payload)).not.toContain('tg:private-a');
  });
});
