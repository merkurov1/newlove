/**
 * Site usernames share the `/you/<username>` namespace with Telegram browser
 * profiles (`/you/tg-<telegram_id>`). The `tg-` prefix is reserved so a web
 * account can never shadow or impersonate a Telegram-only profile.
 */
export const RESERVED_USERNAME_PREFIXES = ['tg-'] as const;

export function normalizeSiteUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isReservedUsername(value: unknown): boolean {
  const normalized = normalizeSiteUsername(value);

  return RESERVED_USERNAME_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix)
  );
}
