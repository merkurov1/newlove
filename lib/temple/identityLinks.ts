import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import type { TempleIdentity } from '@/lib/temple/identity';
import { VIGIL_CANONICAL_HEART_ID } from '@/lib/vigil/heart';

assertServerOnly('lib/temple/identityLinks');

export const TEMPLE_IDENTITY_LINKS_TABLE = 'temple_identity_links';
export const VIGIL_CLAIMS_TABLE = 'vigil_spark_claims';

export type TempleIdentityLink = {
  id: string;
  telegramUserId: string;
  supabaseUserId: string;
  revokedAt: string | null;
};

export type IdentityLinkResult =
  | { ok: true; linkId: string; canonicalKey: string; alreadyLinked: boolean }
  | {
      ok: false;
      reason: 'conflict' | 'not_linked' | 'store_error' | 'unavailable';
    };

type LinkRow = {
  id?: unknown;
  telegram_user_id?: unknown;
  supabase_user_id?: unknown;
  revoked_at?: unknown;
};

function normalizeLink(row: LinkRow | null): TempleIdentityLink | null {
  if (!row || typeof row.id !== 'string') return null;

  if (typeof row.telegram_user_id !== 'string') return null;
  if (typeof row.supabase_user_id !== 'string') return null;

  return {
    id: row.id,
    telegramUserId: row.telegram_user_id,
    supabaseUserId: row.supabase_user_id,
    revokedAt:
      typeof row.revoked_at === 'string' && row.revoked_at
        ? row.revoked_at
        : null,
  };
}

/** The one cooldown key shared by a verified linked pair. */
export function linkedIdentityKey(linkId: string): string {
  return `lnk:${linkId}`;
}

async function readActiveLinkBy(
  supabaseAdmin: SupabaseClient,
  column: 'telegram_user_id' | 'supabase_user_id',
  value: string
): Promise<TempleIdentityLink | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from(TEMPLE_IDENTITY_LINKS_TABLE)
      .select('id,telegram_user_id,supabase_user_id,revoked_at')
      .eq(column, value)
      .is('revoked_at', null)
      .maybeSingle();

    if (error) return null;

    return normalizeLink(data as LinkRow | null);
  } catch {
    // The additive linking migration may not be applied yet. Callers fall back
    // to the legacy `tg:` / `sb:` namespace instead of failing a ritual.
    return null;
  }
}

export async function findActiveIdentityLink(
  supabaseAdmin: SupabaseClient,
  identity: TempleIdentity
): Promise<TempleIdentityLink | null> {
  return identity.source === 'telegram'
    ? readActiveLinkBy(supabaseAdmin, 'telegram_user_id', identity.userId)
    : readActiveLinkBy(supabaseAdmin, 'supabase_user_id', identity.userId);
}

/** Resolves the canonical cooldown key after a credential has been verified. */
export async function resolveLinkedIdentityKey(
  supabaseAdmin: SupabaseClient,
  identity: TempleIdentity
): Promise<string | null> {
  const link = await findActiveIdentityLink(supabaseAdmin, identity);

  return link ? linkedIdentityKey(link.id) : null;
}

async function readPair(
  supabaseAdmin: SupabaseClient,
  telegramUserId: string,
  supabaseUserId: string
): Promise<TempleIdentityLink | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from(TEMPLE_IDENTITY_LINKS_TABLE)
      .select('id,telegram_user_id,supabase_user_id,revoked_at')
      .eq('telegram_user_id', telegramUserId)
      .eq('supabase_user_id', supabaseUserId)
      .maybeSingle();

    if (error) return null;

    return normalizeLink(data as LinkRow | null);
  } catch {
    return null;
  }
}

async function hasActiveConflict(
  supabaseAdmin: SupabaseClient,
  column: 'telegram_user_id' | 'supabase_user_id',
  value: string,
  allowedLinkId: string
): Promise<boolean> {
  const link = await readActiveLinkBy(supabaseAdmin, column, value);

  return Boolean(link && link.id !== allowedLinkId);
}

async function readLastSparkAt(
  supabaseAdmin: SupabaseClient,
  identityKey: string
): Promise<string | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from(VIGIL_CLAIMS_TABLE)
      .select('last_spark_at')
      .eq('identity_key', identityKey)
      .maybeSingle();

    if (error) return null;

    const value = (data as { last_spark_at?: unknown } | null)?.last_spark_at;

    return typeof value === 'string' && Number.isFinite(Date.parse(value))
      ? value
      : null;
  } catch {
    return null;
  }
}

function laterTimestamp(
  left: string | null,
  right: string | null
): string | null {
  if (!left) return right;
  if (!right) return left;

  return Date.parse(left) >= Date.parse(right) ? left : right;
}

/**
 * Seeds the shared cooldown row from the later legacy timestamp. This is a
 * carrier of an existing window, not a new spark: the row is inserted only if
 * it does not exist and no lifetime counter is incremented.
 */
async function seedLinkedCooldown(
  supabaseAdmin: SupabaseClient,
  canonicalKey: string,
  legacyKeys: string[]
): Promise<boolean> {
  try {
    const existingCanonical = await readLastSparkAt(
      supabaseAdmin,
      canonicalKey
    );

    if (!existingCanonical) {
      let latest: string | null = null;

      for (const key of legacyKeys) {
        latest = laterTimestamp(
          latest,
          await readLastSparkAt(supabaseAdmin, key)
        );
      }

      if (!latest) return true;

      const { error } = await supabaseAdmin
        .from(VIGIL_CLAIMS_TABLE)
        .upsert(
          {
            identity_key: canonicalKey,
            display_name: '',
            heart_id: VIGIL_CANONICAL_HEART_ID,
            last_spark_at: latest,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'identity_key', ignoreDuplicates: true }
        );

      return !error;
    }

    // On relink the canonical row still exists from the previous link. Raise it
    // to the later legacy timestamp (the cooldown carry skips lifetime counts)
    // so sparks made while unlinked cannot grant an immediate extra spark.
    for (const key of legacyKeys) {
      const { error } = await supabaseAdmin.rpc('carry_vigil_cooldown', {
        p_source_key: key,
        p_target_keys: [canonicalKey],
      });

      if (error) return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Creates or reactivates one link. The caller must already have verified both
 * credentials; this function accepts only numeric Telegram ids and Supabase
 * UUIDs, never a name, username or email.
 */
export async function linkTempleIdentities(
  supabaseAdmin: SupabaseClient,
  input: { telegramUserId: string; supabaseUserId: string }
): Promise<IdentityLinkResult> {
  if (
    !/^\d+$/.test(input.telegramUserId) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.supabaseUserId
    )
  ) {
    return { ok: false, reason: 'unavailable' };
  }

  const existing = await readPair(
    supabaseAdmin,
    input.telegramUserId,
    input.supabaseUserId
  );

  let link = existing;
  let activated = false;

  if (existing && existing.revokedAt === null) {
    return {
      ok: true,
      linkId: existing.id,
      canonicalKey: linkedIdentityKey(existing.id),
      alreadyLinked: true,
    };
  }

  if (
    existing &&
    (await hasActiveConflict(
      supabaseAdmin,
      'telegram_user_id',
      input.telegramUserId,
      existing.id
    ))
  ) {
    return { ok: false, reason: 'conflict' };
  }

  if (
    existing &&
    (await hasActiveConflict(
      supabaseAdmin,
      'supabase_user_id',
      input.supabaseUserId,
      existing.id
    ))
  ) {
    return { ok: false, reason: 'conflict' };
  }

  if (existing) {
    try {
      // Reactivate the same row so the canonical `lnk:` cooldown key survives
      // unlink/relink. The unique active indexes still fail closed if either
      // identity has meanwhile linked to someone else.
      const { data: reactivated, error: reactivateError } = await supabaseAdmin
        .from(TEMPLE_IDENTITY_LINKS_TABLE)
        .update({ revoked_at: null })
        .eq('id', existing.id)
        .select('id,telegram_user_id,supabase_user_id,revoked_at')
        .maybeSingle();

      if (reactivateError) return { ok: false, reason: 'store_error' };

      const normalized = normalizeLink(reactivated as LinkRow | null);

      if (!normalized) return { ok: false, reason: 'store_error' };

      link = normalized;
      activated = true;
    } catch {
      return { ok: false, reason: 'store_error' };
    }
  } else {
    try {
      const { data, error } = await supabaseAdmin
        .from(TEMPLE_IDENTITY_LINKS_TABLE)
        .insert({
          telegram_user_id: input.telegramUserId,
          supabase_user_id: input.supabaseUserId,
        })
        .select('id,telegram_user_id,supabase_user_id,revoked_at')
        .single();

      if (error) {
        // A unique active-link index is the final conflict guard.
        return {
          ok: false,
          reason: error.code === '23505' ? 'conflict' : 'store_error',
        };
      }

      link = normalizeLink(data as LinkRow | null);
      activated = true;
    } catch {
      return { ok: false, reason: 'store_error' };
    }
  }

  if (!link) return { ok: false, reason: 'store_error' };

  const canonicalKey = linkedIdentityKey(link.id);
  const seeded = await seedLinkedCooldown(supabaseAdmin, canonicalKey, [
    `tg:${input.telegramUserId}`,
    `sb:${input.supabaseUserId}`,
  ]);

  if (!seeded) {
    if (activated) {
      await supabaseAdmin
        .from(TEMPLE_IDENTITY_LINKS_TABLE)
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', link.id)
        .then(
          () => undefined,
          () => undefined
        );
    }

    return { ok: false, reason: 'store_error' };
  }

  return {
    ok: true,
    linkId: link.id,
    canonicalKey,
    alreadyLinked: false,
  };
}

/**
 * Revokes an active link only after the canonical cooldown has been copied to
 * both legacy keys. If the carry fails the link stays active, so a failure
 * cannot become a cooldown bypass.
 */
export async function unlinkTempleIdentities(
  supabaseAdmin: SupabaseClient,
  input: { telegramUserId: string; supabaseUserId: string }
): Promise<IdentityLinkResult> {
  const existing = await readPair(
    supabaseAdmin,
    input.telegramUserId,
    input.supabaseUserId
  );

  if (!existing || existing.revokedAt !== null) {
    return { ok: false, reason: 'not_linked' };
  }

  const canonicalKey = linkedIdentityKey(existing.id);

  try {
    const { error } = await supabaseAdmin.rpc('carry_vigil_cooldown', {
      p_source_key: canonicalKey,
      p_target_keys: [
        `tg:${input.telegramUserId}`,
        `sb:${input.supabaseUserId}`,
      ],
    });

    if (error) return { ok: false, reason: 'store_error' };
  } catch {
    return { ok: false, reason: 'store_error' };
  }

  try {
    const { error } = await supabaseAdmin
      .from(TEMPLE_IDENTITY_LINKS_TABLE)
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', existing.id)
      .is('revoked_at', null)
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, reason: 'store_error' };
  } catch {
    return { ok: false, reason: 'store_error' };
  }

  return {
    ok: true,
    linkId: existing.id,
    canonicalKey,
    alreadyLinked: false,
  };
}
