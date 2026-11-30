/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { buildHeartLimits } from '@/lib/heart/limits';

const mockGetCurrentUser = jest.fn();
const mockResolveTempleIdentity = jest.fn();
const mockResolveHeartOwner = jest.fn();
const mockLoadHeartLimits = jest.fn();

jest.mock('@/lib/serverAuth', () => ({
  getCurrentUser: (...args: unknown[]) => mockGetCurrentUser(...args),
  getServerSupabaseClient: jest.fn(() => ({ service: true })),
}));

jest.mock('@/lib/temple/identity', () => ({
  resolveTempleIdentity: (...args: unknown[]) => mockResolveTempleIdentity(...args),
}));

jest.mock('@/lib/heart/fragments.server', () => ({
  resolveHeartOwner: (...args: unknown[]) => mockResolveHeartOwner(...args),
}));

jest.mock('@/lib/heart/limits.server', () => ({
  loadHeartLimits: (...args: unknown[]) => mockLoadHeartLimits(...args),
}));

const { GET } = require('../route') as {
  GET: (request: Request) => Promise<Response>;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetCurrentUser.mockResolvedValue({
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'owner@example.com',
    },
    profile: { name: 'Owner' },
  });
  mockResolveTempleIdentity.mockResolvedValue(null);
  mockResolveHeartOwner.mockResolvedValue({
    type: 'supabase',
    id: '11111111-1111-4111-8111-111111111111',
    supabaseUserId: '11111111-1111-4111-8111-111111111111',
  });
  mockLoadHeartLimits.mockResolvedValue({
    available: true,
    limits: buildHeartLimits({
      fragments: 38,
      dailyFragments: 0,
      lastCastAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    }),
  });
});

describe('GET /api/heart/limits', () => {
  it('returns owner limits with a disabled Cast and next-in-N-days', async () => {
    const response = await GET(new Request('http://localhost/api/heart/limits'));
    const payload = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(payload.available).toBe(true);
    expect(payload.limits).toMatchObject({
      fragments: 38,
      total: 100,
      state: 'partial',
      cast: { available: false, reason: 'cast_cooldown', nextInDays: 5 },
    });
    expect(JSON.stringify(payload)).not.toMatch(
      /archetype|answers|analysis|captureToken|source_event/i
    );
  });

  it('requires a verified identity', async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    const response = await GET(new Request('http://localhost/api/heart/limits'));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      ok: false,
      available: false,
      error: 'unauthorized',
    });
    expect(mockLoadHeartLimits).not.toHaveBeenCalled();
  });

  it('fails closed when the ledger is unavailable', async () => {
    mockLoadHeartLimits.mockResolvedValue({
      available: false,
      error: 'unavailable',
    });

    const response = await GET(new Request('http://localhost/api/heart/limits'));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toEqual({
      ok: true,
      available: false,
      error: 'unavailable',
    });
  });
});
