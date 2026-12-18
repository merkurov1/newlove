/** @jest-environment node */

import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

type FakeState = {
  table: string;
  action: 'select' | 'update' | 'insert';
  patch?: Record<string, unknown>;
  row?: Record<string, unknown>;
};

const mockCallPierrotModel = jest.fn();
const mockBarServiceClient = jest.fn();
const mockLogBarError = jest.fn();

jest.mock('@/lib/pierrot/model', () => ({
  callPierrotModel: (...args: unknown[]) => mockCallPierrotModel(...args),
}));

jest.mock('@/lib/bar/server', () => ({
  barServiceClient: () => mockBarServiceClient(),
  logBarError: (...args: unknown[]) => mockLogBarError(...args),
}));

type FakeSupabaseOptions = {
  stateRow?: Record<string, unknown> | null;
  recentRows?: Array<Record<string, unknown>>;
  claimResult?: { data: unknown; error: unknown };
  failOptionalStateUpdate?: boolean;
  insertMessageError?: unknown;
};

function createFakeSupabase(options: FakeSupabaseOptions = {}) {
  const updates: Array<{ table: string; patch: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];

  const from = (table: string) => {
    const state: FakeState = { table, action: 'select' };
    const builder: Record<string, unknown> = {};
    const resolveResult = () => {
      if (table === 'bar_piero_state') {
        if (state.action === 'update' && state.patch) {
          if (state.patch.thinking === true) {
            return options.claimResult ?? { data: { id: 1 }, error: null };
          }
          if (
            options.failOptionalStateUpdate &&
            Object.prototype.hasOwnProperty.call(state.patch, 'last_error_code')
          ) {
            return {
              data: null,
              error: { message: 'column last_error_code does not exist' },
            };
          }
          return { data: null, error: null };
        }
        if (state.action === 'insert') return { data: null, error: null };
        return {
          data:
            options.stateRow === undefined
              ? {
                  id: 1,
                  thinking: false,
                  calls_this_hour: 0,
                  spent_today_usd: 0,
                  day: null,
                  hour_started_at: null,
                  last_silence_at: null,
                }
              : options.stateRow,
          error: null,
        };
      }
      if (table === 'bar_messages') {
        if (state.action === 'insert') {
          return { data: null, error: options.insertMessageError ?? null };
        }
        return {
          data: options.recentRows ?? [
            {
              display_name: 'Анна',
              kind: 'guest',
              body: 'Пьеро, налей вина',
              created_at: new Date().toISOString(),
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    };

    builder.select = () => builder;
    builder.update = (patch: Record<string, unknown>) => {
      state.action = 'update';
      state.patch = patch;
      updates.push({ table, patch });
      return builder;
    };
    builder.insert = (row: Record<string, unknown>) => {
      state.action = 'insert';
      state.row = row;
      inserts.push({ table, row });
      return builder;
    };
    builder.eq = () => builder;
    builder.or = () => builder;
    builder.gte = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.maybeSingle = async () => resolveResult();
    builder.single = async () => resolveResult();
    builder.then = (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(resolveResult()).then(onFulfilled, onRejected);
    return builder;
  };

  return { supabase: { from }, updates, inserts };
}

const { triggerPiero, isPieroModelConfigured } = require('../piero') as {
  triggerPiero: (
    kind: 'greeting' | 'reply' | 'silence',
    input?: { guestName?: string; targetUserId?: string }
  ) => Promise<void>;
  isPieroModelConfigured: (env?: Record<string, string | undefined>) => boolean;
};

const originalEnv = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...originalEnv, DEEPSEEK_API_KEY: 'test-key' };
  mockCallPierrotModel.mockResolvedValue({
    reply: 'Пьеро: «Добрый вечер.»',
    provider: 'deepseek',
    model: 'deepseek-chat',
    usage: { promptTokens: 1000, completionTokens: 1000 },
    attempts: [],
  });
});

afterAll(() => {
  process.env = originalEnv;
});

describe('Piero operational state', () => {
  it('detects whether any model credential is configured', () => {
    expect(isPieroModelConfigured({})).toBe(false);
    expect(isPieroModelConfigured({ GEMINI_API_KEY: ' ' })).toBe(false);
    expect(isPieroModelConfigured({ OPENROUTER_API_KEY: 'x' })).toBe(true);
  });

  it('does not call the model when no provider key exists', async () => {
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    expect(mockCallPierrotModel).not.toHaveBeenCalled();
    expect(fake.updates).toHaveLength(0);
  });

  it('persists thinking, usage, success and includes recent bar context', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply', { targetUserId: 'u1' });

    expect(mockCallPierrotModel).toHaveBeenCalledWith(
      expect.stringContaining('Пьеро'),
      [
        {
          role: 'user',
          content: expect.stringContaining('Анна: Пьеро, налей вина'),
        },
      ],
      false,
      { maxOutputTokens: 120 }
    );
    const claim = fake.updates.find((entry) => entry.patch.thinking === true);
    expect(claim?.patch).toMatchObject({
      thinking: true,
      calls_this_hour: 1,
      spent_today_usd: 0,
    });
    const finish = fake.updates.find((entry) => entry.patch.thinking === false);
    expect(finish?.patch).toMatchObject({
      thinking: false,
      thinking_since: null,
      last_error_code: null,
    });
    expect(Number(finish?.patch.spent_today_usd)).toBeGreaterThan(0);
    expect(fake.inserts).toContainEqual({
      table: 'bar_messages',
      row: expect.objectContaining({
        kind: 'piero',
        display_name: 'Пьеро',
        body: 'Добрый вечер.',
      }),
    });
  });

  it('skips when another generation is already thinking', async () => {
    const fake = createFakeSupabase({
      claimResult: { data: null, error: null },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    expect(mockCallPierrotModel).not.toHaveBeenCalled();
  });

  it('respects hourly limits without calling the model', async () => {
    const now = new Date();
    const fake = createFakeSupabase({
      stateRow: {
        id: 1,
        thinking: false,
        thinking_since: null,
        last_silence_at: null,
        calls_this_hour: 30,
        hour_started_at: now.toISOString(),
        spent_today_usd: 0,
        day: now.toISOString().slice(0, 10),
      },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    expect(mockCallPierrotModel).not.toHaveBeenCalled();
    expect(fake.updates).toHaveLength(0);
  });

  it('records a provider failure and still clears thinking', async () => {
    mockCallPierrotModel.mockRejectedValueOnce(
      Object.assign(new Error('upstream down'), {
        pierrotProviderCode: 'http_503',
      })
    );
    const fake = createFakeSupabase({ failOptionalStateUpdate: true });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    const failure = fake.updates.find((entry) =>
      Object.prototype.hasOwnProperty.call(entry.patch, 'last_error_code')
    );
    expect(failure?.patch).toMatchObject({
      thinking: false,
      thinking_since: null,
      last_error_code: 'http_503',
    });
    const fallback = fake.updates[fake.updates.length - 1];
    expect(fallback.patch).toMatchObject({
      thinking: false,
      thinking_since: null,
    });
    expect(mockLogBarError).toHaveBeenCalledWith('piero-reply', expect.any(Error));
  });

  it('marks silence runs so they are throttled for three minutes', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('silence');

    const claim = fake.updates.find((entry) => entry.patch.thinking === true);
    expect(claim?.patch).toHaveProperty('last_silence_at');
  });

  it('uses the guest name for a greeting', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('greeting', { guestName: 'Анна' });

    expect(mockCallPierrotModel).toHaveBeenCalledWith(
      expect.any(String),
      [
        {
          role: 'user',
          content: expect.stringContaining('Анна'),
        },
      ],
      false,
      { maxOutputTokens: 120 }
    );
  });
});
