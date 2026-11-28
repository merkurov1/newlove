import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/gateway');

import { createHash } from 'node:crypto';

/**
 * Server-to-server bridge from the Telegram webhook to /api/pierrot-web for
 * the multi-user public assistant.
 *
 * Identity is carried only in authenticated internal headers derived on the
 * server from the Telegram update. The backend re-checks the internal secret
 * and the sender/chat constraints. No body flag can select Owner Mode, and no
 * owner credential is ever attached here.
 */

export const TELEGRAM_ASSISTANT_TIMEOUT_MS = 50_000;

export type TelegramAssistantGatewayInput = {
  siteUrl: string;
  internalSecret?: string;
  senderId: number;
  chatId: number;
  chatType: 'private' | 'group' | 'supergroup' | 'channel' | string;
  scopeKey: string;
  text: string;
  messageId: string;
  contextPrompt?: string | null;
  groupContext?: boolean;
  correlationId: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type TelegramAssistantGatewayResult = {
  reply: string;
  rich: unknown;
  provider: string | null;
  model: string | null;
  language: string | null;
  requestId: string;
  httpStatus: number;
  durationMs: number;
};

export class TelegramAssistantGatewayError extends Error {
  readonly category:
    | 'timeout'
    | 'network'
    | 'rate_limited'
    | 'unavailable'
    | 'invalid_response'
    | 'unauthorized';
  readonly httpStatus: number | null;
  readonly safeCode: string;

  constructor(input: {
    category: TelegramAssistantGatewayError['category'];
    safeCode: string;
    httpStatus?: number | null;
    message?: string;
  }) {
    super(input.message || input.safeCode);
    this.name = 'TelegramAssistantGatewayError';
    this.category = input.category;
    this.safeCode = input.safeCode;
    this.httpStatus = input.httpStatus ?? null;
  }
}

function safeCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(trimmed) ? trimmed : null;
}

function isTimeout(error: unknown): boolean {
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
  const name = typeof record?.name === 'string' ? record.name.toLowerCase() : '';
  const message = typeof record?.message === 'string' ? record.message.toLowerCase() : '';
  return (
    name === 'aborterror' ||
    name.includes('timeout') ||
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('aborted')
  );
}

function categoryFromStatus(status: number): TelegramAssistantGatewayError['category'] {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'unavailable';
  return 'invalid_response';
}

export async function requestTelegramAssistantReply(
  input: TelegramAssistantGatewayInput
): Promise<TelegramAssistantGatewayResult> {
  const startedAt = Date.now();
  const timeoutMs = Math.max(
    1_000,
    Math.min(120_000, Math.trunc(input.timeoutMs ?? TELEGRAM_ASSISTANT_TIMEOUT_MS))
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const doFetch = input.fetchImpl ?? fetch;
  const correlationId = safeCode(input.correlationId) || `req_${Date.now().toString(36)}`;

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-telegram-sender-id': String(input.senderId),
    'x-telegram-chat-id': String(input.chatId),
    'x-telegram-chat-type': input.chatType,
    'x-telegram-scope-key': input.scopeKey,
    'x-telegram-update-authentic': '1',
    'x-telegram-assistant': '1',
    'x-pierrot-request-id': correlationId,
  };

  if (input.internalSecret) headers['x-pierrot-internal'] = input.internalSecret;

  let response: Response;

  try {
    response = await doFetch(`${input.siteUrl}/api/pierrot-web`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        message: input.text,
        userMessageId: input.messageId,
        stream: false,
        context: {
          pathname: '/',
          telegram: {
            context: input.contextPrompt || null,
            group: Boolean(input.groupContext),
            scope: input.scopeKey,
          },
        },
      }),
    });
  } catch (error) {
    clearTimeout(timer);
    const timedOut = controller.signal.aborted || isTimeout(error);
    throw new TelegramAssistantGatewayError({
      category: timedOut ? 'timeout' : 'network',
      safeCode: timedOut ? 'gateway_timeout' : 'gateway_network_error',
      message: timedOut ? 'Telegram assistant gateway timed out.' : 'Telegram assistant gateway failed.',
    });
  }

  let payload: unknown = null;
  let raw = '';

  try {
    raw = await response.text();
  } finally {
    clearTimeout(timer);
  }

  try {
    payload = raw.trim() ? JSON.parse(raw) : null;
  } catch {
    payload = null;
  }

  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;

  if (!response.ok) {
    const category = categoryFromStatus(response.status);
    throw new TelegramAssistantGatewayError({
      category,
      safeCode: safeCode(record?.code) || `http_${response.status}`,
      httpStatus: response.status,
    });
  }

  const reply = typeof record?.reply === 'string' ? record.reply : '';
  if (!reply.trim()) {
    throw new TelegramAssistantGatewayError({
      category: 'invalid_response',
      safeCode: 'empty_reply',
      httpStatus: response.status,
    });
  }

  return {
    reply,
    rich: record?.rich ?? null,
    provider: typeof record?.provider === 'string' ? record.provider : null,
    model: typeof record?.model === 'string' ? record.model : null,
    language: typeof record?.language === 'string' ? record.language : null,
    requestId: safeCode(record?.requestId) || correlationId,
    httpStatus: response.status,
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Per-user inline response cache. It is intentionally process-local, short
 * lived and keyed by a one-way digest: no query text or user id is stored, and
 * a cache hit can only ever be returned to the same sender.
 */
export type InlineCacheEntry = { value: unknown; expiresAt: number };

export function inlineCacheKey(input: {
  senderId: number;
  query: string;
  scopeKey: string;
  owner: boolean;
}): string {
  return createHash('sha256')
    .update(`${input.senderId}:${input.owner ? 'owner' : 'public'}:${input.scopeKey}:${input.query}`)
    .digest('hex')
    .slice(0, 48);
}

export function readInlineCache(
  cache: Map<string, InlineCacheEntry>,
  key: string,
  now = Date.now()
): unknown | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

export function writeInlineCache(
  cache: Map<string, InlineCacheEntry>,
  key: string,
  value: unknown,
  ttlMs = 30_000,
  now = Date.now()
): void {
  if (cache.size > 500) {
    for (const [entryKey, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(entryKey);
    }
    if (cache.size > 500) cache.clear();
  }
  cache.set(key, { value, expiresAt: now + Math.max(0, ttlMs) });
}
