/** @jest-environment node */

import { createHmac } from 'node:crypto';

import {
  HEART_AWARD_RPC,
  HEART_TABLES,
  awardFragments,
  deriveHeartSeed,
  ensureHeart,
  loadHeartSummary,
  loadPublicHeartSummary,
  normalizeHeartOwner,
} from '@/lib/heart/fragments.server';
import {
  MAX_FRAGMENTS_PER_24H,
  computeHeartAwardPlan,
  selectAwardFragmentIndices,
  type HeartAwardSource,
} from '@/lib/heart/awards';

const SECRET = 'test-heart-secret-0123456789';
const OWNER = {
  type: 'supabase' as const,
  id: '11111111-1111-4111-8111-111111111111',
};

type RpcCall = {
  name: string;
  args: Record<string, unknown>;
};

function createAdmin(handler: (call: RpcCall) => Promise<unknown>) {
  const calls: RpcCall[] = [];

  return {
    calls,
    client: {
      rpc: async (name: string, args: Record<string, unknown>) => {
        const call = { name, args };
        calls.push(call);
        try {
          return { data: await handler(call), error: null };
        } catch (error) {
          return {
            data: null,
            error: {
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
      },
    },
  };
}

function rpcPayload(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    duplicate: false,
    awarded: true,
    fragmentsAwarded: 1,
    fragments: 1,
    total: 100,
    heartId: 'heart-1',
    eventId: 'vigil:1',
    reason: 'awarded',
    completedAt: null,
    dailyFragments: 1,
    fragmentIndices: [7],
    ...overrides,
  };
}

describe('heart seed derivation', () => {
  it('uses the first 8 bytes of HMAC-SHA256(secret, owner_type:owner_id)', () => {
    const expected = createHmac('sha256', SECRET)
      .update('supabase:user-1')
      .digest()
      .subarray(0, 8)
      .toString('hex');

    const seed = deriveHeartSeed('supabase', 'user-1', SECRET);

    expect(seed).toBe(expected);
    expect(seed).toMatch(/^[0-9a-f]{16}$/);
    expect(seed).toBe(deriveHeartSeed('user', 'user-1', SECRET));
    expect(seed).not.toBe(deriveHeartSeed('telegram', 'user-1', SECRET));
    expect(seed).not.toBe(deriveHeartSeed('supabase', 'user-2', SECRET));
  });

  it('normalizes canonical and compatibility owner aliases', () => {
    expect(normalizeHeartOwner(OWNER)).toEqual({
      ...OWNER,
      supabaseUserId: OWNER.id,
    });
    expect(
      normalizeHeartOwner({
        owner_type: 'tg',
        owner_id: '100200300',
      })
    ).toEqual({
      type: 'telegram',
      id: '100200300',
      supabaseUserId: null,
    });
    expect(normalizeHeartOwner('  ')).toBeNull();
    expect(normalizeHeartOwner(null)).toBeNull();
  });
});

describe('awardFragments server helper', () => {
  it('rejects anonymous owners and invalid events before touching the database', async () => {
    const fake = createAdmin(async () => rpcPayload());

    const anonymous = await awardFragments(fake.client as any, null, 'VIGIL_SPARK', 'vigil:1', {
      secret: SECRET,
    });
    const invalidSource = await awardFragments(fake.client as any, OWNER, 'TRIBUTE', 'tribute:1', {
      secret: SECRET,
    });
    const invalidEvent = await awardFragments(fake.client as any, OWNER, 'VIGIL_SPARK', '   ', {
      secret: SECRET,
    });

    expect(anonymous.reason).toBe('anonymous');
    expect(invalidSource.reason).toBe('invalid_source');
    expect(invalidEvent.reason).toBe('invalid_event');
    expect(fake.calls).toHaveLength(0);
  });

  it('calls the transactional RPC with server-derived seed and candidate order', async () => {
    const fake = createAdmin(async () => rpcPayload());
    const now = new Date('2026-11-30T12:00:00.000Z');

    const result = await awardFragments(
      fake.client as any,
      OWNER,
      'VIGIL_SPARK',
      'vigil:example:1',
      { secret: SECRET, now }
    );

    expect(result).toMatchObject({
      ok: true,
      awarded: true,
      fragmentsAwarded: 1,
      fragments: 1,
      total: 100,
      state: 'partial',
      reason: 'awarded',
    });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].name).toBe(HEART_AWARD_RPC);

    const args = fake.calls[0].args;
    expect(args).toMatchObject({
      p_owner_type: 'supabase',
      p_owner_id: OWNER.id,
      p_supabase_user_id: OWNER.id,
      p_source: 'VIGIL_SPARK',
      p_source_event_id: 'vigil:example:1',
      p_seed: deriveHeartSeed('supabase', OWNER.id, SECRET),
      p_now: now.toISOString(),
    });
    expect(args.p_candidate_order).toHaveLength(100);
    expect(new Set(args.p_candidate_order as number[]).size).toBe(100);
  });

  it('returns the duplicate result without changing the heart total', async () => {
    const fake = createAdmin(async () =>
      rpcPayload({
        duplicate: true,
        awarded: false,
        fragmentsAwarded: 0,
        fragments: 3,
        reason: 'duplicate',
        fragmentIndices: [],
      })
    );

    const result = await awardFragments(
      fake.client as any,
      OWNER,
      'VIGIL_SPARK',
      'vigil:example:1',
      { secret: SECRET }
    );

    expect(result).toMatchObject({
      ok: true,
      duplicate: true,
      awarded: false,
      fragmentsAwarded: 0,
      fragments: 3,
      state: 'partial',
      reason: 'duplicate',
    });
  });

  it('maps a missing migration/function to unavailable without throwing', async () => {
    const fake = createAdmin(async () => {
      throw new Error(
        'Could not find the function public.award_heart_fragments(p_owner_type, ...) in the schema cache'
      );
    });

    const result = await awardFragments(
      fake.client as any,
      OWNER,
      'VIGIL_SPARK',
      'vigil:example:1',
      { secret: SECRET }
    );

    expect(result).toMatchObject({
      ok: false,
      awarded: false,
      reason: 'unavailable',
    });
  });

  it('logs only an opaque event reference, never the identity namespace', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = createAdmin(async () => {
      throw new Error('ledger unavailable');
    });

    try {
      await awardFragments(
        fake.client as any,
        OWNER,
        'VIGIL_SPARK',
        'vigil:tg:100200300:2026-11-04T12:00:00.000Z',
        { secret: SECRET }
      );

      const logged = JSON.stringify(warn.mock.calls);

      expect(logged).toContain('eventKeyHash');
      expect(logged).not.toContain('100200300');
    } finally {
      warn.mockRestore();
    }
  });

  it('never lets a Cast result exceed 100 or expose extra fields', async () => {
    const fake = createAdmin(async () =>
      rpcPayload({
        fragments: 140,
        fragmentsAwarded: 9,
        fragmentIndices: [1, 1, 300, 4],
      })
    );

    const result = await awardFragments(fake.client as any, OWNER, 'CAST', 'cast:record-1', {
      secret: SECRET,
      adjacency: [],
    });

    expect(result.fragments).toBe(100);
    expect(result.state).toBe('complete');
    expect(result.fragmentsAwarded).toBe(3);
    expect(result.fragmentIndices).toEqual([1, 1, 4]);
  });
});

describe('heart read helpers', () => {
  it('reads only the aggregate count for a private owner summary', async () => {
    const client = {
      from(table: string) {
        expect(table).toBe(HEART_TABLES.hearts);

        return {
          select(columns: string) {
            expect(columns).toBe('fragments_count');

            return {
              eq() {
                return this;
              },
              maybeSingle: async () => ({
                data: { fragments_count: 38 },
                error: null,
              }),
            };
          },
        };
      },
    };

    await expect(loadHeartSummary(client as any, OWNER)).resolves.toEqual({
      available: true,
      summary: { fragments: 38, total: 100, state: 'partial' },
    });
  });

  it('reports unavailable instead of zero when the store fails', async () => {
    const client = {
      from() {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              maybeSingle: async () => ({
                data: null,
                error: { message: 'permission denied' },
              }),
            };
          },
        };
      },
    };

    await expect(loadHeartSummary(client as any, OWNER)).resolves.toEqual({
      available: false,
      error: 'unavailable',
    });
  });

  it('returns a missing heart as an explicit zero summary', async () => {
    const client = {
      from() {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              maybeSingle: async () => ({ data: null, error: null }),
            };
          },
        };
      },
    };

    await expect(loadHeartSummary(client as any, OWNER)).resolves.toEqual({
      available: true,
      summary: { fragments: 0, total: 100, state: 'empty' },
    });
  });

  it('reads the public aggregate view by username only', async () => {
    const client = {
      from(table: string) {
        expect(table).toBe(HEART_TABLES.publicSummaries);

        return {
          select(columns: string) {
            expect(columns).toBe('fragments');

            return {
              eq(column: string, value: string) {
                expect(column).toBe('username');
                expect(value).toBe('pilgrim');

                return {
                  maybeSingle: async () => ({
                    data: { fragments: 3 },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    };

    await expect(loadPublicHeartSummary(client as any, ' PilGrim ')).resolves.toEqual({
      available: true,
      summary: { fragments: 3, total: 100, state: 'partial' },
    });
  });

  it('creates the heart lazily with an atomic upsert', async () => {
    let upsert: Record<string, unknown> | null = null;
    const client = {
      from(table: string) {
        expect(table).toBe(HEART_TABLES.hearts);

        return {
          upsert(payload: Record<string, unknown>, options: Record<string, unknown>) {
            upsert = payload;
            expect(options).toMatchObject({
              onConflict: 'owner_type,owner_id',
              ignoreDuplicates: true,
            });

            return {
              select(columns: string) {
                expect(columns).toBe('id,fragments_count,completed_at');

                return {
                  maybeSingle: async () => ({
                    data: {
                      id: 'heart-1',
                      fragments_count: 0,
                      completed_at: null,
                    },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    };

    const result = await ensureHeart(client as any, OWNER, { secret: SECRET });

    expect(upsert).toMatchObject({
      owner_type: 'supabase',
      owner_id: OWNER.id,
      seed: deriveHeartSeed('supabase', OWNER.id, SECRET),
    });
    expect(result).toMatchObject({
      heartId: 'heart-1',
      summary: {
        available: true,
        summary: { fragments: 0, total: 100, state: 'empty' },
      },
    });
  });

  it('reads the existing heart when an atomic lazy insert loses the race', async () => {
    let reads = 0;
    const client = {
      from() {
        return {
          upsert() {
            return {
              select() {
                return {
                  maybeSingle: async () => ({ data: null, error: null }),
                };
              },
            };
          },
          select() {
            const builder = {
              eq() {
                return builder;
              },
              maybeSingle: async () => {
                reads += 1;

                return {
                  data: {
                    id: 'heart-existing',
                    fragments_count: 3,
                    completed_at: null,
                  },
                  error: null,
                };
              },
            };

            return builder;
          },
        };
      },
    };

    const result = await ensureHeart(client as any, OWNER, { secret: SECRET });

    expect(reads).toBe(1);
    expect(result).toMatchObject({
      heartId: 'heart-existing',
      summary: {
        available: true,
        summary: { fragments: 3, total: 100, state: 'partial' },
      },
    });
  });
});

// ---------------------------------------------------------------------------
// Transaction/lock simulation. The real lock is the SQL `SELECT ... FOR UPDATE`
// in the migration; this fake serializes RPC calls the same way so the helper
// and policy can be exercised under concurrent promises.
// ---------------------------------------------------------------------------
type FakeHeart = {
  id: string;
  ownerType: string;
  ownerId: string;
  fragments: number;
  completedAt: string | null;
  adjacency: number[][];
  events: FakeEvent[];
  slots: Array<{ index: number; source: HeartAwardSource }>;
};

type FakeEvent = {
  eventId: string;
  source: HeartAwardSource;
  awarded: number;
  createdAt: number;
  fragments: number;
};

function createLockedHeartRpc() {
  const hearts = new Map<string, FakeHeart>();
  const eventIds = new Map<string, string>();
  let lock = Promise.resolve();
  let nextHeart = 1;

  function withLock<T>(work: () => T | Promise<T>): Promise<T> {
    const run = lock.then(work);
    lock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async function rpc(_name: string, args: Record<string, unknown>) {
    const data = await withLock(() => {
      const ownerType = String(args.p_owner_type);
      const ownerId = String(args.p_owner_id);
      const source = String(args.p_source) as HeartAwardSource;
      const eventId = String(args.p_source_event_id);
      const now = Date.parse(String(args.p_now));
      const key = `${ownerType}:${ownerId}`;

      let heart = hearts.get(key);

      if (!heart) {
        heart = {
          id: `heart-${nextHeart++}`,
          ownerType,
          ownerId,
          fragments: 0,
          completedAt: null,
          adjacency: (args.p_adjacency as number[][]) ?? [],
          events: [],
          slots: [],
        };
        hearts.set(key, heart);
      }

      if (eventIds.has(eventId)) {
        return rpcPayload({
          duplicate: true,
          awarded: false,
          fragmentsAwarded: 0,
          fragments: heart.fragments,
          heartId: heart.id,
          eventId,
          reason: 'duplicate',
          completedAt: heart.completedAt,
          fragmentIndices: [],
        });
      }

      const daily = heart.events
        .filter((event) => event.createdAt > now - 24 * 60 * 60 * 1000)
        .reduce((sum, event) => sum + event.awarded, 0);
      const lastCast = heart.events
        .filter((event) => event.source === 'CAST' && event.awarded > 0)
        .reduce<
          number | null
        >((latest, event) => (latest === null ? event.createdAt : Math.max(latest, event.createdAt)), null);

      const plan = computeHeartAwardPlan({
        source,
        dailyFragments: daily,
        currentFragments: heart.fragments,
        lastCastAtMs: lastCast,
        nowMs: now,
      });

      const selected = selectAwardFragmentIndices({
        count: plan.awardedFragments,
        source,
        candidateOrder: args.p_candidate_order as number[],
        occupiedIndices: heart.slots.map((slot) => slot.index),
        castIndices: heart.slots.filter((slot) => slot.source === 'CAST').map((slot) => slot.index),
        adjacency: (args.p_adjacency as number[][]) ?? heart.adjacency,
      });
      const awarded = selected.length;
      const fragments = Math.min(100, heart.fragments + awarded);
      const completedAt =
        fragments >= 100 ? (heart.completedAt ?? new Date(now).toISOString()) : heart.completedAt;

      heart.fragments = fragments;
      heart.completedAt = completedAt;
      heart.events.push({ eventId, source, awarded, createdAt: now, fragments });
      heart.slots.push(...selected.map((index) => ({ index, source })));
      eventIds.set(eventId, key);

      return rpcPayload({
        awarded: awarded > 0,
        fragmentsAwarded: awarded,
        fragments,
        heartId: heart.id,
        eventId,
        reason: awarded > 0 ? 'awarded' : plan.status,
        completedAt,
        dailyFragments: Math.min(MAX_FRAGMENTS_PER_24H, daily + awarded),
        fragmentIndices: selected,
      });
    });

    return { data, error: null };
  }

  return {
    hearts,
    client: { rpc },
  };
}

describe('awardFragments atomicity and concurrency', () => {
  it('lets exactly one of many duplicate submissions award the event', async () => {
    const fake = createLockedHeartRpc();

    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        awardFragments(fake.client as any, OWNER, 'VIGIL_SPARK', 'vigil:concurrent:duplicate', {
          secret: SECRET,
          now: new Date('2026-11-30T12:00:00.000Z'),
        })
      )
    );

    expect(results.filter((result) => result.awarded)).toHaveLength(1);
    expect(results.filter((result) => result.duplicate)).toHaveLength(11);
    expect(results.every((result) => result.fragments === 1)).toBe(true);
    expect([...fake.hearts.values()][0].slots).toHaveLength(1);
  });

  it('enforces the 3-fragment daily limit across concurrent events', async () => {
    const fake = createLockedHeartRpc();
    const now = new Date('2026-11-30T12:00:00.000Z');

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        awardFragments(fake.client as any, OWNER, 'VIGIL_SPARK', `vigil:concurrent:${index}`, {
          secret: SECRET,
          now,
        })
      )
    );

    expect(results.reduce((sum, result) => sum + result.fragmentsAwarded, 0)).toBe(3);
    expect(results.filter((result) => result.awarded)).toHaveLength(3);
    expect(results.filter((result) => result.reason === 'daily_limit')).toHaveLength(5);
    expect([...fake.hearts.values()][0].fragments).toBe(3);
  });

  it('keeps a Cast at two fragments and blocks the next Cast for seven days', async () => {
    const fake = createLockedHeartRpc();
    const first = new Date('2026-11-30T12:00:00.000Z');
    const nextDay = new Date('2026-12-01T12:00:00.000Z');

    const cast = await awardFragments(fake.client as any, OWNER, 'CAST', 'cast:record-1', {
      secret: SECRET,
      now: first,
      adjacency: [],
    });
    const secondCast = await awardFragments(fake.client as any, OWNER, 'CAST', 'cast:record-2', {
      secret: SECRET,
      now: nextDay,
      adjacency: [],
    });

    expect(cast.fragmentsAwarded).toBe(2);
    expect(secondCast).toMatchObject({
      awarded: false,
      fragmentsAwarded: 0,
      reason: 'cast_cooldown',
    });
  });

  it('marks the heart complete at exactly 100 and never exceeds it', async () => {
    const fake = createLockedHeartRpc();
    const start = Date.parse('2026-01-01T00:00:00.000Z');
    let result = await awardFragments(fake.client as any, OWNER, 'VIGIL_SPARK', 'vigil:start', {
      secret: SECRET,
      now: new Date(start),
    });

    for (let index = 0; index < 120 && result.fragments < 100; index += 1) {
      result = await awardFragments(
        fake.client as any,
        OWNER,
        'VIGIL_SPARK',
        `vigil:complete:${index}`,
        {
          secret: SECRET,
          now: new Date(start + (index + 1) * 25 * 60 * 60 * 1000),
        }
      );
    }

    expect(result.fragments).toBe(100);
    expect(result.state).toBe('complete');
    expect(result.completedAt).not.toBeNull();

    const over = await awardFragments(fake.client as any, OWNER, 'VIGIL_SPARK', 'vigil:over', {
      secret: SECRET,
      now: new Date(start + 200 * 25 * 60 * 60 * 1000),
    });

    expect(over).toMatchObject({
      awarded: false,
      fragmentsAwarded: 0,
      fragments: 100,
      state: 'complete',
      reason: 'complete',
    });
  });
});
