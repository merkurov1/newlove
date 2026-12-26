import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signed UNFRAMED access tokens.
 *
 * The reader paywall previously used `unframed_access=true` and
 * `unframed_admin=true` cookies. Any visitor could create those cookies and
 * read the manuscript without paying. The cookie value is now an HMAC-signed
 * scope + expiry pair.
 */

export type UnframedScope = 'access' | 'admin';

function accessSecret(): string | null {
  const secret =
    process.env.NEXT_JWT_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.UNFRAMED_ACCESS_SECRET;

  return secret && secret.length >= 32 ? secret : null;
}

function sign(scope: UnframedScope, expiresAt: number, secret: string): string {
  return createHmac('sha256', secret).update(`${scope}.${expiresAt}`).digest('base64url');
}

export function signUnframedToken(scope: UnframedScope, ttlSeconds: number): string | null {
  const secret = accessSecret();
  if (!secret) return null;

  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;

  return `${scope}.${expiresAt}.${sign(scope, expiresAt, secret)}`;
}

export function verifyUnframedToken(
  value: string | null | undefined,
  scope: UnframedScope,
  now: number = Date.now()
): boolean {
  const secret = accessSecret();
  if (!secret || typeof value !== 'string') return false;

  const [tokenScope, rawExpiry, signature, ...rest] = value.split('.');
  if (rest.length || tokenScope !== scope || !rawExpiry || !signature) {
    return false;
  }

  const expiresAt = Number(rawExpiry);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) {
    return false;
  }

  const expected = sign(scope, expiresAt, secret);
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature);

  if (expectedBuffer.length !== receivedBuffer.length) return false;

  return timingSafeEqual(expectedBuffer, receivedBuffer);
}

/**
 * Email access-recovery tokens. A restore link is issued only after a paid
 * order for that email is confirmed, and is mailed to the buyer address.
 * The token is bound to the email and short-lived; opening it re-issues the
 * regular 365-day access cookie without another payment.
 */
export const UNFRAMED_RESTORE_TTL_SECONDS = 24 * 60 * 60;
export const UNFRAMED_ACCESS_TTL_SECONDS = 60 * 60 * 24 * 365;

function signRestore(email: string, expiresAt: number, secret: string): string {
  return createHmac('sha256', secret)
    .update(`restore.${expiresAt}.${email}`)
    .digest('base64url');
}

export function signUnframedRestoreToken(
  email: string,
  ttlSeconds: number = UNFRAMED_RESTORE_TTL_SECONDS
): string | null {
  const secret = accessSecret();
  const normalized = email.trim().toLowerCase();
  if (!secret || !normalized) return null;

  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const encodedEmail = Buffer.from(normalized, 'utf8').toString('base64url');

  return `restore.${expiresAt}.${encodedEmail}.${signRestore(normalized, expiresAt, secret)}`;
}

export function verifyUnframedRestoreToken(
  value: string | null | undefined,
  now: number = Date.now()
): string | null {
  const secret = accessSecret();
  if (!secret || typeof value !== 'string') return null;

  const [scope, rawExpiry, encodedEmail, signature, ...rest] = value.split('.');
  if (rest.length || scope !== 'restore' || !rawExpiry || !encodedEmail || !signature) {
    return null;
  }

  const expiresAt = Number(rawExpiry);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) {
    return null;
  }

  let email: string;
  try {
    email = Buffer.from(encodedEmail, 'base64url').toString('utf8').trim().toLowerCase();
  } catch {
    return null;
  }
  if (!email || !email.includes('@')) return null;

  const expected = signRestore(email, expiresAt, secret);
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== receivedBuffer.length) return null;
  if (!timingSafeEqual(expectedBuffer, receivedBuffer)) return null;

  return email;
}
