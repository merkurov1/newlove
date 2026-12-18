/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetBarUser = jest.fn();
const mockGetActiveBan = jest.fn();
const mockBarServiceClient = jest.fn();

jest.mock('@/lib/bar/server', () => ({
  barJson: (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }),
  barServiceClient: () => mockBarServiceClient(),
  getActiveBan: (...args: unknown[]) => mockGetActiveBan(...args),
  getBarUser: (...args: unknown[]) => mockGetBarUser(...args),
  logBarError: jest.fn(),
}));

type TableHandler = (
  table: string,
  state: { action: string; row?: Record<string, unknown> }
) => { data: unknown; error: unknown };

function createFakeSupabase(tableHandler: TableHandler) {
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const from = (table: string) => {
    const state: { action: string; row?: Record<string, unknown> } = {
      action: 'select',
    };
    const resolve = () => tableHandler(table, state);
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.maybeSingle = async () => resolve();
    builder.single = async () => resolve();
    builder.insert = (row: Record<string, unknown>) => {
      state.action = 'insert';
      state.row = row;
      inserts.push({ table, row });
      return builder;
    };
    return builder;
  };
  return { supabase: { from }, inserts };
}

const { POST } = require('../report/route') as {
  POST: (request: Request) => Promise<Response>;
};

const targetId = '22222222-2222-4222-8222-222222222222';
const messageId = '66666666-6666-4666-8666-666666666666';

function post(body: unknown): Request {
  return new Request('http://localhost/api/talks/report', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBarUser.mockResolvedValue({ id: 'reporter-1', user_metadata: {} });
  mockGetActiveBan.mockResolvedValue(null);
  delete process.env.REPORT_WEBHOOK_URL;
});

describe('POST /api/talks/report', () => {
  it('requires auth, a payload and a valid target', async () => {
    mockGetBarUser.mockResolvedValue(null);
    expect((await POST(post({ targetSeatId: 4 }))).status).toBe(401);

    mockGetBarUser.mockResolvedValue({ id: 'reporter-1' });
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase(() => ({ data: null, error: null })).supabase
    );
    expect((await POST(post({}))).status).toBe(400);
    expect((await POST(post({ targetSeatId: 99 }))).status).toBe(400);
    expect((await POST(post({ messageId: 'not-uuid' }))).status).toBe(400);
  });

  it('records a message report with target user, seat and message snapshot', async () => {
    const fake = createFakeSupabase((table, state) => {
      if (table === 'bar_messages') {
        return {
          data: {
            id: messageId,
            user_id: targetId,
            seat_id: 4,
            kind: 'guest',
            display_name: 'Ольга',
            body: 'грубое сообщение',
            created_at: '2026-12-18T12:00:00.000Z',
          },
          error: null,
        };
      }
      if (table === 'bar_reports' && state.action === 'insert') {
        return {
          data: { id: 'report-1', created_at: '2026-12-18T12:01:00.000Z' },
          error: null,
        };
      }
      return { data: null, error: null };
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(post({ messageId, targetSeatId: 4, reason: 'оскорбление' }));
    expect(response.status).toBe(200);
    expect(fake.inserts[0].row).toMatchObject({
      reporter_id: 'reporter-1',
      target_user_id: targetId,
      target_seat_id: 4,
      message_id: messageId,
      reason: 'оскорбление',
      message_body: 'грубое сообщение',
      message_display_name: 'Ольга',
    });
  });

  it('does not blame the current occupant of a vanished message seat', async () => {
    const fake = createFakeSupabase((table, state) => {
      if (table === 'bar_messages') return { data: null, error: null };
      if (table === 'bar_reports' && state.action === 'insert') {
        return {
          data: { id: 'report-2', created_at: '2026-12-18T12:01:00.000Z' },
          error: null,
        };
      }
      return { data: null, error: null };
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(post({ messageId, targetSeatId: 4 }));
    expect(response.status).toBe(200);
    expect(fake.inserts[0].row).toMatchObject({
      target_user_id: null,
      message_id: null,
      target_seat_id: 4,
    });
  });

  it('rejects reporting non-guest messages and reporting an empty seat', async () => {
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase((table) => {
        if (table === 'bar_messages') {
          return {
            data: { id: messageId, user_id: null, kind: 'piero' },
            error: null,
          };
        }
        return { data: null, error: null };
      }).supabase
    );
    expect((await POST(post({ messageId }))).status).toBe(400);

    mockBarServiceClient.mockReturnValue(
      createFakeSupabase((table) => {
        if (table === 'bar_seats') {
          return { data: { user_id: null }, error: null };
        }
        return { data: null, error: null };
      }).supabase
    );
    expect((await POST(post({ targetSeatId: 4 }))).status).toBe(404);
  });

  it('resolves a seat report to its occupant', async () => {
    const fake = createFakeSupabase((table, state) => {
      if (table === 'bar_seats') {
        return { data: { user_id: targetId }, error: null };
      }
      if (table === 'bar_reports' && state.action === 'insert') {
        return {
          data: { id: 'report-3', created_at: '2026-12-18T12:01:00.000Z' },
          error: null,
        };
      }
      return { data: null, error: null };
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(post({ targetSeatId: 4, reason: 'шум' }));
    expect(response.status).toBe(200);
    expect(fake.inserts[0].row).toMatchObject({
      target_user_id: targetId,
      target_seat_id: 4,
      message_id: null,
    });
  });

  it('falls back to the base report columns before the additive migration is applied', async () => {
    let inserts = 0;
    const fake = createFakeSupabase((table, state) => {
      if (table === 'bar_messages') {
        return {
          data: {
            id: messageId,
            user_id: targetId,
            seat_id: 4,
            kind: 'guest',
            display_name: 'Ольга',
            body: 'текст',
            created_at: '2026-12-18T12:00:00.000Z',
          },
          error: null,
        };
      }
      if (table === 'bar_reports' && state.action === 'insert') {
        inserts += 1;
        if (inserts === 1) {
          return {
            data: null,
            error: { message: 'column message_body does not exist' },
          };
        }
        return {
          data: { id: 'report-4', created_at: '2026-12-18T12:01:00.000Z' },
          error: null,
        };
      }
      return { data: null, error: null };
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    const response = await POST(post({ messageId }));
    expect(response.status).toBe(200);
    expect(fake.inserts).toHaveLength(2);
    expect(fake.inserts[1].row).not.toHaveProperty('message_body');
  });

  it('blocks banned reporters', async () => {
    mockGetActiveBan.mockResolvedValue({ user_id: 'reporter-1' });
    mockBarServiceClient.mockReturnValue(
      createFakeSupabase(() => ({ data: null, error: null })).supabase
    );
    expect((await POST(post({ targetSeatId: 4 }))).status).toBe(403);
  });
});
