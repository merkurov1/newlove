/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  handleGuestMessageUpdate,
  handleInlineQueryUpdate,
  INLINE_BACKEND_TIMEOUT_MS,
} from '../surfaces';

const originalToken = process.env.PIERROT_BOT_TOKEN;

function guestUpdate(query = 'Summarise this') {
  return {
    update_id: 10,
    guest_message: {
      message_id: 20,
      guest_query_id: 'gq-test',
      text: `@PierrotAi_bot ${query}`,
      from: { id: 111, is_bot: false, first_name: 'Ann' },
      chat: { id: -100, type: 'supergroup' },
      reply_to_message: { message_id: 19, text: 'Referenced message' },
      entities: [{ type: 'mention', offset: 0, length: 14 }],
    },
  };
}

function inlineUpdate(query: string) {
  return {
    update_id: 11,
    inline_query: {
      id: 'iq-test',
      from: { id: 111, is_bot: false, first_name: 'Ann' },
      query,
      offset: '',
      chat_type: 'private',
    },
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  process.env.PIERROT_BOT_TOKEN = '123456:test-token';
});

afterEach(() => {
  if (originalToken === undefined) delete process.env.PIERROT_BOT_TOKEN;
  else process.env.PIERROT_BOT_TOKEN = originalToken;
});

describe('Telegram surface handlers', () => {
  it('answers a guest query in the same chat using only supplied context', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });

      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Guest answer', rich: null, provider: 'deepseek', requestId: 'req' });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleGuestMessageUpdate(guestUpdate(), {
      siteUrl: 'https://example.test',
      internalSecret: 'secret',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: true,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');

    const backend = calls.find((call) => call.url.includes('/api/pierrot-web'));
    expect(backend?.body.message).toBe('Summarise this');
    expect(
      (backend?.body.context as { telegram?: { context?: string } } | undefined)?.telegram?.context
    ).toContain('Referenced message');
    const headers = (fetchImpl as unknown as { mock: { calls: Array<[unknown, RequestInit]> } }).mock
      .calls[0][1].headers as Record<string, string>;
    expect(headers['x-telegram-assistant']).toBe('1');
    expect(headers['x-telegram-scope-key']).toBe('guest:-100');

    const telegram = calls.find((call) => call.url.includes('/answerGuestQuery'));
    expect(telegram?.body.guest_query_id).toBe('gq-test');
    expect((telegram?.body.result as Record<string, unknown>).type).toBe('article');
  });

  it('falls back to the full answer when Telegram rejects a rich guest payload', async () => {
    let guestCalls = 0;
    const guestBodies: Array<Record<string, unknown>> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({
          reply: 'Первая строка.\n\n**Вторая строка** с деталями.',
          rich: null,
          provider: 'deepseek',
        });
      }
      guestCalls += 1;
      guestBodies.push(init?.body ? JSON.parse(String(init.body)) : {});
      if (guestCalls === 1) {
        return jsonResponse(
          { ok: false, error_code: 400, description: 'Bad Request: can not parse rich message' },
          400
        );
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleGuestMessageUpdate(guestUpdate(), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    expect(guestCalls).toBe(2);

    const first = guestBodies[0].result as {
      input_message_content: { type: string };
    };
    expect(first.input_message_content.type).toBe('rich_message');

    const fallback = guestBodies[1].result as {
      input_message_content: { type: string; message_text?: string };
      title?: string;
    };
    expect(fallback.input_message_content.type).toBe('text');
    expect(fallback.input_message_content.message_text).toContain('Первая строка.');
    expect(fallback.input_message_content.message_text).toContain('Вторая строка с деталями.');
    expect(fallback.input_message_content.message_text).not.toContain('Open the private chat');
    expect(fallback.title).not.toBe('Open the private chat');
  });

  it('returns a valid personal inline result and never marks it shareable', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Inline answer', rich: null, provider: 'deepseek' });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('what is new?'), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
    expect(telegram?.body.is_personal).toBe(true);
    expect(telegram?.body.cache_time).toBe(0);
    expect(Array.isArray(telegram?.body.results)).toBe(true);
  });

  it('includes the original inline question before the answer in the delivered message', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Inline answer', rich: null, provider: 'deepseek' });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('Что нового?\nПроверь <это> & то'), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
    const results = telegram?.body.results as Array<{
      input_message_content?: {
        type?: string;
        rich_message?: { html?: string };
        message_text?: string;
      };
    }>;
    const content = results?.[0]?.input_message_content;
    const delivered =
      content?.type === 'rich_message'
        ? content.rich_message?.html || ''
        : content?.message_text || '';

    expect(delivered).toContain(
      '<blockquote>Что нового?<br>Проверь &lt;это&gt; &amp; то</blockquote>'
    );
    expect(delivered).toContain('Inline answer');
    expect(delivered.indexOf('Что нового?')).toBeLessThan(delivered.indexOf('Inline answer'));
  });

  it('answers an empty inline query with switch_pm without calling the backend', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate(' '), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    expect(calls.some((call) => call.url.includes('/api/pierrot-web'))).toBe(false);
    const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
    expect(telegram?.body.button).toEqual({
      text: 'Open @PierrotAi_bot',
      start_parameter: 'inline',
    });
    expect(telegram?.body.button).not.toHaveProperty('type');
    expect(telegram?.body.button).not.toHaveProperty('parameter');
  });

  it('keeps the original question and full answer when Telegram rejects the rich payload', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({
          reply: 'Первая строка ответа.\n\nВторая строка с деталями.',
          rich: null,
          provider: 'deepseek',
        });
      }
      const telegramCalls = calls.filter((call) => call.url.includes('/answerInlineQuery'));
      if (telegramCalls.length === 1) {
        return jsonResponse(
          { ok: false, error_code: 400, description: 'Bad Request: can not parse rich message' },
          400
        );
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('Что нового?\nРасскажи кратко'), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    const telegramCalls = calls.filter((call) => call.url.includes('/answerInlineQuery'));
    expect(telegramCalls).toHaveLength(2);

    const firstResults = telegramCalls[0].body.results as Array<{
      input_message_content: { type: string };
    }>;
    expect(firstResults[0].input_message_content.type).toBe('rich_message');
    expect(firstResults[0]).not.toHaveProperty('fallback_input_message_content');

    const fallbackResults = telegramCalls[1].body.results as Array<{
      input_message_content: { type: string; message_text?: string };
    }>;
    const content = fallbackResults[0].input_message_content;
    expect(content.type).toBe('text');
    expect(content.message_text).toContain(
      '<blockquote>Что нового?\nРасскажи кратко</blockquote>'
    );
    expect(content.message_text).toContain('Первая строка ответа.');
    expect(content.message_text).toContain('Вторая строка с деталями.');
    expect(content.message_text).not.toContain('Open the private chat to view this answer');
  });

  it('uses the text channel when a rich answer contains inline-incompatible media', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({
          reply: 'Фотография с подписью.',
          rich: {
            version: 1,
            blocks: [
              { type: 'text', markdown: 'Фотография с подписью.' },
              {
                type: 'gallery',
                images: [{ src: 'https://example.test/photo.jpg', alt: 'photo' }],
              },
            ],
          },
          provider: 'deepseek',
        });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('Что на фото?\nПокажи ответ'), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
    const results = telegram?.body.results as Array<{
      input_message_content: { type: string; message_text?: string; rich_message?: { html?: string } };
    }>;
    const content = results[0].input_message_content;
    expect(content.type).toBe('text');
    expect(content.message_text).toContain('<blockquote>Что на фото?\nПокажи ответ</blockquote>');
    expect(content.message_text).toContain('Фотография с подписью.');
    expect(content.rich_message?.html || '').not.toContain('<img');
  });

  it('logs a sanitized Telegram 400 when the text fallback also fails', async () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    let answerCalls = 0;
    const fetchImpl = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Inline answer', rich: null, provider: 'deepseek' });
      }
      answerCalls += 1;
      if (answerCalls === 1) {
        return jsonResponse(
          { ok: false, error_code: 400, description: 'Bad Request: can not parse rich message' },
          400
        );
      }
      return jsonResponse(
        {
          ok: false,
          error_code: 400,
          description:
            'Bad Request: query is too old and response timeout expired or query ID is invalid bot123456:secret-token 987654321 @private_user https://example.com/?q=secret',
        },
        400
      );
    }) as unknown as typeof fetch;

    try {
      const result = await handleInlineQueryUpdate(inlineUpdate('private inline question'), {
        siteUrl: 'https://example.test',
        botUsername: 'PierrotAi_bot',
        webhookAuthentic: false,
        fetchImpl,
      });

      expect(result.outcome).toBe('failed');
      expect(answerCalls).toBe(2);

      const logs = infoSpy.mock.calls.map((call) => String(call[0]));
      const delivery = logs.find((line) => line.includes('"stage":"delivery"'));
      expect(delivery).toBeTruthy();
      expect(delivery).toContain('"errorCode":"telegram_400"');
      expect(delivery).toContain('"fallback":true');
      expect(delivery).toContain('"queryExpired":true');
      expect(delivery).toContain('"payloadKind":"text"');
      expect(delivery).toContain('"richRejectionCode":"telegram_400"');
      expect(delivery).toContain('"richRejectionDescription":"Bad Request: can not parse rich message"');
      expect(delivery).toContain('bot<redacted>');
      expect(delivery).toContain('<number>');
      expect(delivery).toContain('@<redacted>');
      expect(delivery).toContain('<url>');
      expect(delivery).not.toContain('secret-token');
      expect(delivery).not.toContain('987654321');
      expect(delivery).not.toContain('private_user');
      expect(delivery).not.toContain('private inline question');
      expect(delivery).not.toContain('Inline answer');
    } finally {
      infoSpy.mockRestore();
    }
  });

  it.each([
    'Bad Request: query is too old and response timeout expired or query ID is invalid',
    'Bad Request: query ID is invalid',
  ])('does not retry a rich payload after an expired query id: %s', async (description) => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    let answerCalls = 0;
    const fetchImpl = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Inline answer', rich: null, provider: 'deepseek' });
      }
      answerCalls += 1;
      return jsonResponse({ ok: false, error_code: 400, description }, 400);
    }) as unknown as typeof fetch;

    try {
      const result = await handleInlineQueryUpdate(inlineUpdate('expired question'), {
        siteUrl: 'https://example.test',
        botUsername: 'PierrotAi_bot',
        webhookAuthentic: false,
        fetchImpl,
      });

      expect(result.outcome).toBe('failed');
      expect(answerCalls).toBe(1);
      const logs = infoSpy.mock.calls.map((call) => String(call[0]));
      const delivery = logs.find((line) => line.includes('"stage":"delivery"'));
      expect(delivery).toContain('"queryExpired":true');
      expect(delivery).toContain('"fallback":false');
    } finally {
      infoSpy.mockRestore();
    }
  });

  it('stops waiting for a slow backend before Telegram expires the query id', async () => {
    jest.useFakeTimers();
    try {
      const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
      const fetchImpl = jest.fn(
        async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
          const url = String(input);
          calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
          if (url.includes('/api/pierrot-web')) {
            return new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
              });
            });
          }
          return jsonResponse({ ok: true, result: true });
        }
      ) as unknown as typeof fetch;

      const handled = handleInlineQueryUpdate(inlineUpdate('slow backend question 4411'), {
        siteUrl: 'https://example.test',
        botUsername: 'PierrotAi_bot',
        webhookAuthentic: false,
        fetchImpl,
      });

      await jest.advanceTimersByTimeAsync(INLINE_BACKEND_TIMEOUT_MS + 50);
      const result = await handled;

      expect(result.outcome).toBe('failed');
      const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
      expect(telegram).toBeTruthy();
      const results = telegram?.body.results as Array<{
        input_message_content: { message_text?: string };
      }>;
      expect(results[0].input_message_content.message_text).toContain(
        'This request could not be completed inline'
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('serves a cache hit without calling the backend again', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Cached answer', rich: null, provider: 'deepseek' });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const cacheQuestion = 'unique cache question 9911\nвторая строка';
    const first = await handleInlineQueryUpdate(inlineUpdate(cacheQuestion), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });
    const second = await handleInlineQueryUpdate(inlineUpdate(cacheQuestion), {
      siteUrl: 'https://example.test',
      botUsername: 'PierrotAi_bot',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(first.outcome).toBe('answered');
    expect(second.outcome).toBe('answered');
    expect(calls.filter((call) => call.url.includes('/api/pierrot-web'))).toHaveLength(1);
    const telegramCalls = calls.filter((call) => call.url.includes('/answerInlineQuery'));
    expect(telegramCalls).toHaveLength(2);
    const secondResults = telegramCalls[1].body.results as Array<{
      input_message_content: { message_text?: string; rich_message?: { html?: string } };
    }>;
    const content = secondResults[0].input_message_content;
    const delivered = content.rich_message?.html || content.message_text || '';
    expect(delivered).toContain('Cached answer');
    expect(delivered).toContain(
      '<blockquote>unique cache question 9911<br>вторая строка</blockquote>'
    );
  });

  it('logs non-sensitive payload and timing diagnostics for a successful rich answer', async () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    const fetchImpl = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Diagnostic answer', rich: null, provider: 'deepseek' });
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    try {
      const result = await handleInlineQueryUpdate(inlineUpdate('diagnostic question 8811'), {
        siteUrl: 'https://example.test',
        botUsername: 'PierrotAi_bot',
        webhookAuthentic: false,
        fetchImpl,
      });

      expect(result.outcome).toBe('answered');
      const logs = infoSpy.mock.calls.map((call) => String(call[0]));
      const completed = logs.find((line) => line.includes('"stage":"completed"'));
      expect(completed).toBeTruthy();
      expect(completed).toContain('"payloadKind":"rich_message"');
      expect(completed).toContain('"fallback":false');
      expect(completed).toContain('"backendDurationMs":');
      expect(completed).toContain('"deliveryDurationMs":');
      expect(completed).not.toContain('diagnostic question 8811');
      expect(completed).not.toContain('Diagnostic answer');
    } finally {
      infoSpy.mockRestore();
    }
  });
});
