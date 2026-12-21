/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetBarUser = jest.fn();
const mockGetActiveBan = jest.fn();
const mockGetMySeat = jest.fn();
const mockBarServiceClient = jest.fn();
const mockBroadcastBarMessage = jest.fn();
const afterCallbacks: Array<() => unknown> = [];

jest.mock('next/server', () => ({
  after: (callback: () => unknown) => {
    afterCallbacks.push(callback);
  },
}));

jest.mock('@/lib/bar/broadcast', () => ({
  broadcastBarMessage: (...args: unknown[]) => mockBroadcastBarMessage(...args),
}));

jest.mock('@/lib/bar/piero', () => ({
  triggerPiero: jest.fn(async () => undefined),
}));

jest.mock('@/lib/bar/server', () => ({
  barJson: (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } }),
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

const { POST } = require('../message/route') as {
  POST: (request: Request) => Promise<Response>;
};

const userId = '11111111-1111-4111-8111-111111111111';
const clientId = '22222222-2222-4222-8222-222222222222';
const createdAt = '2026-12-21T12:00:00.000Z';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: clientId,
    user_id: userId,
    seat_id: 1,
    kind: 'guest',
    display_name: 'Анна',
    body: 'привет',
    created_at: createdAt,
    ...overrides,
  };
}

function createFakeSupabase(options: {
  existing?: Array<Record<string, unknown> | null>;
  recent?: Array<{ created_at: string }>;
  insertError?: unknown;
} = {}) {
  const existingQueue = [...(options.existing ?? [])];
  const inserts: Array<Record<string, unknown>> = [];
  const from = (table: string) => {
    const state: {
      action: 'select' | 'insert';
      payload?: Record<string, unknown>;
      filters: Record<string, unknown>;
    } = { action: 'select', filters: {} };
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      state.filters[column] = value;
      return builder;
    };
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.insert = (payload: Record<string, unknown>) => {
      state.action = 'insert';
      state.payload = payload;
      inserts.push(payload);
      return builder;
    };
    builder.maybeSingle = async () => {
      if (table === 'bar_messages' && state.filters.id) {
        const next = existingQueue.length > 0 ? existingQueue.shift() : null;
        return { data: next, error: null };
      }
      return { data: null, error: null };
    };
    builder.single = async () => {
      if (state.action === 'insert') {
        if (options.insertError) return { data: null, error: options.insertError };
        const payload = state.payload ?? {};
        return {
          data: {
            id: payload.id ?? '33333333-3333-4333-8333-333333333333',
            user_id: payload.user_id,
            seat_id: payload.seat_id,
            kind: payload.kind,
            display_name: payload.display_name,
            body: payload.body,
            created_at: createdAt,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };
    builder.then = (
      resolve?: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown
    ) => {
      let result: { data: unknown; error: unknown } = { data: null, error: null };
      if (state.action === 'select' && state.filters.user_id) {
        result = { data: options.recent ?? [], error: null };
      }
      return Promise.resolve(result).then(resolve, reject);
    };
    return builder;
  };
  return {
    inserts,
    supabase: {
      from,
      rpc: jest.fn(async () => ({ data: 1, error: null })),
    },
  };
}

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/talks/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function flushAfterCallbacks() {
  const pending = afterCallbacks.splice(0);
  await Promise.all(pending.map((callback) => callback()));
}

beforeEach(() => {
  jest.clearAllMocks();
  afterCallbacks.length = 0;
  mockGetBarUser.mockResolvedValue({
    id: userId,
    email: 'anna@example.com',
    user_metadata: { name: 'Анна' },
  });
  mockGetActiveBan.mockResolvedValue(null);
  mockGetMySeat.mockResolvedValue({
    id: 1,
    user_id: userId,
    display_name: 'Анна',
    taken_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
  });
  mockBroadcastBarMessage.mockResolvedValue(undefined);
});

describe('POST /api/talks/message idempotency', () => {
  it('persists a new message with the client key as its id and broadcasts it', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(request({ body: '  привет  ', clientId }));
    const json = (await response.json()) as { ok: boolean; message: { id: string; body: string } };

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.message.id).toBe(clientId);
    expect(json.message.body).toBe('привет');
    expect(fake.inserts).toHaveLength(1);
    expect(fake.inserts[0].id).toBe(clientId);

    await flushAfterCallbacks();
    expect(mockBroadcastBarMessage).toHaveBeenCalledTimes(1);
    expect(mockBroadcastBarMessage.mock.calls[0][1]).toMatchObject({
      id: clientId,
      body: 'привет',
    });
  });

  it('returns the saved row on retry without inserting or enforcing rate limit twice', async () => {
    const fake = createFakeSupabase({
      existing: [row()],
      recent: Array.from({ length: 5 }, () => ({ created_at: new Date().toISOString() })),
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(request({ body: 'привет', clientId }));
    const json = (await response.json()) as { ok: boolean; message: { id: string } };

    expect(response.status).toBe(200);
    expect(json.message.id).toBe(clientId);
    expect(fake.inserts).toHaveLength(0);
    await flushAfterCallbacks();
    expect(mockBroadcastBarMessage).not.toHaveBeenCalled();
  });

  it('recovers from a racing duplicate insert by returning the existing row', async () => {
    const fake = createFakeSupabase({
      existing: [null, row()],
      insertError: { code: '23505', message: 'duplicate key value violates unique constraint' },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(request({ body: 'привет', clientId }));
    const json = (await response.json()) as { ok: boolean; message: { id: string } };

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.message.id).toBe(clientId);
    expect(fake.inserts).toHaveLength(1);
  });

  it('rejects invalid client keys and does not let another user claim an id', async () => {
    const fake = createFakeSupabase({ existing: [row({ user_id: 'other-user' })] });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const invalid = await POST(request({ body: 'привет', clientId: 'local-123' }));
    expect(invalid.status).toBe(400);

    const conflict = await POST(request({ body: 'привет', clientId }));
    expect(conflict.status).toBe(409);
    expect(fake.inserts).toHaveLength(0);
  });
});
