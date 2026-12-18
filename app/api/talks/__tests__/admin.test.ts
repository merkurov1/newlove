/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockRequireBarAdmin = jest.fn();
const mockBarServiceClient = jest.fn();
const mockLogBarError = jest.fn();

jest.mock('@/lib/bar/server', () => ({
  barJson: (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }),
  barServiceClient: () => mockBarServiceClient(),
  logBarError: (...args: unknown[]) => mockLogBarError(...args),
  requireBarAdmin: (...args: unknown[]) => mockRequireBarAdmin(...args),
  safePublicName: (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : null,
}));

jest.mock('@/lib/bar/piero', () => ({
  isPieroModelConfigured: () => true,
}));

type Handler = (state: { hasIn: boolean }) => { data: unknown; error: unknown };

function createFakeSupabase(handlers: Record<string, Handler | undefined> = {}) {
  const calls = {
    rpc: [] as Array<{ name: string; args: unknown }>,
    updates: [] as Array<{
      table: string;
      patch: Record<string, unknown>;
      filters: Record<string, unknown>;
    }>,
    deletes: [] as Array<{ table: string; filters: Record<string, unknown> }>,
    upserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  };

  const from = (table: string) => {
    const state = { hasIn: false, filters: {} as Record<string, unknown> };
    const resolve = () => {
      const handler = handlers[table];
      return handler ? handler(state) : { data: null, error: null };
    };
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.not = () => builder;
    builder.eq = (column: string, value: unknown) => {
      state.filters[column] = value;
      return builder;
    };
    builder.in = () => {
      state.hasIn = true;
      return builder;
    };
    builder.maybeSingle = async () => resolve();
    builder.single = async () => resolve();
    builder.update = (patch: Record<string, unknown>) => {
      calls.updates.push({ table, patch, filters: state.filters });
      return builder;
    };
    builder.delete = () => {
      calls.deletes.push({ table, filters: state.filters });
      return builder;
    };
    builder.upsert = (row: Record<string, unknown>) => {
      calls.upserts.push({ table, row });
      return builder;
    };
    builder.then = (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(resolve()).then(onFulfilled, onRejected);
    return builder;
  };

  const supabase = {
    from,
    rpc: async (name: string, args: unknown) => {
      calls.rpc.push({ name, args });
      return { data: { ok: true }, error: null };
    },
  };
  return { supabase, calls };
}

const { GET, POST } = require('../admin/route') as {
  GET: (request: Request) => Promise<Response>;
  POST: (request: Request) => Promise<Response>;
};

const adminUserId = '11111111-1111-4111-8111-111111111111';
const targetUserId = '22222222-2222-4222-8222-222222222222';
const reporterId = '33333333-3333-4333-8333-333333333333';
const banUserId = '44444444-4444-4444-8444-444444444444';
const reportId = '55555555-5555-4555-8555-555555555555';
const messageId = '66666666-6666-4666-8666-666666666666';

function request(path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function authAdmin() {
  mockRequireBarAdmin.mockResolvedValue({
    ok: true,
    user: { id: adminUserId, email: 'admin@example.com', user_metadata: {} },
  });
}

function sampleSupabase() {
  const now = new Date();
  const fake = createFakeSupabase({
    bar_reports: () => ({
      data: [
        {
          id: reportId,
          reporter_id: reporterId,
          target_user_id: targetUserId,
          target_seat_id: 4,
          message_id: messageId,
          reason: 'грубость у стойки',
          created_at: now.toISOString(),
          resolved_at: null,
          resolution: null,
        },
      ],
      error: null,
    }),
    bar_seats: () => ({
      data: [
        {
          id: 4,
          user_id: targetUserId,
          display_name: 'Ольга',
          taken_at: now.toISOString(),
          last_seen_at: now.toISOString(),
        },
      ],
      error: null,
    }),
    bar_bans: () => ({
      data: [
        {
          user_id: banUserId,
          until: null,
          reason: 'спам',
          created_at: now.toISOString(),
        },
      ],
      error: null,
    }),
    bar_piero_state: () => ({
      data: {
        id: 1,
        thinking: false,
        thinking_since: null,
        last_silence_at: null,
        calls_this_hour: 2,
        hour_started_at: now.toISOString(),
        spent_today_usd: 0.25,
        day: now.toISOString().slice(0, 10),
        last_error_at: now.toISOString(),
        last_error_code: 'http_503',
      },
      error: null,
    }),
    bar_messages: (state) => ({
      data: state.hasIn
        ? [
            {
              id: messageId,
              user_id: targetUserId,
              seat_id: 4,
              kind: 'guest',
              display_name: 'Ольга',
              body: 'Ты мне надоел',
              created_at: now.toISOString(),
            },
          ]
        : [
            {
              id: messageId,
              kind: 'guest',
              seat_id: 4,
              display_name: 'Ольга',
              body: 'Ты мне надоел',
              created_at: now.toISOString(),
            },
          ],
      error: null,
    }),
    users: () => ({
      data: [
        {
          id: reporterId,
          name: 'Иван',
          username: 'ivan',
          email: 'secret@example.com',
        },
        {
          id: banUserId,
          name: 'Пётр',
          username: 'petr',
          email: 'petr@example.com',
        },
      ],
      error: null,
    }),
  });
  mockBarServiceClient.mockReturnValue(fake.supabase);
  return fake;
}

beforeEach(() => {
  jest.clearAllMocks();
  authAdmin();
});

describe('GET /api/talks/admin', () => {
  it('rejects non-admins before touching the database', async () => {
    mockRequireBarAdmin.mockResolvedValue({ ok: false });
    const response = await GET(request('/api/talks/admin'));
    expect(response.status).toBe(403);
    expect(mockBarServiceClient).not.toHaveBeenCalled();
  });

  it('returns resolved names, message context, occupied seats, bans and ops', async () => {
    sampleSupabase();
    const response = await GET(request('/api/talks/admin'));
    const json = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(200);
    expect(json.reports[0]).toMatchObject({
      reporterName: 'Иван',
      targetName: 'Ольга',
      reason: 'грубость у стойки',
      messageBody: 'Ты мне надоел',
      messageAuthorName: 'Ольга',
      targetSeatId: 4,
    });
    expect(json.seats[0]).toMatchObject({
      id: 4,
      userId: targetUserId,
      name: 'Ольга',
      fresh: true,
    });
    expect(json.bans[0]).toMatchObject({
      userId: banUserId,
      name: 'Пётр',
      active: true,
    });
    expect(json.ops.occupancy).toEqual({ occupied: 1, total: 15 });
    expect(json.ops.sessions.active).toBe(1);
    expect(json.ops.piero).toMatchObject({
      state: 'awake',
      callsThisHour: 2,
      spentTodayUsd: 0.25,
      lastErrorCode: 'http_503',
      modelConfigured: true,
    });
    expect(json.ops.recentActivity.messages[0].body).toBe('Ты мне надоел');
    expect(JSON.stringify(json)).not.toContain('secret@example.com');
    expect(JSON.stringify(json)).not.toContain('petr@example.com');
  });
});

describe('POST /api/talks/admin', () => {
  it('rejects non-admin mutations', async () => {
    mockRequireBarAdmin.mockResolvedValue({ ok: false });
    const response = await POST(
      request('/api/talks/admin', { action: 'kick', userId: targetUserId })
    );
    expect(response.status).toBe(403);
    expect(mockBarServiceClient).not.toHaveBeenCalled();
  });

  it('kicks a guest, releases the seat and resolves the attached report', async () => {
    const fake = sampleSupabase();
    const response = await POST(
      request('/api/talks/admin', {
        action: 'kick',
        userId: targetUserId,
        reportId,
      })
    );
    expect(response.status).toBe(200);
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_release_seat',
      args: { p_user: targetUserId },
    });
    expect(fake.calls.updates).toContainEqual(
      expect.objectContaining({
        table: 'bar_reports',
        patch: expect.objectContaining({ resolution: 'kicked' }),
        filters: { id: reportId },
      })
    );
  });

  it('bans a guest with a future expiry and releases the seat', async () => {
    const fake = sampleSupabase();
    const until = new Date(Date.now() + 86_400_000).toISOString();
    const response = await POST(
      request('/api/talks/admin', {
        action: 'ban',
        userId: targetUserId,
        until,
        reason: 'спам',
        reportId,
      })
    );
    expect(response.status).toBe(200);
    expect(fake.calls.upserts).toContainEqual({
      table: 'bar_bans',
      row: expect.objectContaining({
        user_id: targetUserId,
        until,
        reason: 'спам',
        created_by: adminUserId,
      }),
    });
    expect(fake.calls.rpc).toContainEqual({
      name: 'bar_release_seat',
      args: { p_user: targetUserId },
    });
  });

  it('rejects self-ban and past/expired ban timestamps', async () => {
    sampleSupabase();
    const self = await POST(
      request('/api/talks/admin', {
        action: 'ban',
        userId: adminUserId,
      })
    );
    expect(self.status).toBe(400);
    expect(await self.json()).toEqual({ error: 'cannot_ban_self' });

    const past = await POST(
      request('/api/talks/admin', {
        action: 'ban',
        userId: targetUserId,
        until: new Date(Date.now() - 60_000).toISOString(),
      })
    );
    expect(past.status).toBe(400);
    expect(await past.json()).toEqual({ error: 'invalid_until' });
  });

  it('unbans by deleting the ban row', async () => {
    const fake = sampleSupabase();
    const response = await POST(
      request('/api/talks/admin', { action: 'unban', userId: banUserId })
    );
    expect(response.status).toBe(200);
    expect(fake.calls.deletes).toContainEqual({
      table: 'bar_bans',
      filters: { user_id: banUserId },
    });
  });

  it('resolves a report directly and validates its id', async () => {
    const fake = sampleSupabase();
    const invalid = await POST(request('/api/talks/admin', { action: 'resolve', reportId: 'bad' }));
    expect(invalid.status).toBe(400);

    const response = await POST(
      request('/api/talks/admin', {
        action: 'resolve',
        reportId,
        resolution: 'dismissed',
      })
    );
    expect(response.status).toBe(200);
    expect(fake.calls.updates).toContainEqual(
      expect.objectContaining({
        table: 'bar_reports',
        patch: expect.objectContaining({
          resolution: 'dismissed',
          resolved_by: adminUserId,
        }),
        filters: { id: reportId },
      })
    );
  });

  it('rejects invalid actions', async () => {
    const response = await POST(request('/api/talks/admin', { action: 'nuke' }));
    expect(response.status).toBe(400);
  });
});
