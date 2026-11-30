/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const USER_ID = '11111111-1111-4111-8111-111111111111';

const mockIdentity = jest.fn();
const mockInvalidate = jest.fn();
const mockInsert = jest.fn();
const mockSignalSelect = jest.fn();
const mockSignalEq = jest.fn();
const mockSignalMaybeSingle = jest.fn();

const mockSupabase = {
  from: (table: string) => {
    if (table !== 'temple_log') {
      throw new Error(`Unexpected table ${table}`);
    }

    return {
      insert: mockInsert,
      select: mockSignalSelect,
      eq: mockSignalEq,
      maybeSingle: mockSignalMaybeSingle,
    };
  },
};

jest.mock('@/lib/temple/identity', () => ({
  resolveTempleIdentity: (...args: unknown[]) => mockIdentity(...args),
}));

jest.mock('@/lib/temple/feed.server', () => ({
  invalidateTempleFeedCache: () => mockInvalidate(),
  resolveTempleFeed: jest.fn(),
}));

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: () => mockSupabase,
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function makeRequest(body: Record<string, unknown>) {
  return new Request('http://localhost/api/temple_logs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function insertedRow() {
  expect(mockInsert).toHaveBeenCalledTimes(1);

  return (mockInsert.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIdentity.mockResolvedValue(null);
  mockInsert.mockImplementation((row: Record<string, unknown>) => ({
    select: () => ({
      single: async () => ({ data: { id: 'trace-1', ...row }, error: null }),
    }),
  }));

  const signalChain = {
    eq: (...args: unknown[]) => {
      mockSignalEq(...args);
      return signalChain;
    },
    maybeSingle: (...args: unknown[]) => mockSignalMaybeSingle(...args),
  };

  mockSignalSelect.mockImplementation(() => signalChain);
  mockSignalMaybeSingle.mockResolvedValue({ data: null, error: null });
});

describe('POST /api/temple_logs identity attribution', () => {
  it('uses a verified Supabase name and UUID only after explicit opt-in', async () => {
    mockIdentity.mockResolvedValue({
      key: `sb:${USER_ID}`,
      userId: USER_ID,
      displayName: 'Pilgrim',
      source: 'supabase',
      email: 'pilgrim@example.com',
    });

    const response = await POST(
      makeRequest({
        event_type: 'WHISPER',
        message: 'A trace',
        author: 'Mallory',
        show_identity: true,
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      user_id: USER_ID,
      author: 'Pilgrim',
      event_type: 'WHISPER',
      is_public_identity: true,
    });
  });

  it('keeps a verified identity private when consent is absent', async () => {
    mockIdentity.mockResolvedValue({
      key: `sb:${USER_ID}`,
      userId: USER_ID,
      displayName: 'Pilgrim',
      source: 'supabase',
      email: 'pilgrim@example.com',
    });

    const response = await POST(
      makeRequest({
        event_type: 'WHISPER',
        message: 'A trace',
        author: 'Mallory',
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      author: 'Anonymous',
      is_public_identity: false,
    });
  });

  it('attributes a verified Telegram session without inventing a Supabase UUID', async () => {
    mockIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });

    const response = await POST(
      makeRequest({
        event_type: 'ASH',
        message: 'Released a burden',
        author: 'Mallory',
        show_identity: true,
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      user_id: null,
      author: 'Anna',
      event_type: 'ASH',
      is_public_identity: true,
    });
  });

  it('keeps anonymous traces anonymous by default even with a display label', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'MEDITATION',
        message: 'Stayed calm',
        author: 'Mallory',
        metadata: { durationSeconds: 30 },
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      user_id: null,
      author: 'Anonymous',
      is_public_identity: false,
      message: 'Completed 30 seconds of calm.',
    });
  });

  it('accepts an anonymous display label only after explicit opt-in', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'MEDITATION',
        message: 'Stayed calm',
        author: 'Mallory',
        show_identity: true,
        metadata: { durationSeconds: 30 },
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      user_id: null,
      author: 'Mallory',
      is_public_identity: true,
    });
  });

  it('records Absolution as an anonymous completion signal only', async () => {
    mockIdentity.mockResolvedValue({
      key: `sb:${USER_ID}`,
      userId: USER_ID,
      displayName: 'Alice',
      source: 'supabase',
      email: 'alice@example.com',
    });

    const response = await POST(
      makeRequest({
        event_type: 'ABSOLUTION',
        message:
          'Alice confessed: "Lust: Digital voyeurism" and received absolution.',
        author: 'Alice',
        show_identity: true,
      })
    );

    expect(response.status).toBe(201);

    const row = insertedRow();

    expect(row).toMatchObject({
      user_id: null,
      event_type: 'ABSOLUTION',
      author: 'Anonymous',
      is_public_identity: false,
      message: 'Completed the Absolution ritual.',
    });
    expect(JSON.stringify(row)).not.toContain('Lust');
    expect(JSON.stringify(row)).not.toContain('Alice');
    expect(JSON.stringify(row)).not.toContain(USER_ID);
  });

  it('does not accept a Calm trace before the shared completion threshold', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'MEDITATION',
        message: 'Left after a moment',
        author: 'Mallory',
        metadata: { durationSeconds: 5 },
      })
    );

    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('rejects a Calm trace that omits its duration', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'MEDITATION',
        message: 'Stayed calm',
        author: 'Mallory',
      })
    );

    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('keeps a successful ritual when the analytics sink is unavailable', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'ASH',
        message: 'Released a burden',
        author: 'Mallory',
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({ event_type: 'ASH' });
    // The fake client only knows temple_log; analytics tables fail closed.
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it('still rejects event types owned by trusted server routes', async () => {
    for (const eventType of ['VIGIL', 'VIGIL_SPARK', 'CAST', 'TRIBUTE']) {
      const response = await POST(
        makeRequest({
          event_type: eventType,
          message: 'Forged completion',
        })
      );

      expect(response.status).toBe(400);
    }

    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('replays an Absolution completion signal with the same completion key', async () => {
    const existing = {
      id: 'trace-existing',
      event_type: 'ABSOLUTION',
      author: 'Anonymous',
      message: 'Completed the Absolution ritual.',
      created_at: '2026-11-30T10:00:00.000Z',
      audio_url: null,
      is_public_identity: false,
    };

    mockSignalMaybeSingle.mockResolvedValue({ data: existing, error: null });

    const response = await POST(
      makeRequest({
        event_type: 'ABSOLUTION',
        message: 'Completed the Absolution ritual.',
        completion_key: 'completion-key-1234567890',
      })
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      replay: true,
      data: existing,
    });
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('stores a validated signal key on a new Absolution completion', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'ABSOLUTION',
        message: 'Completed the Absolution ritual.',
        completion_key: 'completion-key-1234567890',
      })
    );

    expect(response.status).toBe(201);
    expect(insertedRow()).toMatchObject({
      event_type: 'ABSOLUTION',
      author: 'Anonymous',
      message: 'Completed the Absolution ritual.',
      signal_key: 'completion-key-1234567890',
    });
  });

  it('rejects a completion key on a non-Absolution event', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'ASH',
        message: 'Released a burden',
        completion_key: 'completion-key-1234567890',
      })
    );

    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('rejects a malformed completion key', async () => {
    const response = await POST(
      makeRequest({
        event_type: 'ABSOLUTION',
        message: 'Completed the Absolution ritual.',
        completion_key: 'short',
      })
    );

    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('recovers the existing row when a concurrent signal insert wins the race', async () => {
    const existing = {
      id: 'trace-winner',
      event_type: 'ABSOLUTION',
      author: 'Anonymous',
      message: 'Completed the Absolution ritual.',
      created_at: '2026-11-30T10:00:00.000Z',
      audio_url: null,
      is_public_identity: false,
    };

    mockSignalMaybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: existing, error: null });

    mockInsert.mockImplementation(() => ({
      select: () => ({
        single: async () => ({ data: null, error: { code: '23505' } }),
      }),
    }));

    const response = await POST(
      makeRequest({
        event_type: 'ABSOLUTION',
        message: 'Completed the Absolution ritual.',
        completion_key: 'completion-key-1234567890',
      })
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, replay: true, data: existing });
  });
});
