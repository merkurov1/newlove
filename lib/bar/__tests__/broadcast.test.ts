/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockLogBarError = jest.fn();

jest.mock('../server', () => ({
  logBarError: (...args: unknown[]) => mockLogBarError(...args),
}));

const { broadcastBarMessage } = require('../broadcast') as typeof import('../broadcast');

const message = {
  id: '11111111-1111-4111-8111-111111111111',
  seatId: 1,
  kind: 'guest' as const,
  body: 'hello',
  name: 'Анна',
  createdAt: '2026-12-21T12:00:00.000Z',
};

function fakeSupabase(httpSend: jest.Mock) {
  const channel = { httpSend };
  const setAuth = jest.fn(async () => undefined);
  const removeChannel = jest.fn(async () => 'ok');
  const channelFactory = jest.fn(() => channel);
  return {
    channel,
    setAuth,
    removeChannel,
    channelFactory,
    supabase: {
      realtime: { setAuth },
      channel: channelFactory,
      removeChannel,
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('broadcastBarMessage', () => {
  it('sets the server auth token and publishes the persisted message', async () => {
    const httpSend = jest.fn(async () => ({ success: true }));
    const fake = fakeSupabase(httpSend);

    await broadcastBarMessage(fake.supabase as never, message);

    expect(fake.setAuth).toHaveBeenCalledTimes(1);
    expect(fake.channelFactory).toHaveBeenCalledWith('bar:room', { config: { private: true } });
    expect(httpSend).toHaveBeenCalledWith('message', message, { timeout: 4000 });
    expect(fake.setAuth.mock.invocationCallOrder[0]).toBeLessThan(
      httpSend.mock.invocationCallOrder[0]
    );
    expect(fake.removeChannel).toHaveBeenCalled();
  });

  it('logs a specific broadcast failure without throwing into the message request', async () => {
    const httpSend = jest.fn(async () => {
      throw new Error('403 Forbidden: no permission');
    });
    const fake = fakeSupabase(httpSend);

    await expect(broadcastBarMessage(fake.supabase as never, message)).resolves.toBeUndefined();
    expect(mockLogBarError).toHaveBeenCalledWith(
      'realtime-broadcast-auth-failed',
      expect.stringContaining('topic=bar:room event=message')
    );
    expect(String(mockLogBarError.mock.calls[0]?.[1])).not.toContain('hello');
  });
});
