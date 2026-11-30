import { logTempleEvent } from '@/lib/templeLogger';

const getSession = jest.fn();

jest.mock('@/lib/supabase-browser', () => ({
  supabase: {
    auth: {
      getSession: () => getSession(),
    },
  },
}));

describe('logTempleEvent persistence result', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getSession.mockResolvedValue({ data: { session: null } });
    window.localStorage.clear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns true only when the server confirms the write', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ ok: true }),
    } as Response);

    await expect(
      logTempleEvent({ event_type: 'ABSOLUTION', message: 'receipt' })
    ).resolves.toBe(true);
  });

  it('returns false for a failed HTTP write', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ ok: false }),
    } as Response);

    await expect(
      logTempleEvent({ event_type: 'ABSOLUTION', message: 'receipt' })
    ).resolves.toBe(false);
  });

  it('returns false when the network throws', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));

    await expect(
      logTempleEvent({ event_type: 'ABSOLUTION', message: 'receipt' })
    ).resolves.toBe(false);
  });

  it('uses the signed Telegram token only as a bearer fallback', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ ok: true }),
    } as Response);
    global.fetch = fetchMock;

    await logTempleEvent({
      event_type: 'ABSOLUTION',
      message: 'Completed the Absolution ritual.',
      author: 'Anonymous',
      completionKey: 'completion-key-1234567890',
      bearerToken: 'signed-telegram-token',
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;

    expect(init.headers).toMatchObject({
      Authorization: 'Bearer signed-telegram-token',
    });
    expect(body.completion_key).toBe('completion-key-1234567890');
  });

  it('prefers a Supabase access token over a Telegram fallback', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'supabase-token' } },
    });
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ ok: true }),
    } as Response);
    global.fetch = fetchMock;

    await logTempleEvent({
      event_type: 'ABSOLUTION',
      message: 'Completed the Absolution ritual.',
      bearerToken: 'signed-telegram-token',
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(init.headers).toMatchObject({
      Authorization: 'Bearer supabase-token',
    });
  });
});
