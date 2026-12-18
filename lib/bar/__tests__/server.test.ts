/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetUser = jest.fn();
const mockFrom = jest.fn();

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: jest.fn(() => ({ from: mockFrom })),
}));

const barServer = require('../server') as {
  formatMessage: (row: Record<string, unknown>) => Record<string, unknown>;
  formatSeat: (
    row: Record<string, unknown>,
    myUserId: string | null,
    revealNames: boolean
  ) => Record<string, unknown>;
  getActiveBan: (supabase: unknown, userId: string) => Promise<Record<string, unknown> | null>;
  isAdminUser: (supabase: unknown, user: { id: string }) => Promise<boolean>;
  requireBarAdmin: (request: Request) => Promise<{ ok: true; user: unknown } | { ok: false }>;
};

function tableHandlers(handlers: Record<string, unknown>) {
  return (table: string) => {
    const result = handlers[table] ?? { data: null, error: null };
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: async () => result,
    };
    return builder;
  };
}

function supabaseWith(handlers: Record<string, unknown>) {
  return { from: tableHandlers(handlers) };
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.ADMIN_USER_IDS;
});

describe('bar server helpers', () => {
  it('marks seats occupied without leaking names to anonymous visitors', () => {
    const row = {
      id: 3,
      user_id: 'user-1',
      display_name: 'Анна Мария',
      taken_at: '2026-12-18T10:00:00Z',
      last_seen_at: '2026-12-18T10:00:00Z',
    };
    expect(barServer.formatSeat(row, null, false)).toEqual({
      id: 3,
      occupied: true,
      name: null,
      initials: 'АМ',
      mine: false,
    });
    expect(barServer.formatSeat(row, 'user-1', true)).toEqual({
      id: 3,
      occupied: true,
      name: 'Анна Мария',
      initials: 'АМ',
      mine: true,
    });
    expect(barServer.formatSeat({ ...row, user_id: null, display_name: null }, null, true)).toEqual(
      {
        id: 3,
        occupied: false,
        name: null,
        initials: null,
        mine: false,
      }
    );
  });

  it('ignores expired bans but keeps active and permanent bans', async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    const active = supabaseWith({
      bar_bans: {
        data: { user_id: 'u1', until: future, reason: 'spam' },
        error: null,
      },
    });
    const expired = supabaseWith({
      bar_bans: { data: { user_id: 'u1', until: past, reason: 'old' }, error: null },
    });
    const forever = supabaseWith({
      bar_bans: { data: { user_id: 'u1', until: null, reason: 'abuse' }, error: null },
    });

    expect(await barServer.getActiveBan(active, 'u1')).toMatchObject({
      reason: 'spam',
    });
    expect(await barServer.getActiveBan(expired, 'u1')).toBeNull();
    expect(await barServer.getActiveBan(forever, 'u1')).toMatchObject({
      reason: 'abuse',
    });
  });

  it('accepts case-insensitive ADMIN roles and explicit ADMIN_USER_IDS', async () => {
    const db = supabaseWith({
      users: { data: { role: ' admin ' }, error: null },
    });
    expect(await barServer.isAdminUser(db, { id: 'u1' })).toBe(true);

    process.env.ADMIN_USER_IDS = 'u1, u2';
    const userDb = supabaseWith({
      users: { data: { role: 'USER' }, error: null },
    });
    expect(await barServer.isAdminUser(userDb, { id: 'u2' })).toBe(true);
    expect(await barServer.isAdminUser(userDb, { id: 'u3' })).toBe(false);
  });

  it('requires a real authenticated admin session', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(
      await barServer.requireBarAdmin(new Request('http://localhost/api/talks/admin'))
    ).toEqual({
      ok: false,
    });

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: {} } },
      error: null,
    });
    mockFrom.mockImplementation(tableHandlers({ users: { data: { role: 'USER' }, error: null } }));
    expect(
      await barServer.requireBarAdmin(new Request('http://localhost/api/talks/admin'))
    ).toEqual({
      ok: false,
    });

    mockFrom.mockImplementation(tableHandlers({ users: { data: { role: 'ADMIN' }, error: null } }));
    const result = await barServer.requireBarAdmin(new Request('http://localhost/api/talks/admin'));
    expect(result.ok).toBe(true);
  });
});
