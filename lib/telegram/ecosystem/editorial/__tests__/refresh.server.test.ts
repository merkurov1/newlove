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
const { refreshEditorialSources } = require('../refresh.server') as {
  refreshEditorialSources: (
    repository: unknown,
    supabase: unknown,
    input?: { now?: string }
  ) => Promise<{
    record: {
      status: string;
      eventCount: number;
      storedEventCount: number;
      sources: Record<'flow' | 'journal' | 'temple', { status: string }>;
    };
    storedEventCount: number;
  }>;
};

const { InMemoryEditorialRepository } = require('../memoryStore') as {
  InMemoryEditorialRepository: new (settings?: {
    editorialEnabled: boolean;
    manualDay: boolean;
  }) => {
    upsertEvents: (events: unknown[]) => Promise<unknown[]>;
    listEvents: (input: { since: string }) => Promise<Array<{ identityKey: string; id?: string }>>;
    listRecentDrafts: (input: { since: string }) => Promise<unknown[]>;
    listJournal: () => Promise<unknown[]>;
  };
};
const { normalizeEvents } = require('../events') as {
  normalizeEvents: (events: unknown[]) => { events: unknown[] };
};

const NOW = '2026-11-29T12:00:00.000Z';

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

function supabaseWith(items: TableResult, letters: TableResult): unknown {
  return {
    from(table: string) {
      if (table === 'items') return query(items);
      if (table === 'letters') return query(letters);

      return query({ data: [], error: null });
    },
  };
}

const OLD_FLOW_EVENT = {
  channelKey: 'main',
  source: 'flow',
  sourceId: 'old-flow',
  eventKind: 'flow_publication',
  occurredAt: '2026-11-27T10:00:00.000Z',
  payload: {
    title: 'Старая публикация',
    url: 'https://www.merkurov.love/flow/old',
    neverPublished: true,
  },
  verified: true,
};

describe('editorial source refresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loader.loadDailySummaryInputs.mockResolvedValue({ temple: {} });
    templeDaily.buildTempleDailySnapshot.mockReturnValue({
      day: '2026-11-29',
      dailyAvailable: true,
    });
  });

  it('preserves previously stored events when their source fails', async () => {
    const repository = new InMemoryEditorialRepository({
      editorialEnabled: true,
      manualDay: false,
    });
    await repository.upsertEvents(normalizeEvents([OLD_FLOW_EVENT]).events);

    const outcome = await refreshEditorialSources(
      repository,
      supabaseWith(
        { data: null, error: { message: 'items timeout' } },
        { data: [LETTER_ROW], error: null }
      ),
      { now: NOW }
    );

    expect(outcome.record.status).toBe('partial');
    expect(outcome.record.sources.flow.status).toBe('error');
    expect(outcome.record.sources.journal.status).toBe('success');
    expect(outcome.record.sources.temple.status).toBe('success');

    const events = await repository.listEvents({ since: '2020-01-01T00:00:00.000Z' });

    expect(events.some((event) => event.identityKey === 'main:flow:old-flow')).toBe(true);
    expect(events.some((event) => event.identityKey === 'main:journal:letter-1')).toBe(true);
    expect(events).toHaveLength(3);
  });

  it('never creates drafts or journal entries during a refresh', async () => {
    const repository = new InMemoryEditorialRepository({
      editorialEnabled: true,
      manualDay: false,
    });

    await refreshEditorialSources(
      repository,
      supabaseWith(
        { data: [], error: { message: 'items timeout' } },
        { data: [LETTER_ROW], error: null }
      ),
      { now: NOW }
    );

    expect(await repository.listRecentDrafts({ since: '2020-01-01T00:00:00.000Z' })).toHaveLength(
      0
    );
    expect(await repository.listJournal()).toHaveLength(0);
  });

  it('marks a fully failed refresh as failed while still recording diagnostics', async () => {
    loader.loadDailySummaryInputs.mockRejectedValueOnce(new Error('temple unavailable'));
    const repository = new InMemoryEditorialRepository({
      editorialEnabled: true,
      manualDay: false,
    });

    const outcome = await refreshEditorialSources(
      repository,
      supabaseWith(
        { data: null, error: { message: 'items timeout' } },
        { data: null, error: { message: 'letters timeout' } }
      ),
      { now: NOW }
    );

    expect(outcome.record.status).toBe('failed');
    expect(outcome.record.storedEventCount).toBe(0);
    expect(outcome.record.sources.flow.status).toBe('error');
    expect(outcome.record.sources.journal.status).toBe('error');
    expect(outcome.record.sources.temple.status).toBe('error');
    expect(await repository.listEvents({ since: '2020-01-01T00:00:00.000Z' })).toHaveLength(0);
  });
});
