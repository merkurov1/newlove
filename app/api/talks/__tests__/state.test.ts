/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetBarUser = jest.fn();
const mockGetActiveBan = jest.fn();
const mockBarServiceClient = jest.fn();
const mockIsAdminUser = jest.fn();
const mockOpportunisticCleanup = jest.fn();
const mockLogBarError = jest.fn();

jest.mock('next/server', () => ({
  after: () => undefined,
}));

jest.mock('@/lib/bar/piero', () => ({
  maybeTriggerSilencePiero: jest.fn(async () => undefined),
}));

jest.mock('@/lib/bar/server', () => ({
  barJson: (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }),
  barServiceClient: () => mockBarServiceClient(),
  displayNameForUser: () => 'Анна',
  formatMessage: (row: Record<string, unknown>) => ({
    id: row.id,
    seatId: row.seat_id,
    kind: row.kind,
    body: row.body,
    name: row.display_name,
    createdAt: row.created_at,
  }),
  formatSeat: (row: Record<string, unknown>, myUserId: string | null, revealNames: boolean) => ({
    id: row.id,
    occupied: row.user_id !== null,
    name: revealNames && row.user_id !== null ? row.display_name : null,
    initials:
      row.user_id !== null && typeof row.display_name === 'string'
        ? row.display_name
            .split(' ')
            .map((part) => part[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()
        : null,
    mine: row.user_id !== null && row.user_id === myUserId,
  }),
  getActiveBan: (...args: unknown[]) => mockGetActiveBan(...args),
  getBarUser: (...args: unknown[]) => mockGetBarUser(...args),
  isAdminUser: (...args: unknown[]) => mockIsAdminUser(...args),
  logBarError: (...args: unknown[]) => mockLogBarError(...args),
  opportunisticCleanup: (...args: unknown[]) => mockOpportunisticCleanup(...args),
}));

type TableResult = { data: unknown; error: unknown };

function createFakeSupabase(results: {
  seats?: TableResult;
  piero?: TableResult;
  messages?: TableResult;
  lastMessage?: TableResult;
  pokes?: TableResult;
}) {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    let maybe = false;
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.gte = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.maybeSingle = async () => {
      maybe = true;
      if (table === 'bar_piero_state') {
        return results.piero ?? { data: null, error: null };
      }
      if (table === 'bar_messages') {
        return results.lastMessage ?? { data: null, error: null };
      }
      return { data: null, error: null };
    };
    builder.then = (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => {
      let result: TableResult = { data: null, error: null };
      if (table === 'bar_seats') result = results.seats ?? { data: [], error: null };
      else if (table === 'bar_messages') result = results.messages ?? { data: [], error: null };
      else if (table === 'bar_pokes') result = results.pokes ?? { data: [], error: null };
      else if (table === 'bar_piero_state') result = results.piero ?? { data: null, error: null };
      void maybe;
      return Promise.resolve(result).then(onFulfilled, onRejected);
    };
    return builder;
  };

  return {
    supabase: {
      from,
      rpc: async () => ({ data: { ok: true }, error: null }),
    },
  };
}

const { GET } = require('../state/route') as {
  GET: (request: Request) => Promise<Response>;
};

const baseRequest = () => new Request('http://localhost/api/talks/state');

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBarUser.mockResolvedValue(null);
  mockGetActiveBan.mockResolvedValue(null);
  mockIsAdminUser.mockResolvedValue(false);
  mockOpportunisticCleanup.mockResolvedValue(undefined);
});

describe('GET /api/talks/state presence and lifecycle', () => {
  it('keeps names hidden for anonymous visitors but still marks occupied seats', async () => {
    const now = new Date().toISOString();
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: {
          data: [
            {
              id: 1,
              user_id: 'u1',
              display_name: 'Анна',
              taken_at: now,
              last_seen_at: now,
            },
            { id: 2, user_id: null, display_name: null, taken_at: null, last_seen_at: null },
          ],
          error: null,
        },
        piero: { data: { id: 1, thinking: false }, error: null },
        lastMessage: { data: null, error: null },
      }).supabase
    );

    const response = await GET(baseRequest());
    const json = (await response.json()) as Record<string, any>;
    expect(response.status).toBe(200);
    expect(json.me).toBeNull();
    expect(json.seats[0]).toEqual({
      id: 1,
      occupied: true,
      name: null,
      initials: 'А',
      mine: false,
    });
    expect(json.seats[1].occupied).toBe(false);
    expect(json.messages).toEqual([]);
    expect(json.piero.awake).toBe(true);
    expect(json.full).toBe(false);
  });

  it('hides expired messages, reveals names to seated guests and returns pokes', async () => {
    const now = Date.now();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    mockGetBarUser.mockResolvedValue({
      id: 'u1',
      email: 'a@example.com',
      user_metadata: { name: 'Анна' },
    });
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: {
          data: [
            {
              id: 2,
              user_id: 'u1',
              display_name: 'Анна',
              taken_at: new Date(now - 60_000).toISOString(),
              last_seen_at: new Date(now - 10_000).toISOString(),
            },
          ],
          error: null,
        },
        piero: {
          data: {
            id: 1,
            thinking: true,
            thinking_since: new Date(now - 2_000).toISOString(),
            calls_this_hour: 1,
            hour_started_at: new Date(now - 1000).toISOString(),
            spent_today_usd: 0,
            day: new Date(now).toISOString().slice(0, 10),
          },
          error: null,
        },
        messages: {
          data: [
            {
              id: 'old',
              user_id: 'u2',
              seat_id: 3,
              kind: 'guest',
              display_name: 'Ольга',
              body: 'старое',
              created_at: new Date(now - 120_000).toISOString(),
            },
            {
              id: 'new',
              user_id: 'u2',
              seat_id: 3,
              kind: 'guest',
              display_name: 'Ольга',
              body: 'свежее',
              created_at: new Date(now - 10_000).toISOString(),
            },
          ],
          error: null,
        },
        pokes: {
          data: [
            {
              id: 'p1',
              from_name: 'Ольга',
              created_at: new Date(now - 5_000).toISOString(),
            },
          ],
          error: null,
        },
      }).supabase
    );

    const response = await GET(baseRequest());
    const json = (await response.json()) as Record<string, any>;
    expect(response.status).toBe(200);
    expect(json.me).toMatchObject({ seatId: 2, name: 'Анна', banned: false });
    expect(json.seats[0].name).toBe('Анна');
    expect(json.seats[0].mine).toBe(true);
    expect(json.messages.map((m: { id: string }) => m.id)).toEqual(['new']);
    expect(json.pokes).toHaveLength(1);
    expect(json.piero).toMatchObject({ awake: true, thinking: true, limited: false });
    nowSpy.mockRestore();
  });

  it('treats stale seats as free and forgets the caller seat', async () => {
    const now = Date.now();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    mockGetBarUser.mockResolvedValue({ id: 'u1', user_metadata: { name: 'Анна' } });
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: {
          data: [
            {
              id: 2,
              user_id: 'u1',
              display_name: 'Анна',
              taken_at: new Date(now - 600_000).toISOString(),
              last_seen_at: new Date(now - 181_000).toISOString(),
            },
          ],
          error: null,
        },
        piero: {
          data: { id: 1, thinking: false, calls_this_hour: 0, spent_today_usd: 0 },
          error: null,
        },
        messages: { data: [], error: null },
      }).supabase
    );

    const response = await GET(baseRequest());
    const json = (await response.json()) as Record<string, any>;
    expect(json.me.seatId).toBeNull();
    expect(json.seats[0]).toMatchObject({ occupied: false, name: null, initials: null });
    expect(json.piero.awake).toBe(false);
    nowSpy.mockRestore();
  });

  it('hides names, messages and pokes from banned users but reports the ban', async () => {
    const now = new Date().toISOString();
    mockGetBarUser.mockResolvedValue({ id: 'u1', user_metadata: { name: 'Анна' } });
    mockGetActiveBan.mockResolvedValue({ user_id: 'u1', until: null });
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: {
          data: [
            {
              id: 2,
              user_id: 'u1',
              display_name: 'Анна',
              taken_at: now,
              last_seen_at: now,
            },
          ],
          error: null,
        },
        piero: { data: { id: 1, thinking: false }, error: null },
        lastMessage: { data: null, error: null },
      }).supabase
    );

    const response = await GET(baseRequest());
    const json = (await response.json()) as Record<string, any>;
    expect(json.me.banned).toBe(true);
    expect(json.seats[0].name).toBeNull();
    expect(json.messages).toEqual([]);
    expect(json.pokes).toEqual([]);
  });

  it('reports limited Piero without pretending he is thinking', async () => {
    const now = Date.now();
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: {
          data: [
            {
              id: 1,
              user_id: 'u2',
              display_name: 'Ольга',
              taken_at: new Date(now).toISOString(),
              last_seen_at: new Date(now).toISOString(),
            },
          ],
          error: null,
        },
        piero: {
          data: {
            id: 1,
            thinking: false,
            calls_this_hour: 30,
            hour_started_at: new Date(now - 60_000).toISOString(),
            spent_today_usd: 0,
            day: new Date(now).toISOString().slice(0, 10),
          },
          error: null,
        },
        lastMessage: { data: null, error: null },
      }).supabase
    );

    const response = await GET(baseRequest());
    const json = (await response.json()) as Record<string, any>;
    expect(json.piero).toEqual({ awake: true, thinking: false, limited: true });
  });

  it('returns bar_unavailable when the database query fails', async () => {
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        seats: { data: null, error: { message: 'relation bar_seats does not exist' } },
        piero: { data: null, error: null },
      }).supabase
    );
    const response = await GET(baseRequest());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'bar_unavailable' });
    expect(mockLogBarError).toHaveBeenCalled();
  });
});
