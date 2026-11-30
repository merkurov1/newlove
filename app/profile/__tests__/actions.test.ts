/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetCurrentUser = jest.fn();
const mockSingle = jest.fn();
const mockUpsert = jest.fn();
const mockRevalidatePath = jest.fn();

jest.mock('@/lib/serverAuth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ upsert: (...args: unknown[]) => mockUpsert(...args) }),
  }),
}));

jest.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

const { updateProfile } = require('../actions') as {
  updateProfile: (previous: unknown, formData: FormData) => Promise<Record<string, unknown>>;
};

function profileForm(username = 'pilgrim') {
  const formData = new FormData();

  formData.set('username', username);
  formData.set('name', 'Pilgrim');
  formData.set('bio', 'A quiet biography');
  formData.set('website', 'https://example.com');

  return formData;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetCurrentUser.mockResolvedValue({ id: 'user-1' });
  mockSingle.mockResolvedValue({ data: { username: 'pilgrim' }, error: null });
  mockUpsert.mockReturnValue({
    select: () => ({ single: () => mockSingle() }),
  });
});

describe('existing profile editing', () => {
  it('keeps updating the signed-in user and returns the public username', async () => {
    const result = await updateProfile({}, profileForm());

    expect(result).toMatchObject({
      status: 'success',
      username: 'pilgrim',
    });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'user-1',
        username: 'pilgrim',
        name: 'Pilgrim',
        bio: 'A quiet biography',
        website: 'https://example.com',
      }),
      { onConflict: 'id' }
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith('/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/you/pilgrim');
  });

  it('still reports a taken username without changing the profile', async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key' },
    });

    const result = await updateProfile({}, profileForm());

    expect(result).toMatchObject({
      status: 'error',
      message: 'That username is already taken.',
    });
  });
});
