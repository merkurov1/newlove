import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/botApi');

import { isTelegramDeliveryMethod, markTelegramDelivery } from './requestContext';

/**
 * Direct Bot API calls for methods that grammY 1.38 does not type yet:
 * answerGuestQuery, answerInlineQuery rich content and sendRichMessage.
 *
 * The token is read from the environment on the server only. Errors expose a
 * numeric code and a short description, never the request body or token.
 */

export type TelegramApiErrorInfo = {
  /** Telegram Bot API method name. Never includes the token or URL. */
  method: string;
  errorCode: number | null;
  description: string;
  retryAfter: number | null;
  /** True when no HTTP response was received, so delivery is unknown. */
  ambiguous: boolean;
  /**
   * Opaque request correlation id (already hashed by the caller). It identifies
   * the log line, not a user, chat or inline query.
   */
  correlationId: string | null;
};

export class TelegramApiError extends Error {
  readonly info: TelegramApiErrorInfo;

  constructor(info: TelegramApiErrorInfo) {
    super(info.description);
    this.name = 'TelegramApiError';
    this.info = info;
  }
}

/** Keeps only characters that are safe to put in a structured log field. */
export function safeCorrelationId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(trimmed) ? trimmed : null;
}

/**
 * Content-free diagnostic for one failed Telegram call. It contains the method,
 * error code, sanitized description, retry hint and correlation id. It never
 * contains the token, request body, message text or a user/chat identifier.
 */
export function telegramApiDiagnostic(error: unknown): {
  method: string;
  errorCode: number | null;
  description: string;
  retryAfter: number | null;
  ambiguous: boolean;
  correlationId: string | null;
} {
  if (error instanceof TelegramApiError) {
    return {
      method: error.info.method,
      errorCode: error.info.errorCode,
      description: error.info.description,
      retryAfter: error.info.retryAfter,
      ambiguous: error.info.ambiguous,
      correlationId: error.info.correlationId,
    };
  }

  return {
    method: 'unknown',
    errorCode: null,
    description: 'Telegram API request failed',
    retryAfter: null,
    ambiguous: false,
    correlationId: null,
  };
}

function botToken(): string | null {
  const token = (process.env.PIERROT_BOT_TOKEN || '').trim();
  return token || null;
}

function safeDescription(value: unknown): string {
  const text = typeof value === 'string' ? value : 'Telegram API request failed';
  return text
    .replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot<redacted>')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, 300);
}

type TelegramCallOptions = {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Opaque, already-hashed request id. Never a user, chat or query id. */
  correlationId?: string | null;
};

export async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  options: TelegramCallOptions = {}
): Promise<T> {
  const correlationId = safeCorrelationId(options.correlationId);
  const token = botToken();
  if (!token) {
    throw new TelegramApiError({
      method,
      errorCode: null,
      description: 'Bot token is not configured.',
      retryAfter: null,
      ambiguous: false,
      correlationId,
    });
  }

  const timeoutMs = Math.max(1_000, Math.min(60_000, Math.trunc(options.timeoutMs ?? 20_000)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const doFetch = options.fetchImpl ?? fetch;

  let response: Response;

  try {
    response = await doFetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    throw new TelegramApiError({
      method,
      errorCode: null,
      description: 'Telegram API is unreachable.',
      retryAfter: null,
      ambiguous: true,
      correlationId,
    });
  }

  const data = (await response.json().catch(() => null)) as
    | {
        ok?: boolean;
        result?: T;
        description?: string;
        error_code?: number;
        parameters?: { retry_after?: number };
      }
    | null;
  clearTimeout(timer);

  if (!response.ok || data?.ok !== true) {
    throw new TelegramApiError({
      method,
      errorCode: typeof data?.error_code === 'number' ? data.error_code : response.status || null,
      description: safeDescription(data?.description),
      retryAfter:
        typeof data?.parameters?.retry_after === 'number' ? data.parameters.retry_after : null,
      ambiguous: false,
      correlationId,
    });
  }

  if (isTelegramDeliveryMethod(method)) {
    // Confirmed delivery. The webhook marks the update completed before the
    // handler continues, so a crash after this point cannot duplicate a reply.
    await markTelegramDelivery();
  }

  return data?.result as T;
}

export async function answerGuestQuery(input: {
  guestQueryId: string;
  result: Record<string, unknown>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  correlationId?: string | null;
}): Promise<void> {
  if (!input.guestQueryId) throw new Error('Missing guest_query_id.');
  await callTelegramApi(
    'answerGuestQuery',
    {
      guest_query_id: input.guestQueryId,
      result: input.result,
    },
    {
      timeoutMs: input.timeoutMs,
      fetchImpl: input.fetchImpl,
      correlationId: input.correlationId,
    }
  );
}

export async function answerInlineQuery(input: {
  inlineQueryId: string;
  results: Array<Record<string, unknown>>;
  cacheTime: number;
  isPersonal: boolean;
  button?: Record<string, unknown>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  correlationId?: string | null;
}): Promise<void> {
  if (!input.inlineQueryId) throw new Error('Missing inline_query_id.');
  await callTelegramApi(
    'answerInlineQuery',
    {
      inline_query_id: input.inlineQueryId,
      results: input.results.slice(0, 50),
      cache_time: Math.max(0, Math.min(300, Math.trunc(input.cacheTime))),
      is_personal: Boolean(input.isPersonal),
      ...(input.button ? { button: input.button } : {}),
    },
    {
      timeoutMs: input.timeoutMs ?? 10_000,
      fetchImpl: input.fetchImpl,
      correlationId: input.correlationId,
    }
  );
}

export type SendRichMessageInput = {
  chatId: number | string;
  html: string;
  messageThreadId?: number | null;
  replyToMessageId?: number | null;
  replyMarkup?: Record<string, unknown>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  correlationId?: string | null;
};

export async function sendRichMessage(input: SendRichMessageInput): Promise<void> {
  await callTelegramApi(
    'sendRichMessage',
    {
      chat_id: input.chatId,
      rich_message: { html: input.html },
      ...(input.messageThreadId ? { message_thread_id: input.messageThreadId } : {}),
      ...(input.replyToMessageId
        ? {
            reply_parameters: {
              message_id: input.replyToMessageId,
              allow_sending_without_reply: true,
            },
          }
        : {}),
      ...(input.replyMarkup ? { reply_markup: input.replyMarkup } : {}),
    },
    {
      timeoutMs: input.timeoutMs ?? 20_000,
      fetchImpl: input.fetchImpl,
      correlationId: input.correlationId,
    }
  );
}

export function isRichMessageUnsupported(error: unknown): boolean {
  if (!(error instanceof TelegramApiError)) return false;
  const code = error.info.errorCode;
  const description = error.info.description.toLowerCase();
  return (
    code === 400 ||
    code === 404 ||
    description.includes('method not found') ||
    description.includes('unknown method') ||
    description.includes('not supported')
  );
}

export function isRichContentRejected(error: unknown): boolean {
  if (!(error instanceof TelegramApiError)) return false;
  return error.info.errorCode === 400 && !error.info.ambiguous;
}
