/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/telegram/ecosystem/loader.server', () => ({
  loadDailySummaryInputs: jest.fn(),
}));

jest.mock('../templeDaily', () => ({
  buildTempleDailySnapshot: jest.fn(),
  templeDailyEventPayload: jest.fn((snapshot: { day: string }) => ({
    title: 'Храм сегодня',
    day: snapshot.day,
    dailyAvailable: true,
  })),
}));

const loader = require('@/lib/telegram/ecosystem/loader.server') as {
  loadDailySummaryInputs: jest.Mock;
};
const templeDaily = require('../templeDaily') as {
  buildTempleDailySnapshot: jest.Mock;
};
const { loadEditorialSourceEvents } = require('../ingest.server') as {
  loadEditorialSourceEvents: (
    supabase: unknown,
    options?: {
      now?: Date;
      previousSources?: Record<string, { lastSuccessAt: string | null }>;
    }
  ) => Promise<{
    events: unknown[];
    sources: Record<
      'flow' | 'journal' | 'temple',
      {
        status: string;
        eventCount: number;
        fetchedAt: string;
        lastSuccessAt: string | null;
        error: string | null;
      }
    >;
  }>;
};

const NOW = new Date('2026-11-29T12:00:00.000Z');

const FLOW_ROW = {
  id: 'flow-1',
  type: 'note',
  lang: 'ru',
  slug: 'note-1',
  title: 'Заметка',
  body_md: 'Текст заметки.',
  source_url: null,
  metadata: {},
  published_at: '2026-11-29T10:00:00.000Z',
};

const LETTER_ROW = {
  id: 'letter-1',
  title: 'Выпуск',
  slug: 'issue-1',
  kind: 'issue',
  published: true,
  publishedAt: '2026-11-28T10:00:00.000Z',
};

type TableResult = { data: unknown[] | null; error: { message: string } | null };

function query(result: TableResult) {
  const builder: Record<string, unknown> = {};

  for (const method of ['select', 'eq', 'gte', 'order', 'limit']) {
    builder[method] = () => builder;
  }

  builder.then = (
    resolve: (value: TableResult) => unknown,
    reject: (reason: unknown) => unknown
  ) => Promise.resolve(result).then(resolve, reject);

  return builder;
}

function supabaseWith(input: {
  items?: TableResult;
  letters?: TableResult;
}): unknown {
  return {
    from(table: string) {
      if (table === 'items') {
        return query(input.items ?? { data: [FLOW_ROW], error: null });
      }

      if (table === 'letters') {
        return query(input.letters ?? { data: [LETTER_ROW], error: null });
      }

      return query({ data: [], error: null });
    },
  };
}

function templeAvailable(available = true): void {
  loader.loadDailySummaryInputs.mockResolvedValue({ temple: {} });
  templeDaily.buildTempleDailySnapshot.mockReturnValue({
    day: '2026-11-29',
    dailyAvailable: available,
  });
}

describe('editorial source ingestion diagnostics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    templeAvailable(true);
  });

  it('reports success with event counts and the last successful fetch for every source', async () => {
    const result = await loadEditorialSourceEvents(supabaseWith({}), { now: NOW });

    expect(result.sources.flow).toMatchObject({
      status: 'success',
      eventCount: 1,
      lastSuccessAt: NOW.toISOString(),
      error: null,
    });
    expect(result.sources.journal).toMatchObject({
      status: 'success',
      eventCount: 1,
      lastSuccessAt: NOW.toISOString(),
      error: null,
    });
    expect(result.sources.temple).toMatchObject({
      status: 'success',
      eventCount: 1,
      lastSuccessAt: NOW.toISOString(),
      error: null,
    });
    expect(result.events).toHaveLength(3);
  });

  it('reports a successful zero-row source as empty, not error', async () => {
    templeAvailable(false);

    const result = await loadEditorialSourceEvents(
      supabaseWith({
        items: { data: [], error: null },
        letters: { data: [], error: null },
      }),
      { now: NOW }
    );

    for (const key of ['flow', 'journal', 'temple'] as const) {
      expect(result.sources[key]).toMatchObject({
        status: 'empty',
        eventCount: 0,
        lastSuccessAt: NOW.toISOString(),
        error: null,
      });
    }
    expect(result.events).toHaveLength(0);
  });

  it('keeps other sources working when Flow fails and preserves its previous last success', async () => {
    const previous = '2026-11-28T09:00:00.000Z';
    const result = await loadEditorialSourceEvents(
      supabaseWith({
        items: { data: null, error: { message: 'items timeout' } },
      }),
      {
        now: NOW,
        previousSources: { flow: { lastSuccessAt: previous } },
      }
    );

    expect(result.sources.flow).toMatchObject({
      status: 'error',
      eventCount: 0,
      lastSuccessAt: previous,
      error: 'Flow query failed: items timeout',
    });
    expect(result.sources.journal.status).toBe('success');
    expect(result.sources.temple.status).toBe('success');
    expect(result.events).toHaveLength(2);
  });

  it('keeps other sources working when Journal fails', async () => {
    const result = await loadEditorialSourceEvents(
      supabaseWith({
        letters: { data: null, error: { message: 'letters timeout' } },
      }),
      { now: NOW }
    );

    expect(result.sources.journal).toMatchObject({
      status: 'error',
      lastSuccessAt: null,
      error: 'Journal query failed: letters timeout',
    });
    expect(result.sources.flow.status).toBe('success');
    expect(result.sources.temple.status).toBe('success');
    expect(result.events).toHaveLength(2);
  });

  it('keeps other sources working when Temple fails', async () => {
    loader.loadDailySummaryInputs.mockRejectedValueOnce(new Error('temple unavailable'));

    const result = await loadEditorialSourceEvents(supabaseWith({}), { now: NOW });

    expect(result.sources.temple).toMatchObject({
      status: 'error',
      eventCount: 0,
      error: 'Temple request failed: temple unavailable',
    });
    expect(result.sources.flow.status).toBe('success');
    expect(result.sources.journal.status).toBe('success');
    expect(result.events).toHaveLength(2);
  });
});
