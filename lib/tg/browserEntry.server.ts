import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  normalizeTelegramId,
  signTgBrowserToken,
  TG_BROWSER_TOKEN_TTL_SECONDS,
  verifyTgBrowserToken,
  type TgBrowserTokenFailure,
} from './browserToken';

assertServerOnly('lib/tg/browserEntry.server');

export const TG_BROWSER_NONCES_TABLE = 'tg_browser_entry_nonces';
export const TG_TEMPLE_USERS_TABLE = 'temple_users';

export type TelegramBrowserProfile = {
  telegramId: string;
  username: string | null;
  firstName: string | null;
  displayName: string;
};

export type PrepareBrowserEntryResult =
  | {
      ok: true;
      token: string;
      telegramId: string;
      expiresAt: string;
      displayName: string;
    }
  | {
      ok: false;
      reason: 'invalid_id' | 'store_error' | 'invalid_secret';
    };

export type ConsumeBrowserEntryFailure =
  | TgBrowserTokenFailure
  | 'replay'
  | 'store_error';

export type ConsumeBrowserEntryResult =
  | { ok: true; telegramId: string; issuedAt: number; nonce: string }
  | { ok: false; reason: ConsumeBrowserEntryFailure };

function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function telegramDisplayName(
  telegramId: string,
  username?: string | null,
  firstName?: string | null
): string {
  const normalizedId = normalizeTelegramId(telegramId);

  if (!normalizedId) return '';

  return (
    normalizeText(username, 120) ||
    normalizeText(firstName, 120) ||
    `user_${normalizedId.slice(-4)}`
  );
}

/**
 * Username and first name are display metadata only. The stable owner key is
 * the numeric Telegram id; the upsert is keyed exclusively by `telegram_id`.
 */
async function upsertTelegramDisplayMetadata(
  supabaseAdmin: SupabaseClient,
  input: {
    telegramId: string;
    username?: string | null;
    firstName?: string | null;
    now: Date;
  }
): Promise<boolean> {
  try {
    const { error } = await supabaseAdmin
      .from(TG_TEMPLE_USERS_TABLE)
      .upsert(
        {
          telegram_id: input.telegramId,
          username: normalizeText(input.username, 120) ?? '',
          first_name: normalizeText(input.firstName, 120) ?? '',
          last_seen_at: input.now.toISOString(),
        },
        { onConflict: 'telegram_id' }
      );

    return !error;
  } catch {
    return false;
  }
}

export async function readTelegramBrowserProfile(
  supabaseAdmin: SupabaseClient,
  telegramId: unknown
): Promise<TelegramBrowserProfile | null> {
  const normalizedId = normalizeTelegramId(telegramId);

  if (!normalizedId) return null;

  try {
    const { data, error } = await supabaseAdmin
      .from(TG_TEMPLE_USERS_TABLE)
      .select('telegram_id,username,first_name')
      .eq('telegram_id', normalizedId)
      .maybeSingle();

    if (error || !data) return null;

    const row = data as {
      telegram_id?: unknown;
      username?: unknown;
      first_name?: unknown;
    };
    const username = normalizeText(row.username, 120);
    const firstName = normalizeText(row.first_name, 120);

    return {
      telegramId: normalizedId,
      username,
      firstName,
      displayName: telegramDisplayName(normalizedId, username, firstName),
    };
  } catch {
    return null;
  }
}

/**
 * Bot side: refresh display metadata, allocate a one-time nonce and sign the
 * `tg_<id>.<issued_at>.<nonce>.<signature>` link token.
 */
export async function prepareTelegramBrowserEntry(
  supabaseAdmin: SupabaseClient,
  input: {
    telegramId: unknown;
    username?: string | null;
    firstName?: string | null;
    now?: Date;
  }
): Promise<PrepareBrowserEntryResult> {
  const telegramId = normalizeTelegramId(input.telegramId);

  if (!telegramId) return { ok: false, reason: 'invalid_id' };

  const now = input.now instanceof Date ? input.now : new Date();
  const expiresAt = new Date(
    now.getTime() + TG_BROWSER_TOKEN_TTL_SECONDS * 1000
  );

  if (
    !(await upsertTelegramDisplayMetadata(supabaseAdmin, {
      telegramId,
      username: input.username,
      firstName: input.firstName,
      now,
    }))
  ) {
    return { ok: false, reason: 'store_error' };
  }

  const nonce = randomBytes(32).toString('base64url');

  try {
    const { error } = await supabaseAdmin.from(TG_BROWSER_NONCES_TABLE).insert({
      nonce,
      telegram_id: telegramId,
      created_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      used_at: null,
    });

    if (error) return { ok: false, reason: 'store_error' };
  } catch {
    return { ok: false, reason: 'store_error' };
  }

  let signed: ReturnType<typeof signTgBrowserToken>;

  try {
    signed = signTgBrowserToken({
      telegramId,
      issuedAt: Math.floor(now.getTime() / 1000),
      nonce,
    });
  } catch {
    return { ok: false, reason: 'invalid_secret' };
  }

  return {
    ok: true,
    token: signed.token,
    telegramId,
    expiresAt: expiresAt.toISOString(),
    displayName: telegramDisplayName(
      telegramId,
      input.username,
      input.firstName
    ),
  };
}

/**
 * Browser side: verify the signature and TTL, then consume the nonce with one
 * conditional update. A replayed token, an expired nonce, or a nonce bound to
 * another Telegram id cannot produce a row and therefore cannot mint a cookie.
 */
export async function consumeTelegramBrowserEntry(
  supabaseAdmin: SupabaseClient,
  token: unknown,
  options: { now?: Date } = {}
): Promise<ConsumeBrowserEntryResult> {
  const now = options.now instanceof Date ? options.now : new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const verified = verifyTgBrowserToken(token, { nowSeconds });

  if (!verified.ok) {
    return { ok: false, reason: verified.reason };
  }

  try {
    const { data, error } = await supabaseAdmin
      .from(TG_BROWSER_NONCES_TABLE)
      .update({ used_at: now.toISOString() })
      .eq('nonce', verified.nonce)
      .eq('telegram_id', verified.telegramId)
      .is('used_at', null)
      .gt('expires_at', now.toISOString())
      .select('nonce')
      .maybeSingle();

    if (error) return { ok: false, reason: 'store_error' };
    if (!data) return { ok: false, reason: 'replay' };

    return {
      ok: true,
      telegramId: verified.telegramId,
      issuedAt: verified.issuedAt,
      nonce: verified.nonce,
    };
  } catch {
    return { ok: false, reason: 'store_error' };
  }
}
