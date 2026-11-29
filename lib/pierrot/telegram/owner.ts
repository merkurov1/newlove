/**
 * Server-side Telegram owner resolution for the Pierrot bot.
 *
 * A Telegram numeric id is a routing identifier, never an authentication
 * factor. Callers must also verify the webhook secret (see
 * `isTelegramOwnerRequestVerified`) before granting owner-mode behaviour.
 *
 * One owner model is shared by the bot webhook, human presence, notifications
 * and the owner-only Media Archive:
 *
 *   PIERROT_OWNER_TELEGRAM_ID -> MY_TELEGRAM_ID -> TELEGRAM_ALLOWED_USER_IDS
 *
 * Every numeric id is accepted from the allowlist so existing deployments with
 * several allowlisted administrators keep working. Usernames are never read.
 */

export type OwnerEnvironment = Record<string, string | undefined>;

function numericId(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return /^\d{1,20}$/.test(text) && text !== '0' ? text : null;
}

/** All numeric Telegram ids that may use owner mode. */
export function ownerTelegramIds(env: OwnerEnvironment = process.env): Set<string> {
  const ids = new Set<string>();

  for (const candidate of [env.PIERROT_OWNER_TELEGRAM_ID, env.MY_TELEGRAM_ID]) {
    const value = numericId(candidate);
    if (value) ids.add(value);
  }

  for (const candidate of String(env.TELEGRAM_ALLOWED_USER_IDS || '').split(',')) {
    const value = numericId(candidate);
    if (value) ids.add(value);
  }

  return ids;
}

export function isOwnerTelegramUser(
  userId: number | string | null | undefined,
  env: OwnerEnvironment = process.env
): boolean {
  const value = numericId(userId);
  if (!value) return false;
  return ownerTelegramIds(env).has(value);
}

export type OwnerIdentityDiagnostics = {
  allowlist_configured: boolean;
  owner_id_configured: boolean;
  legacy_owner_id_configured: boolean;
  owner_ids_count: number;
  explicit_owner_in_allowlist: boolean;
  legacy_owner_in_allowlist: boolean;
  explicit_owner_matches_legacy: boolean | null;
};

/**
 * Content-free diagnostics for the production checklist. It reports only
 * booleans and counts; it never returns an id, username or secret.
 */
export function describeOwnerIdentity(
  env: OwnerEnvironment = process.env
): OwnerIdentityDiagnostics {
  const allowed = new Set<string>();

  for (const candidate of String(env.TELEGRAM_ALLOWED_USER_IDS || '').split(',')) {
    const value = numericId(candidate);
    if (value) allowed.add(value);
  }

  const explicit = numericId(env.PIERROT_OWNER_TELEGRAM_ID);
  const legacy = numericId(env.MY_TELEGRAM_ID);

  return {
    allowlist_configured: allowed.size > 0,
    owner_id_configured: Boolean(explicit || legacy),
    legacy_owner_id_configured: Boolean(legacy),
    owner_ids_count: ownerTelegramIds(env).size,
    explicit_owner_in_allowlist: Boolean(explicit && allowed.has(explicit)),
    legacy_owner_in_allowlist: Boolean(legacy && allowed.has(legacy)),
    explicit_owner_matches_legacy:
      explicit && legacy ? explicit === legacy : null,
  };
}
