#!/usr/bin/env node
/**
 * Content-free production check for the Pierrot Telegram owner configuration.
 *
 * It prints only booleans. It never prints an id, username, token or secret.
 * Run it in an environment that has the production variables loaded (for
 * example a protected CI job or a local shell that already exported them).
 * It does not call Vercel, Supabase or Telegram.
 *
 * Usage:
 *   node scripts/telegram/verify-pierrot-owner-env.mjs [expectedTelegramId]
 */

const expected = String(
  process.argv[2] || process.env.PIERROT_EXPECTED_OWNER_TELEGRAM_ID || '1674900'
).trim();

function numeric(value) {
  const text = String(value ?? '').trim();
  return /^\d{1,20}$/.test(text) && text !== '0' ? text : null;
}

function parseList(value) {
  return String(value || '')
    .split(',')
    .map(numeric)
    .filter(Boolean);
}

const allowlist = parseList(process.env.TELEGRAM_ALLOWED_USER_IDS);
const explicitOwner = numeric(process.env.PIERROT_OWNER_TELEGRAM_ID);
const legacyOwner = numeric(process.env.MY_TELEGRAM_ID);

const result = {
  expected_owner_id_is_numeric: /^\d{1,20}$/.test(expected),
  allowlist_configured: allowlist.length > 0,
  allowlist_size: allowlist.length,
  expected_owner_in_allowlist: allowlist.includes(expected),
  pierrot_owner_env_configured: Boolean(explicitOwner),
  pierrot_owner_env_matches_expected: explicitOwner === expected,
  my_telegram_id_configured: Boolean(legacyOwner),
  my_telegram_id_matches_expected: legacyOwner === expected,
  owner_env_consistent:
    explicitOwner && legacyOwner ? explicitOwner === legacyOwner : null,
  owner_recognized:
    allowlist.includes(expected) || explicitOwner === expected || legacyOwner === expected,
  piero_api_secret_present: Boolean(process.env.PIERO_API_SECRET),
  admin_secret_key_present: Boolean(process.env.ADMIN_SECRET_KEY),
  internal_secret_available: Boolean(
    process.env.PIERO_API_SECRET || process.env.ADMIN_SECRET_KEY
  ),
  pierrot_bot_token_present: Boolean(process.env.PIERROT_BOT_TOKEN),
  supabase_url_present: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabase_service_role_present: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  telegram_webhook_secret_present: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
  telegram_webhook_enforce_secret:
    process.env.TELEGRAM_WEBHOOK_ENFORCE_SECRET === '1',
};

console.log(JSON.stringify(result, null, 2));

if (!result.owner_recognized) {
  console.error(
    'Owner id is not recognized. Add it to TELEGRAM_ALLOWED_USER_IDS or set PIERROT_OWNER_TELEGRAM_ID, then redeploy.'
  );
  process.exit(1);
}
