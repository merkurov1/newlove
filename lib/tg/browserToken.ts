import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/tg/browserToken');

/**
 * Signed Telegram browser-entry tokens.
 *
 * Format: `tg_<telegram_id>.<issued_at>.<nonce>.<signature>`
 *
 * - `telegram_id` is the only owner key. Usernames and display names are never
 *   part of the signed identity.
 * - `issued_at` is Unix seconds. Tokens are valid for 24 hours.
 * - `nonce` is random and is stored server-side. Its single use is enforced by
 *   an atomic database update, not by the signature alone.
 * - `signature` is HMAC-SHA256 over the versioned body and is compared in
 *   constant time.
 */

export const TG_BROWSER_TOKEN_PREFIX = 'tg';
export const TG_BROWSER_TOKEN_TTL_SECONDS = 24 * 60 * 60;
export const TG_BROWSER_TOKEN_FUTURE_TOLERANCE_SECONDS = 60;

const TOKEN_PATTERN =
  /^tg_([1-9]\d{0,18})\.(\d{1,12})\.([A-Za-z0-9_-]{16,80})\.([a-f0-9]{64})$/;
const TELEGRAM_ID_PATTERN = /^[1-9]\d{0,18}$/;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{16,80}$/;
const MAX_TELEGRAM_ID = BigInt('9223372036854775807');

export type TgBrowserTokenFailure =
  | 'malformed'
  | 'signature'
  | 'expired'
  | 'future'
  | 'missing_secret';

export type TgBrowserTokenPayload = {
  telegramId: string;
  issuedAt: number;
  nonce: string;
};

export type TgBrowserTokenVerification =
  | ({ ok: true } & TgBrowserTokenPayload)
  | { ok: false; reason: TgBrowserTokenFailure };

function browserEntrySecret(): string {
  const secret = (
    process.env.TG_BROWSER_ENTRY_SECRET ||
    process.env.NEXT_JWT_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    ''
  ).trim();

  if (secret.length < 32) {
    throw new Error(
      'TG_BROWSER_ENTRY_SECRET (or a strong NEXT_JWT_SECRET) must be configured.'
    );
  }

  return secret;
}

/** Canonical decimal Telegram id, or null. Never accepts a username. */
export function normalizeTelegramId(value: unknown): string | null {
  let raw = '';

  if (typeof value === 'bigint') {
    raw = value.toString();
  } else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) return null;
    raw = String(value);
  } else if (typeof value === 'string') {
    raw = value.trim();
  } else {
    return null;
  }

  if (!TELEGRAM_ID_PATTERN.test(raw)) return null;

  try {
    const numeric = BigInt(raw);

    if (numeric <= BigInt(0) || numeric > MAX_TELEGRAM_ID) return null;

    return numeric.toString();
  } catch {
    return null;
  }
}

function tokenBody(telegramId: string, issuedAt: number, nonce: string): string {
  return `${TG_BROWSER_TOKEN_PREFIX}_${telegramId}.${issuedAt}.${nonce}`;
}

function tokenSignature(body: string): string {
  return createHmac('sha256', browserEntrySecret()).update(body).digest('hex');
}

function safeHexEqual(expectedHex: string, receivedHex: string): boolean {
  const expected = Buffer.from(expectedHex, 'hex');
  const received = Buffer.from(receivedHex, 'hex');

  if (!expected.length || expected.length !== received.length) return false;

  return timingSafeEqual(expected, received);
}

export type SignTgBrowserTokenInput = {
  telegramId: unknown;
  issuedAt?: number;
  nonce?: string;
};

/** Creates a signed token. The nonce is returned separately for server storage. */
export function signTgBrowserToken(input: SignTgBrowserTokenInput): {
  token: string;
  telegramId: string;
  issuedAt: number;
  nonce: string;
} {
  const telegramId = normalizeTelegramId(input.telegramId);

  if (!telegramId) throw new Error('A valid Telegram id is required.');

  const issuedAt =
    input.issuedAt === undefined
      ? Math.floor(Date.now() / 1000)
      : Math.trunc(input.issuedAt);
  const nonce = input.nonce ?? randomBytes(32).toString('base64url');

  if (!Number.isSafeInteger(issuedAt) || issuedAt <= 0) {
    throw new Error('A valid issue timestamp is required.');
  }

  if (!NONCE_PATTERN.test(nonce)) {
    throw new Error('A valid nonce is required.');
  }

  const body = tokenBody(telegramId, issuedAt, nonce);
  const token = `${body}.${tokenSignature(body)}`;

  return { token, telegramId, issuedAt, nonce };
}

export function verifyTgBrowserToken(
  token: unknown,
  options: {
    nowSeconds?: number;
    maxAgeSeconds?: number;
    futureToleranceSeconds?: number;
  } = {}
): TgBrowserTokenVerification {
  if (typeof token !== 'string') return { ok: false, reason: 'malformed' };

  const value = token.trim();
  const match = TOKEN_PATTERN.exec(value);

  if (!match) return { ok: false, reason: 'malformed' };

  const telegramId = normalizeTelegramId(match[1]);
  const issuedAt = Number(match[2]);
  const nonce = match[3];
  const receivedSignature = match[4];

  if (!telegramId || !Number.isSafeInteger(issuedAt) || issuedAt <= 0) {
    return { ok: false, reason: 'malformed' };
  }

  let expectedSignature: string;

  try {
    expectedSignature = tokenSignature(
      tokenBody(telegramId, issuedAt, nonce)
    );
  } catch {
    return { ok: false, reason: 'missing_secret' };
  }

  if (!safeHexEqual(expectedSignature, receivedSignature)) {
    return { ok: false, reason: 'signature' };
  }

  const now =
    options.nowSeconds === undefined
      ? Math.floor(Date.now() / 1000)
      : Math.trunc(options.nowSeconds);
  const maxAge =
    options.maxAgeSeconds ?? TG_BROWSER_TOKEN_TTL_SECONDS;
  const futureTolerance =
    options.futureToleranceSeconds ?? TG_BROWSER_TOKEN_FUTURE_TOLERANCE_SECONDS;

  if (issuedAt > now + futureTolerance) {
    return { ok: false, reason: 'future' };
  }

  if (now - issuedAt > maxAge) {
    return { ok: false, reason: 'expired' };
  }

  return { ok: true, telegramId, issuedAt, nonce };
}
