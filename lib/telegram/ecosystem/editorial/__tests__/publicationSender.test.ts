/** @jest-environment node */

import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { createEditorialTelegramSender } from '../publication.server';

const ENV = { PIERROT_BOT_TOKEN: 'test-token-value' } as NodeJS.ProcessEnv;

function jsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

describe('editorial Telegram channel sender', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns only a confirmed positive message id', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return jsonResponse({ ok: true, result: { message_id: 91, chat: { id: -1001 } } });
    }) as unknown as typeof fetch;
    const sender = createEditorialTelegramSender(ENV, fetcher);

    const result = await sender({
      target: -1001,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: { kind: 'message', text: '<b>Текст</b>' },
      replyMarkup: { inline_keyboard: [] },
    });

    expect(result).toEqual({ ok: true, messageId: 91, chatId: -1001 });
    expect(calls[0].url).toBe('https://api.telegram.org/bottest-token-value/sendMessage');

    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({
      chat_id: -1001,
      text: '<b>Текст</b>',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [] },
    });
  });

  it('sends the media caption operation through sendPhoto', async () => {
    const fetcher = jest.fn(async () =>
      jsonResponse({ ok: true, result: { message_id: 92, chat: { id: -1001 } } })
    ) as unknown as typeof fetch;
    const sender = createEditorialTelegramSender(ENV, fetcher);

    await sender({
      target: '@merkurov_am',
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: {
        kind: 'photo',
        url: 'https://www.merkurov.love/photo.jpg',
        caption: '<b>Подпись</b>',
      },
    });

    const [url, init] = (fetcher as unknown as jest.Mock).mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body));

    expect(url).toContain('/sendPhoto');
    expect(body).toMatchObject({
      chat_id: '@merkurov_am',
      photo: 'https://www.merkurov.love/photo.jpg',
      caption: '<b>Подпись</b>',
    });
  });

  it('rejects a Telegram response without a message id', async () => {
    const fetcher = jest.fn(async () =>
      jsonResponse({ ok: true, result: { chat: { id: -1001 } } })
    ) as unknown as typeof fetch;
    const sender = createEditorialTelegramSender(ENV, fetcher);

    const result = await sender({
      target: -1001,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: { kind: 'message', text: 'text' },
    });

    expect(result).toMatchObject({ ok: false, error: 'telegram_error' });
  });

  it('rejects a failed Telegram API response', async () => {
    const fetcher = jest.fn(async () =>
      jsonResponse({ ok: false, error_code: 400, description: 'Bad Request' }, 400)
    ) as unknown as typeof fetch;
    const sender = createEditorialTelegramSender(ENV, fetcher);

    const result = await sender({
      target: -1001,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: { kind: 'message', text: 'text' },
    });

    expect(result).toMatchObject({ ok: false, error: '400: Bad Request' });
  });

  it('does not call the network when the token env name is missing', async () => {
    const fetcher = jest.fn() as unknown as typeof fetch;
    const sender = createEditorialTelegramSender({} as NodeJS.ProcessEnv, fetcher);

    const result = await sender({
      target: -1001,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: { kind: 'message', text: 'text' },
    });

    expect(result).toMatchObject({ ok: false, error: 'bot_token_missing' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never logs the token or request URL on a network failure', async () => {
    const errors: unknown[][] = [];
    jest.spyOn(console, 'error').mockImplementation((...args) => {
      errors.push(args);
    });
    const fetcher = jest.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    const sender = createEditorialTelegramSender(ENV, fetcher);

    const result = await sender({
      target: -1001,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      operation: { kind: 'message', text: 'text' },
    });
    const serialized = JSON.stringify(errors);

    expect(result).toMatchObject({ ok: false, error: 'telegram_request_failed' });
    expect(serialized).not.toContain('test-token-value');
    expect(serialized).not.toContain('api.telegram.org');
  });
});
