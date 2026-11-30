/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stub.local';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test';

const mockLoadHeartSummary = jest.fn();
let usersResult: { id: string; username: string } | null = null;

jest.mock('@/lib/heart/fragments.server', () => ({
  loadHeartSummary: (...args: unknown[]) => mockLoadHeartSummary(...args),
}));

const usersChain = {
  select: jest.fn(() => usersChain),
  limit: jest.fn(() => usersChain),
  eq: jest.fn(() => usersChain),
  maybeSingle: jest.fn(async () => ({ data: usersResult, error: null })),
};

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    from: jest.fn(() => usersChain),
  })),
}));

const { GET } = require('../route') as {
  GET: (request: Request, context: { params: Promise<{ owner: string }> }) => Promise<Response>;
};

function context(owner: string) {
  return { params: Promise.resolve({ owner }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  usersResult = { id: '11111111-1111-4111-8111-111111111111', username: 'anton' };
  mockLoadHeartSummary.mockResolvedValue({
    available: true,
    summary: { fragments: 38, total: 100, state: 'partial' },
  });
});

describe('GET /api/heart/[owner]', () => {
  it('returns only the public aggregate by username', async () => {
    const response = await GET(new Request('http://localhost/api/heart/anton'), context('anton'));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      available: true,
      owner: { handle: 'anton', source: 'site' },
      heart: { fragments: 38, total: 100, state: 'partial' },
    });
    expect(Object.keys(payload.heart as object).sort()).toEqual(['fragments', 'state', 'total']);
    expect(JSON.stringify(payload)).not.toMatch(
      /archetype|answers|analysis|seed|owner_id|source_event|captureToken/i
    );
  });

  it('accepts the reserved Telegram browser namespace', async () => {
    const response = await GET(
      new Request('http://localhost/api/heart/tg-123456789'),
      context('tg-123456789')
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.owner).toEqual({ handle: 'tg-123456789', source: 'telegram' });
    expect(mockLoadHeartSummary).toHaveBeenCalledWith(expect.anything(), {
      type: 'telegram',
      id: '123456789',
      supabaseUserId: null,
    });
  });

  it('returns 404 for a missing profile instead of a fabricated zero', async () => {
    usersResult = null;

    const response = await GET(new Request('http://localhost/api/heart/nobody'), context('nobody'));

    expect(response.status).toBe(404);
    expect(mockLoadHeartSummary).not.toHaveBeenCalled();
  });

  it('reports unavailable without claiming zero fragments', async () => {
    mockLoadHeartSummary.mockResolvedValue({
      available: false,
      error: 'unavailable',
    });

    const response = await GET(new Request('http://localhost/api/heart/anton'), context('anton'));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ available: false, error: 'unavailable' });
    expect(payload).not.toHaveProperty('heart');
  });
});
