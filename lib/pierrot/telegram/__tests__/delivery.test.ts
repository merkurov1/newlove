/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Context } from 'grammy';
import { deliverTelegramReply } from '../delivery';

const originalRich = process.env.TELEGRAM_RICH_MESSAGES;
const originalToken = process.env.PIERROT_BOT_TOKEN;

beforeEach(() => {
  process.env.PIERROT_BOT_TOKEN = '123456:test-token';
});

afterEach(() => {
  if (originalRich === undefined) delete process.env.TELEGRAM_RICH_MESSAGES;
  else process.env.TELEGRAM_RICH_MESSAGES = originalRich;
  if (originalToken === undefined) delete process.env.PIERROT_BOT_TOKEN;
  else process.env.PIERROT_BOT_TOKEN = originalToken;
});

function context() {
  const sendMessage = jest.fn(async () => ({ message_id: 1 }));
  const ctx = {
    chat: { id: 42, type: 'private' },
    message: { message_id: 7, message_thread_id: 3 },
    api: { sendMessage },
  } as unknown as Context;
  return { ctx, sendMessage };
}

function richResponse(status: number, description = 'Bad Request'): Response {
  return new Response(JSON.stringify({ ok: false, error_code: status, description }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Telegram rich delivery fallback', () => {
  it('falls back to legacy HTML when Telegram rejects sendRichMessage', async () => {
    const { ctx, sendMessage } = context();
    const fetchImpl = jest.fn(async () => richResponse(404, 'Not Found')) as unknown as typeof fetch;

    const result = await deliverTelegramReply(ctx, {
      text: 'A **bold** answer',
      rich: {
        version: 1,
        blocks: [{ type: 'text', markdown: 'A **bold** answer' }],
      },
      messageThreadId: 3,
      fetchImpl,
    });

    expect(result.richUsed).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const [, html, options] = sendMessage.mock.calls[0] as unknown as [
      number,
      string,
      Record<string, unknown>,
    ];
    expect(html).toContain('<b>bold</b>');
    expect(options.message_thread_id).toBe(3);
  });

  it('does not duplicate a reply after an ambiguous network failure', async () => {
    const { ctx, sendMessage } = context();
    const fetchImpl = jest.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;

    await expect(
      deliverTelegramReply(ctx, {
        text: 'Answer',
        rich: { version: 1, blocks: [{ type: 'text', markdown: 'Answer' }] },
        fetchImpl,
        correlationId: 'tg_net_test',
      })
    ).rejects.toMatchObject({
      info: {
        method: 'sendRichMessage',
        correlationId: 'tg_net_test',
        ambiguous: true,
      },
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('splits a long legacy answer into multiple messages', async () => {
    const { ctx, sendMessage } = context();
    process.env.TELEGRAM_RICH_MESSAGES = '0';
    const fetchImpl = jest.fn() as unknown as typeof fetch;

    const result = await deliverTelegramReply(ctx, {
      text: 'word '.repeat(2_000),
      fetchImpl,
    });

    expect(result.richUsed).toBe(false);
    expect(sendMessage.mock.calls.length).toBeGreaterThan(1);
  });
});
