/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockIdentity = jest.fn();
const mockClaim = jest.fn();
const mockStatus = jest.fn();
const mockNotify = jest.fn();
const mockRpc = jest.fn();
let analyticsFails = false;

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
    const source = String(args.p_source);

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

    let awarded = source === 'CAST' ? 2 : 1;
    let reason = 'awarded';
    const now = Date.now();

    if (
      source === 'CAST' &&
      heartState.lastCastAt !== null &&
      heartState.lastCastAt > now - CAST_COOLDOWN_MS
    ) {
      awarded = 0;
      reason = 'cast_cooldown';
    } else if (source === 'CAST') {
      heartState.lastCastAt = now;
    }

    if (awarded > 0) heartState.fragments += awarded;
    heartState.events.set(eventId, source);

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
        fragmentIndices: awarded > 0 ? [0] : [],
      },
      error: null,
    };
  });
}

jest.mock('@/lib/vigil/identity', () => ({
  resolveVigilIdentity: (...args: unknown[]) => mockIdentity(...args),
}));

jest.mock('@/lib/vigil/claim', () => ({
  claimVigilSpark: (...args: unknown[]) => mockClaim(...args),
  getVigilSparkStatus: (...args: unknown[]) => mockStatus(...args),
}));

jest.mock('@/lib/vigil/channelNotification', () => ({
  notifyVigilChannelSpark: (...args: unknown[]) => mockNotify(...args),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) => {
      if (table === 'vigil_hearts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 1, owner_name: 'Anna', last_lit_at: '2026-11-04T12:00:00.000Z' },
                error: null,
              }),
            }),
          }),
        };
      }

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
        if (analyticsFails) throw new Error('analytics unavailable');
        return { upsert: async () => ({ error: null }) };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  })),
}));

const { GET, POST } = require('../route') as {
  GET: (request: Request) => Promise<Response>;
  POST: (request: Request) => Promise<Response>;
};

const identity = {
  key: 'tg:100200300',
  userId: '100200300',
  displayName: 'Anna',
  source: 'telegram' as const,
};

function makeRequest(body: Record<string, unknown> = { id: 1 }) {
  return new Request('http://localhost/api/vigil/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function rpcCalls() {
  return mockRpc.mock.calls as Array<[string, Record<string, unknown>]>;
}

beforeEach(() => {
  jest.clearAllMocks();
  analyticsFails = false;
  resetHeartState();
  mockIdentity.mockResolvedValue(identity);
  mockClaim.mockResolvedValue({
    allowed: true,
    lastSparkAt: '2026-11-04T12:00:00.000Z',
  });
  mockNotify.mockResolvedValue({
    ok: true,
    eventKey: 'event-key',
    delivered: true,
    durable: true,
  });
});

describe('/api/vigil/claim', () => {
  it('rejects an unauthenticated claim without writing a spark', async () => {
    mockIdentity.mockResolvedValue(null);

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(mockClaim).not.toHaveBeenCalled();
    expect(mockNotify).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 429 with the server-calculated remaining time', async () => {
    mockClaim.mockResolvedValue({
      allowed: false,
      lastSparkAt: '2026-11-04T11:00:00.000Z',
      remainingMs: 23 * 60 * 60 * 1000,
      remainingLabel: '23h',
    });

    const response = await POST(makeRequest());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('82800');
    expect(payload).toMatchObject({
      error: 'cooldown',
      remainingMs: 23 * 60 * 60 * 1000,
      remainingLabel: '23h',
    });
    expect(mockNotify).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns the verified identity result and never trusts a client name', async () => {
    const response = await POST(
      makeRequest({ id: 1, name: 'Mallory' })
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(mockClaim).toHaveBeenCalledWith(
      expect.anything(),
      identity,
      1,
      null,
      false
    );
    expect(mockNotify).toHaveBeenCalledWith(expect.anything(), {
      identityKey: identity.key,
      sparkAt: '2026-11-04T12:00:00.000Z',
    });
    expect(mockNotify).toHaveBeenCalledTimes(1);

    expect(rpcCalls()).toHaveLength(1);
    expect(rpcCalls()[0][0]).toBe(HEART_AWARD_RPC);
    expect(rpcCalls()[0][1]).toMatchObject({
      p_owner_type: 'telegram',
      p_owner_id: '100200300',
      p_supabase_user_id: null,
      p_source: 'VIGIL_SPARK',
      p_source_event_id: `vigil:${identity.key}:2026-11-04T12:00:00.000Z`,
    });
    expect(heartState.fragments).toBe(1);
  });

  it('keeps the Vigil successful when the channel announcement fails', async () => {
    mockNotify.mockRejectedValueOnce(new Error('Telegram unavailable'));

    const response = await POST(makeRequest());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('keeps the successful spark when analytics writes are unavailable', async () => {
    analyticsFails = true;

    const response = await POST(makeRequest());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('keeps the successful spark when the heart award is unavailable', async () => {
    mockRpc.mockRejectedValueOnce(new Error('heart ledger unavailable'));

    const response = await POST(makeRequest());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(heartState.fragments).toBe(0);
  });

  it('sends no channel announcement when the claim fails before committing', async () => {
    mockClaim.mockRejectedValueOnce(new Error('database unavailable'));

    const response = await POST(makeRequest());

    expect(response.status).toBe(503);
    expect(mockNotify).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('sends no second channel announcement for a duplicate request', async () => {
    mockClaim.mockResolvedValueOnce({
      allowed: true,
      lastSparkAt: '2026-11-04T12:00:00.000Z',
    });
    mockClaim.mockResolvedValueOnce({
      allowed: false,
      lastSparkAt: '2026-11-04T12:00:00.000Z',
      remainingMs: 86_400_000,
      remainingLabel: '24h',
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect((await POST(makeRequest())).status).toBe(429);
    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('never awards the same accepted spark twice', async () => {
    mockClaim.mockResolvedValue({
      allowed: true,
      lastSparkAt: '2026-11-04T12:00:00.000Z',
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect((await POST(makeRequest())).status).toBe(200);

    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(rpcCalls()[0][1].p_source_event_id).toBe(rpcCalls()[1][1].p_source_event_id);
    expect(heartState.events.size).toBe(1);
    expect(heartState.fragments).toBe(1);
  });

  it('passes explicit public-name consent to the claim writer', async () => {
    const response = await POST(
      makeRequest({ id: 1, show_identity: true })
    );

    expect(response.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledWith(
      expect.anything(),
      identity,
      1,
      null,
      true
    );
  });

  it('accepts a verified Supabase identity on the same claim route', async () => {
    const supabaseIdentity = {
      key: 'sb:11111111-1111-4111-8111-111111111111',
      userId: '11111111-1111-4111-8111-111111111111',
      displayName: 'Pilgrim',
      source: 'supabase' as const,
      email: 'pilgrim@example.com',
    };

    mockIdentity.mockResolvedValue(supabaseIdentity);

    const response = await POST(makeRequest({ id: 1 }));

    expect(response.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledWith(
      expect.anything(),
      supabaseIdentity,
      1,
      null,
      false
    );

    expect(rpcCalls()).toHaveLength(1);
    expect(rpcCalls()[0][1]).toMatchObject({
      p_owner_type: 'supabase',
      p_owner_id: supabaseIdentity.userId,
      p_supabase_user_id: supabaseIdentity.userId,
      p_source: 'VIGIL_SPARK',
      p_source_event_id: `vigil:${supabaseIdentity.key}:2026-11-04T12:00:00.000Z`,
    });
  });

  it('always claims the one canonical heart even when a client sends another id', async () => {
    const response = await POST(makeRequest({ id: 6 }));

    expect(response.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledWith(
      expect.anything(),
      identity,
      1,
      null,
      false
    );
  });

  it('rejects non-positive and non-integer heart ids and oversized intentions', async () => {
    expect((await POST(makeRequest({ id: 0 }))).status).toBe(400);
    expect((await POST(makeRequest({ id: -1 }))).status).toBe(400);
    expect((await POST(makeRequest({ id: 1.5 }))).status).toBe(400);
    expect(
      (
        await POST(
          makeRequest({ id: 1, intention: 'x'.repeat(281) })
        )
      ).status
    ).toBe(400);
    expect(mockClaim).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('reports anonymous status without requiring a spark', async () => {
    mockIdentity.mockResolvedValue(null);

    const response = await GET(
      new Request('http://localhost/api/vigil/claim')
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      authenticated: false,
      canSpark: false,
    });
  });
});
