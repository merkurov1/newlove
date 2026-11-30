/** @jest-environment node */

import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockCreateClient = jest.fn(() => ({ mocked: true }));

jest.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
}));

jest.mock('@/lib/telegram/initData', () => ({
  verifyTelegramInitData: jest.fn(),
}));

const { getServerSupabaseClient } = require('@/lib/serverAuth') as typeof import('@/lib/serverAuth');

const ORIGINAL_ENV = {
  SUPABASE_REQUEST_TIMEOUT_MS: process.env.SUPABASE_REQUEST_TIMEOUT_MS,
  NEXT_PHASE: process.env.NEXT_PHASE,
};

function restoreEnv() {
  if (ORIGINAL_ENV.SUPABASE_REQUEST_TIMEOUT_MS === undefined) {
    delete process.env.SUPABASE_REQUEST_TIMEOUT_MS;
  } else {
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = ORIGINAL_ENV.SUPABASE_REQUEST_TIMEOUT_MS;
  }

  if (ORIGINAL_ENV.NEXT_PHASE === undefined) {
    delete process.env.NEXT_PHASE;
  } else {
    process.env.NEXT_PHASE = ORIGINAL_ENV.NEXT_PHASE;
  }
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  delete process.env.SUPABASE_REQUEST_TIMEOUT_MS;
  delete process.env.NEXT_PHASE;
  mockCreateClient.mockClear();
});

afterAll(restoreEnv);

describe('getServerSupabaseClient transport bounds', () => {
  it('passes an explicit request timeout and retry setting to the SDK', () => {
    getServerSupabaseClient({
      useServiceRole: true,
      requestTimeoutMs: 15_000,
      retry: false,
    });

    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-test-key',
      expect.objectContaining({
        db: { timeout: 15_000, retry: false },
      })
    );
  });

  it('defaults runtime requests to 30 seconds instead of leaving them unbounded', () => {
    getServerSupabaseClient({ useServiceRole: true });

    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-test-key',
      expect.objectContaining({
        db: expect.objectContaining({ timeout: 30_000 }),
      })
    );
  });

  it('uses a shorter ceiling during a production build', () => {
    process.env.NEXT_PHASE = 'phase-production-build';

    getServerSupabaseClient({ useServiceRole: true });

    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-test-key',
      expect.objectContaining({
        db: expect.objectContaining({ timeout: 8_000 }),
      })
    );
  });

  it('honours SUPABASE_REQUEST_TIMEOUT_MS when no per-call timeout is given', () => {
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = '12000';

    getServerSupabaseClient({ useServiceRole: true });

    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-test-key',
      expect.objectContaining({
        db: expect.objectContaining({ timeout: 12_000 }),
      })
    );
  });
});
