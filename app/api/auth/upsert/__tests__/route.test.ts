/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetUser = jest.fn();
const mockEnsureSupabaseHeartProfile = jest.fn();
const mockUpsert = jest.fn();

jest.mock('@/lib/getUserAndSupabaseForRequest', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockGetUser(...args),
}));

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: () => ({
    from: () => ({ upsert: (...args: unknown[]) => mockUpsert(...args) }),
  }),
}));

jest.mock('@/lib/profile/heartProfile', () => ({
  ensureSupabaseHeartProfile: (...args: unknown[]) => mockEnsureSupabaseHeartProfile(...args),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function request() {
  return new Request('http://localhost/api/auth/upsert', { method: 'POST' });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUser.mockResolvedValue({ user: null });
  mockEnsureSupabaseHeartProfile.mockResolvedValue({
    id: 'new-user',
    username: 'new_user',
    created: true,
  });
  mockUpsert.mockReturnValue({
    select: () => ({
      maybeSingle: async () => ({
        data: {
          id: 'new-user',
          email: 'New.User@example.com',
          username: 'new_user',
        },
        error: null,
      }),
    }),
  });
});

describe('POST /api/auth/upsert', () => {
  it('rejects an unauthenticated request', async () => {
    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(mockEnsureSupabaseHeartProfile).not.toHaveBeenCalled();
  });

  it('assigns a username during the first registration bootstrap', async () => {
    mockGetUser.mockResolvedValue({
      user: {
        id: 'new-user',
        email: 'New.User@example.com',
        user_metadata: { name: 'New User' },
      },
    });

    const response = await POST(request());
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      data: { username: 'new_user' },
    });
    expect(mockEnsureSupabaseHeartProfile).toHaveBeenCalledWith(expect.anything(), {
      id: 'new-user',
      email: 'New.User@example.com',
      displayName: 'New User',
    });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.not.objectContaining({ username: expect.anything() }),
      { onConflict: 'id' }
    );
  });
});
