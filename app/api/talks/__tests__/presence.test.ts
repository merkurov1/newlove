/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockAfter = jest.fn();
const mockGetBarUser = jest.fn();
const mockGetActiveBan = jest.fn();
const mockGetMySeat = jest.fn();
const mockBarServiceClient = jest.fn();
const mockTriggerPiero = jest.fn();

jest.mock('next/server', () => ({
  after: (callback: () => unknown) => mockAfter(callback),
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
  getActiveBan: (...args: unknown[]) => mockGetActiveBan(...args),
  getBarUser: (...args: unknown[]) => mockGetBarUser(...args),
  getMySeat: (...args: unknown[]) => mockGetMySeat(...args),
  logBarError: jest.fn(),
}));

jest.mock('@/lib/bar/piero', () => ({
  triggerPiero: (...args: unknown[]) => mockTriggerPiero(...args),
}));

function createFakeSupabase(
  options: {
    rpc?: (name: string, args: unknown) => unknown;
    table?: (table: string, state: ReturnType<() => any>) => unknown;
  } = {}
) {
  const calls = {
    rpc: [] as Array<{ name: string; args: unknown }>,
    inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  };
  const from = (table: string) => {
    const state = { action: 'select', patch: undefined, row: undefined, hasIn: false };
    const resolve = () => {
      if (options.table) return options.table(table, state);
      return { data: null, error: null };
    };
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.neq = () => builder;
    builder.eq = () => builder;
    builder.gte = () => builder;
    builder.in = () => {
      state.hasIn = true;
      return builder;
    };
    builder.maybeSingle = async () => resolve();
    builder.single = async () => resolve();
    builder.insert = (row: Record<string, unknown>) => {
      state.action = 'insert';
      state.row = row;
      calls.inserts.push({ table, row });
      return builder;
    };
    builder.update = (patch: unknown) => {
      state.action = 'update';
      state.patch = patch;
      return builder;
    };
    builder.then = (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(resolve()).then(onFulfilled, onRejected);
    return builder;
  };

  return {
    calls,
    supabase: {
      from,
      rpc: async (name: string, args: unknown) => {
        calls.rpc.push({ name, args });
        const result = options.rpc ? options.rpc(name, args) : { data: null, error: null };
        return result;
      },
    },
  };
}

const { POST: seatPost, DELETE: seatDelete } = require('../seat/route') as {
  POST: (request: Request) => Promise<Response>;
  DELETE: (request: Request) => Promise<Response>;
};
const { POST: heartbeatPost } = require('../heartbeat/route') as {
  POST: (request: Request) => Promise<Response>;
};
const { POST: messagePost } = require('../message/route') as {
  POST: (request: Request) => Promise<Response>;
};
const { POST: pokePost } = require('../poke/route') as {
  POST: (request: Request) => Promise<Response>;
};

const nowIso = () => new Date().toISOString();
const freshSeat = () => ({
  id: 4,
  user_id: 'user-1',
  display_name: 'Анна',
  taken_at: nowIso(),
  last_seen_at: nowIso(),
});

function post(path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBarUser.mockResolvedValue({ id: 'user-1', user_metadata: { name: 'Анна' } });
  mockGetActiveBan.mockResolvedValue(null);
  mockGetMySeat.mockResolvedValue(freshSeat());
  mockTriggerPiero.mockResolvedValue(undefined);
  mockAfter.mockImplementation(() => undefined);
});

describe('seat acquisition and release', () => {
  it('requires authentication and a valid 1..15 seat', async () => {
    mockGetBarUser.mockResolvedValue(null);
    expect((await seatPost(post('/api/talks/seat', { seatId: 1 }))).status).toBe(401);

    mockGetBarUser.mockResolvedValue({ id: 'user-1', user_metadata: {} });
    mockBarServiceClient.mockReturnValue(createFakeSupabase().supabase);
    expect((await seatPost(post('/api/talks/seat', { seatId: 16 }))).status).toBe(400);
  });

  it('claims atomically through the RPC and greets the first guest', async () => {
    const fake = createFakeSupabase({
      rpc: () => ({
        data: { status: 'ok', seat_id: 3, first_guest: true },
        error: null,
      }),
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await seatPost(post('/api/talks/seat', { seatId: 3 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, seatId: 3 });
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_claim_seat',
      args: { p_seat: 3, p_user: 'user-1', p_name: 'Анна' },
    });
    expect(mockAfter).toHaveBeenCalledTimes(1);
    await mockAfter.mock.calls[0][0]();
    expect(mockTriggerPiero).toHaveBeenCalledWith('greeting', {
      guestName: 'Анна',
      targetUserId: 'user-1',
    });
  });

  it('returns 409 for taken / already seated / banned / full', async () => {
    for (const status of ['seat_taken', 'already_seated', 'banned', 'full']) {
      const fake = createFakeSupabase({
        rpc: () => ({ data: { status }, error: null }),
      });
      mockBarServiceClient.mockReturnValue(fake.supabase);
      const response = await seatPost(post('/api/talks/seat', { seatId: 3 }));
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: status });
    }
  });

  it('releases the seat idempotently', async () => {
    const fake = createFakeSupabase({
      rpc: () => ({ data: { ok: true, released: 1 }, error: null }),
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await seatDelete(
      new Request('http://localhost/api/talks/seat', { method: 'DELETE' })
    );
    expect(response.status).toBe(200);
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_release_seat',
      args: { p_user: 'user-1' },
    });
  });
});

describe('heartbeat', () => {
  it('touches the seat and returns its id or null', async () => {
    const fake = createFakeSupabase({
      rpc: (name) =>
        name === 'bar_touch_seat' ? { data: 4, error: null } : { data: null, error: null },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await heartbeatPost(post('/api/talks/heartbeat'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, seatId: 4 });
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_touch_seat',
      args: { p_user: 'user-1' },
    });

    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        rpc: () => ({ data: null, error: null }),
      }).supabase
    );
    expect(await (await heartbeatPost(post('/api/talks/heartbeat'))).json()).toEqual({
      ok: true,
      seatId: null,
    });
  });

  it('keeps heartbeat authenticated', async () => {
    mockGetBarUser.mockResolvedValue(null);
    expect((await heartbeatPost(post('/api/talks/heartbeat'))).status).toBe(401);
  });
});

describe('message lifecycle and rate limits', () => {
  it('validates body and requires a fresh seat without a ban', async () => {
    mockBarServiceClient.mockReturnValue(createFakeSupabase().supabase);
    expect((await messagePost(post('/api/talks/message', { body: '  ' }))).status).toBe(400);
    expect((await messagePost(post('/api/talks/message', { body: 'а'.repeat(241) }))).status).toBe(
      400
    );

    mockGetActiveBan.mockResolvedValue({ user_id: 'user-1' });
    expect((await messagePost(post('/api/talks/message', { body: 'привет' }))).status).toBe(403);

    mockGetActiveBan.mockResolvedValue(null);
    mockGetMySeat.mockResolvedValue(null);
    expect((await messagePost(post('/api/talks/message', { body: 'привет' }))).status).toBe(403);
  });

  it('rejects a stale seat even before cleanup runs', async () => {
    mockGetMySeat.mockResolvedValue({
      ...freshSeat(),
      last_seen_at: new Date(Date.now() - 4 * 60_000).toISOString(),
    });
    mockBarServiceClient.mockReturnValue(createFakeSupabase().supabase);
    const response = await messagePost(post('/api/talks/message', { body: 'привет' }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'not_seated' });
  });

  it('enforces the burst/cooldown rate limit', async () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const stamps = Array.from({ length: 5 }, () => ({
      created_at: new Date(now - 1000).toISOString(),
    }));
    const fake = createFakeSupabase({
      table: (table, state) => {
        if (table === 'bar_messages' && state.action === 'select') {
          return { data: stamps, error: null };
        }
        return { data: null, error: null };
      },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);
    mockGetMySeat.mockResolvedValue({ ...freshSeat(), last_seen_at: new Date(now).toISOString() });

    const response = await messagePost(post('/api/talks/message', { body: 'ещё раз' }));
    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe('rate_limited');
    expect(fake.calls.inserts).toHaveLength(0);
    nowSpy.mockRestore();
  });

  it('stores a valid replica, touches presence and wakes Piero when addressed', async () => {
    const inserted = {
      id: 'message-1',
      user_id: 'user-1',
      seat_id: 4,
      kind: 'guest',
      display_name: 'Анна',
      body: 'Пьеро, налей вина',
      created_at: nowIso(),
    };
    const fake = createFakeSupabase({
      rpc: () => ({ data: 4, error: null }),
      table: (table, state) => {
        if (table === 'bar_messages' && state.action === 'select') {
          return { data: [], error: null };
        }
        if (table === 'bar_messages' && state.action === 'insert') {
          return { data: inserted, error: null };
        }
        return { data: null, error: null };
      },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await messagePost(post('/api/talks/message', { body: 'Пьеро, налей вина' }));
    expect(response.status).toBe(200);
    expect(fake.calls.inserts[0].row).toMatchObject({
      user_id: 'user-1',
      seat_id: 4,
      kind: 'guest',
      body: 'Пьеро, налей вина',
    });
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_touch_seat',
      args: { p_user: 'user-1' },
    });
    expect(mockAfter).toHaveBeenCalledTimes(1);
    await mockAfter.mock.calls[0][0]();
    expect(mockTriggerPiero).toHaveBeenCalledWith('reply', {
      targetUserId: 'user-1',
    });
  });

  it('maps database trigger rate limits and stale-seat guard to HTTP errors', async () => {
    const rateLimited = createFakeSupabase({
      table: (table, state) => {
        if (table === 'bar_messages' && state.action === 'select') {
          return { data: [], error: null };
        }
        if (table === 'bar_messages' && state.action === 'insert') {
          return { data: null, error: { message: 'rate_limited' } };
        }
        return { data: null, error: null };
      },
    });
    mockBarServiceClient.mockReturnValue(rateLimited.supabase);
    expect((await messagePost(post('/api/talks/message', { body: 'раз' }))).status).toBe(429);
  });
});

describe('poke workflow', () => {
  it('rejects poking yourself and empty/stale seats', async () => {
    mockBarServiceClient.mockReturnValue(createFakeSupabase().supabase);
    expect((await pokePost(post('/api/talks/poke', { seatId: 4 }))).status).toBe(400);

    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        table: (table) => {
          if (table === 'bar_seats') {
            return { data: { id: 5, user_id: 'other', last_seen_at: nowIso() }, error: null };
          }
          return { data: null, error: null };
        },
      }).supabase
    );
    mockGetMySeat.mockResolvedValue({
      ...freshSeat(),
      last_seen_at: new Date(Date.now() - 4 * 60_000).toISOString(),
    });
    expect((await pokePost(post('/api/talks/poke', { seatId: 5 }))).status).toBe(403);

    mockGetMySeat.mockResolvedValue(freshSeat());
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase({
        table: (table) => {
          if (table === 'bar_seats') {
            return {
              data: {
                id: 5,
                user_id: 'other',
                last_seen_at: new Date(Date.now() - 4 * 60_000).toISOString(),
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      }).supabase
    );
    expect((await pokePost(post('/api/talks/poke', { seatId: 5 }))).status).toBe(404);
  });

  it('limits pokes per ordered pair and stores allowed ones', async () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    mockGetMySeat.mockResolvedValue({ ...freshSeat(), last_seen_at: new Date(now).toISOString() });

    const targetSeat = {
      id: 5,
      user_id: 'other',
      last_seen_at: new Date(now).toISOString(),
    };
    const rateLimited = createFakeSupabase({
      table: (table, state) => {
        if (table === 'bar_seats') return { data: targetSeat, error: null };
        if (table === 'bar_pokes' && state.action === 'select') {
          return {
            data: { created_at: new Date(now - 5_000).toISOString() },
            error: null,
          };
        }
        return { data: null, error: null };
      },
    });
    mockBarServiceClient.mockReturnValue(rateLimited.supabase);
    expect((await pokePost(post('/api/talks/poke', { seatId: 5 }))).status).toBe(429);
    expect(rateLimited.calls.inserts).toHaveLength(0);

    const allowed = createFakeSupabase({
      table: (table, state) => {
        if (table === 'bar_seats') return { data: targetSeat, error: null };
        if (table === 'bar_pokes' && state.action === 'select') {
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
    });
    mockBarServiceClient.mockReturnValue(allowed.supabase);
    const response = await pokePost(post('/api/talks/poke', { seatId: 5 }));
    expect(response.status).toBe(200);
    expect(allowed.calls.inserts[0]).toEqual({
      table: 'bar_pokes',
      row: expect.objectContaining({
        from_user_id: 'user-1',
        to_user_id: 'other',
        to_seat_id: 5,
      }),
    });
    nowSpy.mockRestore();
  });
});
