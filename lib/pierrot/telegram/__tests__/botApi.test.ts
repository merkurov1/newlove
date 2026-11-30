/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  answerInlineQuery,
  callTelegramApi,
  isRichContentRejected,
  safeCorrelationId,
  TelegramApiError,
  telegramApiDiagnostic,
} from '../botApi';

const originalToken = process.env.PIERROT_BOT_TOKEN;

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function capturedFetch(response: () => Response | Promise<Response>) {
  return jest.fn(async () => response()) as unknown as typeof fetch;
}

beforeEach(() => {
  process.env.PIERROT_BOT_TOKEN = '123456:secret-token-value';
});

afterEach(() => {
  if (originalToken === undefined) delete process.env.PIERROT_BOT_TOKEN;
  else process.env.PIERROT_BOT_TOKEN = originalToken;
});

async function expectTelegramError(promise: Promise<unknown>): Promise<TelegramApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(TelegramApiError);
    return error as TelegramApiError;
  }
  throw new Error('Expected TelegramApiError.');
}

describe('Telegram API safe diagnostics', () => {
  it('records method, error_code, description and correlation id for a 400', async () => {
    const fetchImpl = capturedFetch(() =>
      jsonResponse(
        {
          ok: false,
          error_code: 400,
          description: "Bad Request: can't parse entities: Unsupported start tag",
        },
        400
      )
    );

    const error = await expectTelegramError(
      callTelegramApi(
        'answerInlineQuery',
        { results: [] },
        {
          fetchImpl,
          correlationId: 'tgq_abc123',
        }
      )
    );

    expect(error.info).toEqual({
      method: 'answerInlineQuery',
      errorCode: 400,
      description: "Bad Request: can't parse entities: Unsupported start tag",
      retryAfter: null,
      ambiguous: false,
      correlationId: 'tgq_abc123',
    });
    expect(telegramApiDiagnostic(error)).toEqual(error.info);
  });

  it('classifies every 400 description as an atomic content rejection', async () => {
    const descriptions = [
      "Bad Request: can't parse entities: Unsupported start tag",
      'Bad Request: BUTTON_TYPE_INVALID',
      'Bad Request: message is too long',
      'Bad Request: query is too old and response timeout expired or query ID is invalid',
    ];

    for (const description of descriptions) {
      const error = await expectTelegramError(
        callTelegramApi(
          'answerInlineQuery',
          {},
          {
            fetchImpl: capturedFetch(() =>
              jsonResponse({ ok: false, error_code: 400, description }, 400)
            ),
            correlationId: 'tgq_400',
          }
        )
      );

      expect(error.info.errorCode).toBe(400);
      expect(error.info.ambiguous).toBe(false);
      expect(isRichContentRejected(error)).toBe(true);
      expect(telegramApiDiagnostic(error).description).toBe(description);
    }
  });

  it('distinguishes a 404 unsupported method from an ambiguous network failure', async () => {
    const notFound = await expectTelegramError(
      callTelegramApi(
        'sendRichMessage',
        {},
        {
          fetchImpl: capturedFetch(() =>
            jsonResponse({ ok: false, error_code: 404, description: 'Not Found' }, 404)
          ),
          correlationId: 'tgg_404',
        }
      )
    );

    expect(notFound.info.errorCode).toBe(404);
    expect(notFound.info.ambiguous).toBe(false);

    const network = await expectTelegramError(
      callTelegramApi(
        'sendRichMessage',
        {},
        {
          fetchImpl: (async () => {
            throw new Error('socket hang up');
          }) as unknown as typeof fetch,
          correlationId: 'tgg_net',
        }
      )
    );

    expect(network.info).toMatchObject({
      method: 'sendRichMessage',
      errorCode: null,
      ambiguous: true,
      correlationId: 'tgg_net',
    });
    expect(network.info.description).toBe('Telegram API is unreachable.');
  });

  it('retains retry_after for a rate limit without leaking the payload', async () => {
    const payload = { chat_id: 999, text: 'private message body' };
    const error = await expectTelegramError(
      callTelegramApi('sendMessage', payload, {
        fetchImpl: capturedFetch(() =>
          jsonResponse(
            {
              ok: false,
              error_code: 429,
              description: 'Too Many Requests: retry after 7',
              parameters: { retry_after: 7 },
            },
            429
          )
        ),
        correlationId: 'tg_429',
      })
    );

    expect(error.info.errorCode).toBe(429);
    expect(error.info.retryAfter).toBe(7);
    expect(JSON.stringify(error.info)).not.toContain('private message body');
    expect(JSON.stringify(error.info)).not.toContain('999');
  });

  it('redacts a bot token and control characters from a description', async () => {
    const error = await expectTelegramError(
      callTelegramApi(
        'answerInlineQuery',
        {},
        {
          fetchImpl: capturedFetch(() =>
            jsonResponse(
              {
                ok: false,
                error_code: 401,
                description: 'Unauthorized: bot123456:secret-token-value\nbad',
              },
              401
            )
          ),
        }
      )
    );

    expect(error.info.description).not.toContain('secret-token-value');
    expect(error.info.description).toContain('bot<redacted>');
    expect(error.info.description).not.toContain('\n');
  });

  it('accepts only opaque correlation ids', () => {
    expect(safeCorrelationId('tgq_abc-123')).toBe('tgq_abc-123');
    expect(safeCorrelationId('user 42')).toBeNull();
    expect(safeCorrelationId('x'.repeat(81))).toBeNull();
    expect(safeCorrelationId(undefined)).toBeNull();
  });

  it('serializes answerInlineQuery without secret fields', async () => {
    let sent: Record<string, unknown> | null = null;
    const fetchImpl = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent = init?.body ? JSON.parse(String(init.body)) : null;
      return jsonResponse({ ok: true, result: true });
    }) as unknown as typeof fetch;

    await answerInlineQuery({
      inlineQueryId: 'iq-1',
      results: [{ type: 'article', id: 'a_1' }],
      cacheTime: 5_000,
      isPersonal: true,
      button: { text: 'Open', start_parameter: 'inline' },
      fetchImpl,
      correlationId: 'tgq_ok',
    });

    expect(sent).toEqual({
      inline_query_id: 'iq-1',
      results: [{ type: 'article', id: 'a_1' }],
      cache_time: 300,
      is_personal: true,
      button: { text: 'Open', start_parameter: 'inline' },
    });
    expect(JSON.stringify(sent)).not.toContain('secret-token-value');
  });
});
