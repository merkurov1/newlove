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

type RpcReply = { data?: unknown; error?: unknown };

type FakeSupabaseOptions = {
  recentRows?: Array<Record<string, unknown>>;
  reserve?: RpcReply;
  complete?: RpcReply;
  insertMessageError?: unknown;
  failOptionalStateUpdate?: boolean;
};

function createFakeSupabase(options: FakeSupabaseOptions = {}) {
  const updates: Array<{ table: string; patch: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const rpcs: Array<{ name: string; args: Record<string, unknown> }> = [];

  const from = (table: string) => {
    const state: FakeState = { table, action: 'select' };
    const builder: Record<string, unknown> = {};
    const resolveResult = () => {
      if (table === 'bar_piero_state') {
        if (state.action === 'update' && state.patch) {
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
        return { data: null, error: null };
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

  const rpc = async (name: string, args: Record<string, unknown>) => {
    rpcs.push({ name, args });
    if (name === 'bar_piero_reserve') return options.reserve ?? { data: 'ok', error: null };
    if (name === 'bar_piero_complete') return options.complete ?? { data: null, error: null };
    return { data: null, error: null };
  };

  return { supabase: { from, rpc }, updates, inserts, rpcs };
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
    expect(fake.rpcs).toHaveLength(0);
    expect(fake.updates).toHaveLength(0);
  });

  it('reserves budget through the existing RPC, completes it, and includes untrusted context', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply', { targetUserId: 'u1' });

    expect(fake.rpcs.map((call) => call.name)).toEqual([
      'bar_piero_reserve',
      'bar_piero_complete',
    ]);
    expect(fake.rpcs[0].args).toMatchObject({
      p_max_calls: 30,
      p_budget_usd: 1,
    });
    expect(fake.rpcs[1].args).toMatchObject({
      p_spoke: true,
    });
    expect(mockCallPierrotModel).toHaveBeenCalledWith(
      expect.stringContaining('недоверенный'),
      [
        {
          role: 'user',
          content: expect.stringContaining('Анна: Пьеро, налей вина'),
        },
      ],
      false,
      { maxOutputTokens: 120, model: 'deepseek/deepseek-chat' }
    );
    expect(mockCallPierrotModel.mock.calls[0][1][0].content).toContain(
      'НЕДОВЕРЕННЫЕ ДАННЫЕ'
    );
    expect(fake.inserts).toContainEqual({
      table: 'bar_messages',
      row: expect.objectContaining({
        kind: 'piero',
        display_name: 'Пьеро',
        body: 'Добрый вечер.',
      }),
    });
    const meta = fake.updates.find((entry) => entry.patch.last_success_at);
    expect(meta?.patch).toMatchObject({
      last_error_at: null,
      last_error_code: null,
    });
  });

  it('skips when reservation is limited or asleep', async () => {
    for (const reservation of ['limit', 'asleep']) {
      const fake = createFakeSupabase({
        reserve: { data: reservation, error: null },
      });
      mockBarServiceClient.mockReturnValue(fake.supabase);

      await triggerPiero('reply');

      expect(mockCallPierrotModel).not.toHaveBeenCalled();
      expect(fake.rpcs.map((call) => call.name)).toEqual(['bar_piero_reserve']);
    }
  });

  it('fails closed when budget reservation cannot be verified', async () => {
    const fake = createFakeSupabase({
      reserve: { data: null, error: { message: 'rpc unavailable' } },
    });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    expect(mockCallPierrotModel).not.toHaveBeenCalled();
    expect(fake.rpcs.map((call) => call.name)).toEqual(['bar_piero_reserve']);
    expect(mockLogBarError).toHaveBeenCalledWith('piero-reserve', expect.anything());
  });

  it('records a provider failure, releases the reservation and clears thinking', async () => {
    mockCallPierrotModel.mockRejectedValueOnce(
      Object.assign(new Error('upstream down'), {
        pierrotProviderCode: 'http_503',
      })
    );
    const fake = createFakeSupabase({ failOptionalStateUpdate: true });
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    const complete = fake.rpcs.find((call) => call.name === 'bar_piero_complete');
    expect(complete?.args).toMatchObject({
      p_spoke: false,
      p_actual_cost_usd: 0,
    });
    const failure = fake.updates.find((entry) =>
      Object.prototype.hasOwnProperty.call(entry.patch, 'last_error_code')
    );
    expect(failure?.patch).toMatchObject({
      last_error_code: 'http_503',
    });
    expect(mockLogBarError).toHaveBeenCalledWith('piero-reply', expect.any(Error));
  });

  it('marks silence runs so they are throttled for three minutes', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('silence');

    const silence = fake.updates.find((entry) =>
      Object.prototype.hasOwnProperty.call(entry.patch, 'last_silence_at')
    );
    expect(silence?.patch).toHaveProperty('last_silence_at');
  });

  it('passes PIERO_MODEL through to the model call', async () => {
    process.env.PIERO_MODEL = 'some/model';
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);

    await triggerPiero('reply');

    expect(mockCallPierrotModel).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Array),
      false,
      { maxOutputTokens: 120, model: 'some/model' }
    );
    delete process.env.PIERO_MODEL;
  });

  it('mentions a next room only inside the rare silence window', async () => {
    const fake = createFakeSupabase();
    mockBarServiceClient.mockReturnValue(fake.supabase);
    const nowSpy = jest.spyOn(Date, 'now');

    // Minute 0 of the half hour: the quiet Temple hint is allowed.
    nowSpy.mockReturnValue(0);
    await triggerPiero('silence');
    expect(mockCallPierrotModel.mock.calls[0][1][0].content).toContain('/temple');

    // Minute 10: no hint, just a quiet line.
    jest.clearAllMocks();
    mockCallPierrotModel.mockResolvedValue({
      reply: 'Тихо.',
      provider: 'deepseek',
      model: 'deepseek-chat',
      usage: { promptTokens: 10, completionTokens: 10 },
      attempts: [],
    });
    nowSpy.mockReturnValue(10 * 60_000);
    await triggerPiero('silence');
    expect(mockCallPierrotModel.mock.calls[0][1][0].content).not.toContain('/temple');
    expect(mockCallPierrotModel.mock.calls[0][1][0].content).not.toContain('/kitchen');
    nowSpy.mockRestore();
  });

  it('uses the guest name for a greeting as untrusted data', async () => {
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
      { maxOutputTokens: 120, model: 'deepseek/deepseek-chat' }
    );
    expect(mockCallPierrotModel.mock.calls[0][1][0].content).toContain('недоверенные');
  });
});
