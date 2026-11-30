/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const USER_ID = '11111111-1111-4111-8111-111111111111';

const mockIdentity = jest.fn();
const mockCastsInsert = jest.fn();
const mockTempleLogInsert = jest.fn();
const mockRpc = jest.fn();

type HeartState = {
  events: Map<string, string>;
  fragments: number;
  lastCastAt: number | null;
};

let heartState: HeartState;

const HEART_AWARD_RPC = 'award_heart_fragments';
const CAST_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function resetHeartState() {
  heartState = {
    events: new Map<string, string>(),
    fragments: 0,
    lastCastAt: null,
  };

  mockRpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name !== HEART_AWARD_RPC) {
      throw new Error(`Unexpected RPC ${name}`);
    }

    const eventId = String(args.p_source_event_id);

    if (heartState.events.has(eventId)) {
      return {
        data: {
          ok: true,
          duplicate: true,
          awarded: false,
          fragmentsAwarded: 0,
          fragments: heartState.fragments,
          total: 100,
          heartId: 'heart-1',
          eventId,
          reason: 'duplicate',
          completedAt: null,
          dailyFragments: 0,
          fragmentIndices: [],
        },
        error: null,
      };
    }

    let awarded = 2;
    let reason = 'awarded';
    const now = Date.now();

    if (
      heartState.lastCastAt !== null &&
      heartState.lastCastAt > now - CAST_COOLDOWN_MS
    ) {
      awarded = 0;
      reason = 'cast_cooldown';
    } else {
      heartState.lastCastAt = now;
    }

    if (awarded > 0) heartState.fragments += awarded;
    heartState.events.set(eventId, 'CAST');

    return {
      data: {
        ok: true,
        duplicate: false,
        awarded: awarded > 0,
        fragmentsAwarded: awarded,
        fragments: heartState.fragments,
        total: 100,
        heartId: 'heart-1',
        eventId,
        reason,
        completedAt: null,
        dailyFragments: awarded,
        fragmentIndices: awarded > 0 ? [0, 1] : [],
      },
      error: null,
    };
  });
}

const mockSupabase = {
  rpc: (...args: unknown[]) => mockRpc(...args),
  from(table: string) {
    if (table === 'casts') return { insert: mockCastsInsert };
    if (table === 'temple_log') return { insert: mockTempleLogInsert };
    if (table === 'temple_identity_links') {
      return {
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      };
    }
    if (table === 'temple_analytics_sessions' || table === 'temple_analytics_events') {
      return { upsert: async () => ({ error: null }) };
    }

    throw new Error(`Unexpected table ${table}`);
  },
};

jest.mock('@/lib/temple/identity', () => ({
  resolveTempleIdentity: (...args: unknown[]) => mockIdentity(...args),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => mockSupabase,
}));

jest.mock('openai', () => {
  const analysis = {
    agency_index: 82,
    archetype: 'UNFRAMED',
    scores: { VOID: 10, STONE: 20, NOISE: 15, UNFRAMED: 80 },
    executive_summary: 'You act from clear intent.',
    structural_weaknesses: 'You still explain the past.',
    core_assets: 'Specific memory and structural thinking.',
    strategic_directive: 'Choose one next action today.',
  };

  return {
    __esModule: true,
    default: jest.fn(() => ({
      chat: {
        completions: {
          create: async () => ({
            choices: [{ message: { content: JSON.stringify(analysis) } }],
          }),
        },
      },
    })),
  };
});

process.env.DEEPSEEK_API_KEY = 'test-deepseek-key';
process.env.CAST_CAPTURE_SECRET = 'cast-route-test-secret';

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function makeRequest(extra: Record<string, unknown> = {}) {
  return new Request('http://localhost/api/cast', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      language: 'en',
      answers: Array.from({ length: 10 }, (_, index) => `answer ${index + 1}`),
      // Client-supplied identity fields must never affect attribution.
      userId: 'forged-user',
      author: 'Mallory',
      ...extra,
    }),
  });
}

function castRow() {
  expect(mockCastsInsert).toHaveBeenCalledTimes(1);

  return (mockCastsInsert.mock.calls[0] as unknown[])[0] as Record<
    string,
    unknown
  >;
}

function logRow() {
  expect(mockTempleLogInsert).toHaveBeenCalledTimes(1);

  return (mockTempleLogInsert.mock.calls[0] as unknown[])[0] as Record<
    string,
    unknown
  >;
}

function rpcCalls() {
  return mockRpc.mock.calls as Array<[string, Record<string, unknown>]>;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetHeartState();
  mockIdentity.mockResolvedValue(null);
  mockCastsInsert.mockImplementation((row: Record<string, unknown>) => ({
    select: () => ({
      maybeSingle: async () => ({
        data: { id: 'cast-1', created_at: '2026-11-25T10:00:00.000Z', ...row },
        error: null,
      }),
    }),
  }));
  mockTempleLogInsert.mockResolvedValue({ error: null });
});

describe('POST /api/cast identity policy', () => {
  it('records a verified Telegram identity without creating a Supabase UUID', async () => {
    mockIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });

    const response = await POST(makeRequest({ show_identity: true }));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.recordId).toBe('cast-1');
    expect(payload).not.toHaveProperty('answers');
    expect(castRow()).toMatchObject({
      user_id: null,
      email: null,
      answers: [],
    });
    expect(logRow()).toMatchObject({
      user_id: null,
      author: 'Anna',
      is_public_identity: true,
    });

    const publicMessage = String(logRow().message ?? '');

    expect(publicMessage).not.toContain('answer 1');
    expect(publicMessage).not.toContain('answer 10');

    expect(rpcCalls()).toHaveLength(1);
    expect(rpcCalls()[0][0]).toBe(HEART_AWARD_RPC);
    expect(rpcCalls()[0][1]).toMatchObject({
      p_owner_type: 'telegram',
      p_owner_id: '100200300',
      p_supabase_user_id: null,
      p_source: 'CAST',
      p_source_event_id: 'cast:cast-1',
    });
    expect(heartState.fragments).toBe(2);
  });

  it('records a verified Supabase identity with its UUID and email', async () => {
    mockIdentity.mockResolvedValue({
      key: `sb:${USER_ID}`,
      userId: USER_ID,
      displayName: 'Pilgrim',
      source: 'supabase',
      email: 'pilgrim@example.com',
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(castRow()).toMatchObject({
      user_id: USER_ID,
      email: 'pilgrim@example.com',
      answers: Array.from({ length: 10 }, (_, index) => `answer ${index + 1}`),
    });
    expect(logRow()).toMatchObject({
      user_id: USER_ID,
      author: 'Anonymous',
      is_public_identity: false,
    });

    expect(rpcCalls()).toHaveLength(1);
    expect(rpcCalls()[0][1]).toMatchObject({
      p_owner_type: 'supabase',
      p_owner_id: USER_ID,
      p_supabase_user_id: USER_ID,
      p_source: 'CAST',
      p_source_event_id: 'cast:cast-1',
    });
    expect(heartState.fragments).toBe(2);
  });

  it('keeps Cast open to anonymous visitors without inventing an identity', async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(castRow()).toMatchObject({
      user_id: null,
      email: null,
      answers: [],
    });
    expect(logRow()).toMatchObject({
      user_id: null,
      author: 'Anonymous',
      is_public_identity: false,
    });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(heartState.fragments).toBe(0);
  });

  it('keeps the Cast chronicle when the heart award is unavailable', async () => {
    mockIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });
    mockRpc.mockRejectedValueOnce(new Error('heart ledger unavailable'));

    const response = await POST(makeRequest());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.recordId).toBe('cast-1');
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockTempleLogInsert).toHaveBeenCalledTimes(1);
    expect(logRow()).toMatchObject({
      event_type: 'CAST',
      author: 'Anonymous',
    });
    expect(heartState.fragments).toBe(0);
  });

  it('awards the first Cast and no second Cast inside the seven-day cooldown', async () => {
    mockIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });

    let record = 0;

    mockCastsInsert.mockImplementation((row: Record<string, unknown>) => ({
      select: () => ({
        maybeSingle: async () => ({
          data: {
            id: `cast-${++record}`,
            created_at: '2026-11-25T10:00:00.000Z',
            ...row,
          },
          error: null,
        }),
      }),
    }));

    expect((await POST(makeRequest())).status).toBe(200);
    expect((await POST(makeRequest())).status).toBe(200);

    expect(rpcCalls()).toHaveLength(2);
    expect(rpcCalls()[0][1].p_source_event_id).toBe('cast:cast-1');
    expect(rpcCalls()[1][1].p_source_event_id).toBe('cast:cast-2');
    expect(heartState.events.size).toBe(2);
    expect(heartState.fragments).toBe(2);
  });

  it('never awards the same Cast record twice', async () => {
    mockIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect((await POST(makeRequest())).status).toBe(200);

    expect(rpcCalls()).toHaveLength(2);
    expect(rpcCalls()[0][1].p_source_event_id).toBe('cast:cast-1');
    expect(rpcCalls()[1][1].p_source_event_id).toBe('cast:cast-1');
    expect(heartState.events.size).toBe(1);
    expect(heartState.fragments).toBe(2);
  });
});

describe('POST /api/cast locales', () => {
  it.each(['en', 'ru', 'de', 'fr', 'es'] as const)(
    'accepts and persists a %s reading',
    async (language) => {
      const response = await POST(makeRequest({ language }));

      expect(response.status).toBe(200);
      expect(castRow()).toMatchObject({ language });
    }
  );

  it('rejects a locale without a Temple dictionary', async () => {
    const response = await POST(makeRequest({ language: 'ar' }));

    expect(response.status).toBe(400);
    expect(mockCastsInsert).not.toHaveBeenCalled();
  });
});
