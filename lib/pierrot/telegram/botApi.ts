import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/botApi');

/**
 * Direct Bot API calls for methods that grammY 1.38 does not type yet:
 * answerGuestQuery, answerInlineQuery rich content and sendRichMessage.
 *
 * The token is read from the environment on the server only. Errors expose a
 * numeric code and a short description, never the request body or token.
 */

export type TelegramApiErrorInfo = {
  errorCode: number | null;
  description: string;
  retryAfter: number | null;
  /** True when no HTTP response was received, so delivery is unknown. */
  ambiguous: boolean;
};

export class TelegramApiError extends Error {
  readonly info: TelegramApiErrorInfo;

  constructor(info: TelegramApiErrorInfo) {
    super(info.description);
    this.name = 'TelegramApiError';
    this.info = info;
  }
}

function botToken(): string | null {
  const token = (process.env.PIERROT_BOT_TOKEN || '').trim();
  return token || null;
}

/**
 * Telegram error descriptions are useful for diagnosis but must never leak
 * credentials, user content or identifiers into logs. Keep the wording, redact
 * token-like strings, URLs, usernames and long numeric ids, and bound the size.
 *
 * Short quoted technical tokens (`"blockquote"`, `"b"`, `"entities"`) are kept:
 * they are the only part of a parse error that identifies the exact tag. Any
 * other quoted fragment is redacted because it may echo user text.
 */
const TECHNICAL_QUOTED_TOKENS = new Set([
  'a',
  'audio',
  'b',
  'blockquote',
  'br',
  'code',
  'del',
  'details',
  'div',
  'em',
  'entities',
  'entity',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'html',
  'i',
  'img',
  'ins',
  'li',
  'markdown',
  'markdownv2',
  'ol',
  'p',
  'parse_mode',
  'pre',
  's',
  'span',
  'strike',
  'strong',
  'summary',
  'table',
  'td',
  'tg-collage',
  'tg-document',
  'tg-emoji',
  'tg-map',
  'tg-math',
  'tg-reference',
  'tg-slideshow',
  'tg-spoiler',
  'tg-time',
  'th',
  'tr',
  'u',
  'ul',
  'video',
]);

function isTechnicalQuotedToken(value: string): boolean {
  return TECHNICAL_QUOTED_TOKENS.has(value.toLowerCase());
}

function redactQuoted(description: string, quote: '"' | "'" | '`'): string {
  const pattern = new RegExp(`${quote}([^${quote}]*)${quote}`, 'g');
  return description.replace(pattern, (match, inner: string) =>
    isTechnicalQuotedToken(inner) ? match : `${quote}<redacted>${quote}`
  );
}

export function sanitizeTelegramDescription(value: unknown): string {
  const text = typeof value === 'string' ? value : 'Telegram API request failed';
  const sanitized = text
    .replace(/bot\d+:[A-Za-z0-9_-]+/gi, 'bot<redacted>')
    .replace(/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g, '<token>')
    .replace(/https?:\/\/\S+/gi, '<url>')
    .replace(/\b[\w.+-]+@[\w.-]+\.\w+\b/g, '<email>')
    .replace(/@[A-Za-z0-9_]{3,}/g, '@<redacted>')
    .replace(/\b\d{7,}\b/g, '<number>')
    .replace(/\b[A-Fa-f0-9]{24,}\b/g, '<hex>')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<id>')
    .replace(/[\r\n\t]+/g, ' ');

  return redactQuoted(redactQuoted(redactQuoted(sanitized, '"'), "'"), '`')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 300);
}

function safeDescription(value: unknown): string {
  return sanitizeTelegramDescription(value);
}

export async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<T> {
  const token = botToken();
  if (!token) {
    throw new TelegramApiError({
      errorCode: null,
      description: 'Bot token is not configured.',
      retryAfter: null,
      ambiguous: false,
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
      errorCode: null,
      description: 'Telegram API is unreachable.',
      retryAfter: null,
      ambiguous: true,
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
      errorCode: typeof data?.error_code === 'number' ? data.error_code : response.status || null,
      description: safeDescription(data?.description),
      retryAfter:
        typeof data?.parameters?.retry_after === 'number' ? data.parameters.retry_after : null,
      ambiguous: false,
    });
  }

  return data?.result as T;
}

export async function answerGuestQuery(input: {
  guestQueryId: string;
  result: Record<string, unknown>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  if (!input.guestQueryId) throw new Error('Missing guest_query_id.');
  await callTelegramApi(
    'answerGuestQuery',
    {
      guest_query_id: input.guestQueryId,
      result: input.result,
    },
    { timeoutMs: input.timeoutMs, fetchImpl: input.fetchImpl }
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
    { timeoutMs: input.timeoutMs ?? 10_000, fetchImpl: input.fetchImpl }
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
    { timeoutMs: input.timeoutMs ?? 20_000, fetchImpl: input.fetchImpl }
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

/**
 * answerInlineQuery has a short server-side window. When that window is over,
 * retrying with a different payload cannot succeed; a 400 must be surfaced as
 * an expired query instead of being mistaken for a rich-content rejection.
 */
export function isInlineQueryExpired(error: unknown): boolean {
  if (!(error instanceof TelegramApiError)) return false;
  if (error.info.errorCode !== 400 || error.info.ambiguous) return false;
  const description = error.info.description;
  return (
    /query is too old|response timeout expired|query id is invalid|query_id_invalid|bot_response_timeout/i.test(
      description
    ) ||
    // The cloud Bot API sometimes returns the raw TDLib code instead of the
    // human-readable sentence.
    /\bQUERY_ID_INVALID\b/i.test(description)
  );
}
