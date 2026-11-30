import { createHash } from 'node:crypto';

/**
 * Site usernames share the `/you/<username>` namespace with Telegram browser
 * profiles (`/you/tg-<telegram_id>`). The `tg-` prefix is reserved so a web
 * account can never shadow or impersonate a Telegram-only profile.
 */
export const RESERVED_USERNAME_PREFIXES = ['tg-'] as const;

export const PROFILE_USERNAME_MIN_LENGTH = 3;
export const PROFILE_USERNAME_MAX_LENGTH = 32;

const INVALID_USERNAME_CHARS = /[^a-z0-9_.]+/g;
const EDGE_SEPARATORS = /^[._]+|[._]+$/g;

export function normalizeSiteUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isReservedUsername(value: unknown): boolean {
  const normalized = normalizeSiteUsername(value);

  return RESERVED_USERNAME_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Normalizes an automatically generated username with the same vocabulary as
 * the existing profile editor: lowercase letters, numbers, underscores, dots
 * and 3–32 characters. This is deliberately separate from
 * `normalizeSiteUsername`, which is the exact value a user typed.
 */
export function normalizeProfileUsername(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(INVALID_USERNAME_CHARS, '_')
    .replace(/_+/g, '_')
    .replace(EDGE_SEPARATORS, '')
    .slice(0, PROFILE_USERNAME_MAX_LENGTH)
    .replace(EDGE_SEPARATORS, '');
}

export function emailLocalPart(email: unknown): string {
  const value = typeof email === 'string' ? email.trim() : '';
  const at = value.lastIndexOf('@');

  return at > 0 ? value.slice(0, at) : value;
}

function suffixFor(stableIdentityId: string, attempt: number): string {
  return createHash('sha256').update(`${stableIdentityId}:${attempt}`).digest('hex').slice(0, 6);
}

function suffixedCandidate(base: string, stableIdentityId: string, attempt: number): string {
  const suffix = suffixFor(stableIdentityId, attempt);
  const stem = (base || 'user').slice(0, PROFILE_USERNAME_MAX_LENGTH - suffix.length - 1);

  return normalizeProfileUsername(`${stem}_${suffix}`);
}

/**
 * Deterministically proposes a candidate. Attempt 0 is the normalized source
 * name; every collision moves to a suffix derived from the stable identity id
 * (never a random value), so retries are reproducible across processes.
 */
export function profileUsernameCandidate(
  base: string,
  stableIdentityId: string,
  attempt: number
): string {
  const normalized = normalizeProfileUsername(base);
  const step = Math.max(0, Math.trunc(attempt));

  if (step === 0 && normalized.length >= PROFILE_USERNAME_MIN_LENGTH) {
    return normalized;
  }

  return suffixedCandidate(normalized, stableIdentityId, step === 0 ? 1 : step);
}
