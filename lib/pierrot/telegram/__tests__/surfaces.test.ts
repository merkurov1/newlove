/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  handleGuestMessageUpdate,
  handleInlineQueryUpdate,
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

  it('falls back to text when Telegram rejects a rich guest payload', async () => {
    let guestCalls = 0;
    const fetchImpl = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Rich answer', rich: null, provider: 'deepseek' });
      }
      guestCalls += 1;
      if (guestCalls === 1) {
        return jsonResponse({ ok: false, error_code: 400, description: 'Bad Request' }, 400);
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
    expect((telegram?.body.button as Record<string, unknown>).start_parameter).toBe('inline');
    expect(telegram?.body.button).not.toHaveProperty('type');
    expect(telegram?.body.button).not.toHaveProperty('parameter');
  });
});

describe('Telegram answerInlineQuery serialization', () => {
  it('sends a schema-valid article and a valid switch_pm button', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    await handleInlineQueryUpdate(inlineUpdate(' '), {
      siteUrl: 'https://example.test',
      webhookAuthentic: false,
      fetchImpl,
    });

    const telegram = calls.find((call) => call.url.includes('/answerInlineQuery'));
    const body = telegram?.body as Record<string, unknown>;
    const results = body.results as Array<Record<string, unknown>>;
    const result = results[0];
    const button = body.button as Record<string, unknown>;

    expect(body.inline_query_id).toBe('iq-test');
    expect(body.cache_time).toBe(0);
    expect(body.is_personal).toBe(true);
    expect(result.type).toBe('article');
    expect(String(result.id).length).toBeGreaterThanOrEqual(1);
    expect(String(result.id).length).toBeLessThanOrEqual(64);
    expect(String(result.title).length).toBeLessThanOrEqual(64);
    expect(String(result.description || '').length).toBeLessThanOrEqual(160);
    expect((result.input_message_content as Record<string, unknown>).type).toBe('text');
    expect(Object.keys(button).sort()).toEqual(['start_parameter', 'text']);
    expect(String(button.start_parameter)).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });

  it('downgrades a rejected rich_message to the full text answer', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let inlineCalls = 0;

    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });

      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Полный ответ на вопрос.', rich: null, provider: 'deepseek' });
      }

      inlineCalls += 1;
      if (inlineCalls === 1) {
        return jsonResponse(
          {
            ok: false,
            error_code: 400,
            description: "Bad Request: can't parse entities: Unsupported start tag",
          },
          400
        );
      }
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('Что нового?\nПроверь <это>'), {
      siteUrl: 'https://example.test',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('answered');
    const inlineBodies = calls
      .filter((call) => call.url.includes('/answerInlineQuery'))
      .map((call) => call.body as Record<string, unknown>);
    expect(inlineBodies).toHaveLength(2);

    const first = inlineBodies[0].results as Array<Record<string, unknown>>;
    expect((first[0].input_message_content as Record<string, unknown>).type).toBe('rich_message');

    const second = inlineBodies[1].results as Array<Record<string, unknown>>;
    const content = second[0].input_message_content as Record<string, unknown>;
    expect(content.type).toBe('text');
    const text = String(content.message_text);
    expect(text).toContain('Что нового?');
    expect(text).toContain('Полный ответ на вопрос.');
    expect(text.toLowerCase()).not.toContain('open the private chat');
  });

  it('does not retry after an ambiguous network failure', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      if (url.includes('/api/pierrot-web')) {
        return jsonResponse({ reply: 'Answer', rich: null, provider: 'deepseek' });
      }
      throw new Error('socket hang up');
    }) as unknown as typeof fetch;

    const result = await handleInlineQueryUpdate(inlineUpdate('question'), {
      siteUrl: 'https://example.test',
      webhookAuthentic: false,
      fetchImpl,
    });

    expect(result.outcome).toBe('failed');
    expect(calls.filter((call) => call.url.includes('/answerInlineQuery'))).toHaveLength(1);
  });
});
