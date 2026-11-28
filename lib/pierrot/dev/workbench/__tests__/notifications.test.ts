/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  DEV_NOTIFICATION_CLAIM_KEY_MAX,
  DEV_NOTIFICATION_CLAIM_TTL_MS,
  devNotificationClaimKey,
  notifyDevOwner,
  type DevNotificationDeps,
} from '../notifications';

const originalEnv = { ...process.env };

const input = {
  eventKey: 'task-completed:task-1:attempt-1',
  title: 'Pierrot Dev · task completed',
  lines: ['Temple <work> & copy', 'Attempt 1 finished and was handed to review.'],
  url: 'https://github.com/merkurov1/newlove/pull/1?a=1&b=2',
};

function createStore(initial: Record<string, unknown> = {}) {
  const settings = new Map<string, unknown>(Object.entries(initial));

  const store: NonNullable<DevNotificationDeps['store']> = {
    get: async (key) => (settings.get(key) as never) ?? null,
    claim: async (key, value) => {
      if (settings.has(key)) return false;
      settings.set(key, value);
      return true;
    },
    release: async (key) => {
      settings.delete(key);
    },
    save: async (key, value) => {
      settings.set(key, value);
    },
  };

  return { settings, store };
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.PIERROT_OWNER_TELEGRAM_ID = '123456789';
  delete process.env.MY_TELEGRAM_ID;
  delete process.env.TELEGRAM_ALLOWED_USER_IDS;
});

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('dev owner notifications', () => {
  it('keeps every claim key inside the settings table limit', () => {
    const shortKey = 'push-completed:' + 'a'.repeat(40);
    expect(devNotificationClaimKey(shortKey)).toBe(`notified:${shortKey}`);

    const completionKey = `task-completed:${'11111111-1111-4111-8111-111111111111'}:${'aaaaaaaa-1111-4111-8111-111111111111'}`;
    const key = devNotificationClaimKey(completionKey);

    // `pierrot_dev_settings.key` is CHECK (length BETWEEN 1 AND 80). The raw
    // completion key is 97 chars and used to make every claim insert fail.
    expect(key.length).toBeLessThanOrEqual(DEV_NOTIFICATION_CLAIM_KEY_MAX);
    expect(key).toMatch(/^notified:[a-f0-9]{64}$/);
    expect(devNotificationClaimKey(completionKey)).toBe(key);
  });

  it('does not lose a long completion claim to the settings key limit', async () => {
    const settings = new Map<string, unknown>();
    // Mirrors the real table: the CHECK rejects anything longer than 80 chars,
    // `tryClaimSetting` catches the error and reports a lost claim.
    const store: NonNullable<DevNotificationDeps['store']> = {
      get: async (key) => (settings.get(key) as never) ?? null,
      claim: async (key, value) => {
        if (key.length > 80 || settings.has(key)) return false;
        settings.set(key, value);
        return true;
      },
      release: async (key) => {
        settings.delete(key);
      },
      save: async (key, value) => {
        settings.set(key, value);
      },
    };
    const send = jest.fn(async () => ({ messageId: 42, chatId: 123456789 }));
    const completionInput = {
      ...input,
      eventKey: `task-completed:${'11111111-1111-4111-8111-111111111111'}:${'aaaaaaaa-1111-4111-8111-111111111111'}`,
    };

    await expect(notifyDevOwner(completionInput, { send, store })).resolves.toBe(true);
    await expect(notifyDevOwner(completionInput, { send, store })).resolves.toBe(false);

    expect(send).toHaveBeenCalledTimes(1);
    expect([...settings.keys()]).toHaveLength(1);
    expect([...settings.keys()][0].length).toBeLessThanOrEqual(80);
  });

  it('delivers and dedupes a real task-completion event key', async () => {
    const { settings, store } = createStore();
    const send = jest.fn(async () => ({ messageId: 42, chatId: 123456789 }));
    const completionInput = {
      ...input,
      eventKey: `task-completed:${'11111111-1111-4111-8111-111111111111'}:${'aaaaaaaa-1111-4111-8111-111111111111'}`,
    };

    await expect(notifyDevOwner(completionInput, { send, store })).resolves.toBe(true);
    await expect(notifyDevOwner(completionInput, { send, store })).resolves.toBe(false);

    expect(send).toHaveBeenCalledTimes(1);
    expect([...settings.keys()]).toHaveLength(1);
    expect([...settings.keys()][0].length).toBeLessThanOrEqual(DEV_NOTIFICATION_CLAIM_KEY_MAX);
    expect(settings.get(devNotificationClaimKey(completionInput.eventKey))).toMatchObject({
      status: 'sent',
    });
  });

  it('sends exactly one HTML-safe notification for a completion event', async () => {
    const { settings, store } = createStore();
    const send = jest.fn(async () => ({ messageId: 42, chatId: 123456789 }));

    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(true);
    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(false);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      123456789,
      [
        '<b>Pierrot Dev · task completed</b>',
        '',
        'Temple &lt;work&gt; &amp; copy',
        'Attempt 1 finished and was handed to review.',
        '',
        'https://github.com/merkurov1/newlove/pull/1?a=1&amp;b=2',
      ].join('\n'),
      { disableLinkPreview: true, timeoutMs: 8000 }
    );
    expect(settings.get(`notified:${input.eventKey}`)).toMatchObject({
      status: 'sent',
    });
  });

  it('releases the claim after a failed send so a retry can deliver once', async () => {
    const { settings, store } = createStore();
    const send = jest
      .fn<() => Promise<{ messageId: number; chatId: number } | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ messageId: 42, chatId: 123456789 });

    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(false);
    expect(settings.has(`notified:${input.eventKey}`)).toBe(false);

    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(true);
    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(false);

    expect(send).toHaveBeenCalledTimes(2);
  });

  it('recovers only a stale in-flight claim, never a recent one', async () => {
    const key = `notified:${input.eventKey}`;
    const now = Date.now();
    const { store } = createStore({
      [key]: {
        status: 'sending',
        at: new Date(now - 1000).toISOString(),
      },
    });
    const send = jest.fn(async () => ({ messageId: 42, chatId: 123456789 }));

    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();

    const stale = createStore({
      [key]: {
        status: 'sending',
        at: new Date(now - DEV_NOTIFICATION_CLAIM_TTL_MS - 1000).toISOString(),
      },
    });

    await expect(
      notifyDevOwner(input, { send, store: stale.store })
    ).resolves.toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no owner is configured', async () => {
    delete process.env.PIERROT_OWNER_TELEGRAM_ID;
    const { settings, store } = createStore();
    const send = jest.fn(async () => ({ messageId: 42, chatId: 123456789 }));

    await expect(notifyDevOwner(input, { send, store })).resolves.toBe(false);

    expect(send).not.toHaveBeenCalled();
    expect(settings.size).toBe(0);
  });
});
