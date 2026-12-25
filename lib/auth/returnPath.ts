/**
 * Login return paths are intentionally limited to same-origin internal routes.
 * This prevents an open redirect through ?next= or a stale stored value.
 */
export function safeLoginReturnPath(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  try {
    const resolved = new URL(trimmed, 'https://merkurov.local');
    if (resolved.origin !== 'https://merkurov.local') return null;
    // Encoded separators must not smuggle a protocol-relative or loop path.
    const decodedPath = decodeURIComponent(resolved.pathname);
    if (decodedPath.startsWith('//') || decodedPath.includes('\\')) return null;
    if (/^\/(login|register|auth\/callback)(\/|$)/.test(decodedPath)) return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

export function loginReturnPathFromReferrer(
  referrer: string | null | undefined,
  origin: string | null | undefined
): string | null {
  if (!referrer || !origin) return null;

  try {
    const url = new URL(referrer);
    if (url.origin !== origin) return null;
    return safeLoginReturnPath(`${url.pathname}${url.search}${url.hash}`);
  } catch {
    return null;
  }
}

export function resolveLoginReturnPath(input: {
  requested?: string | null;
  stored?: string | null;
  referrer?: string | null;
  fallback?: string;
}): string {
  return (
    safeLoginReturnPath(input.requested) ||
    safeLoginReturnPath(input.stored) ||
    safeLoginReturnPath(input.referrer) ||
    safeLoginReturnPath(input.fallback) ||
    '/'
  );
}

export const LOGIN_RETURN_STORAGE_KEY = 'login_redirect_path';
const LOGIN_RETURN_TTL_MS = 30 * 60 * 1000;

/** Remember one auth attempt's return path, with expiry, so a stale value
 * cannot hijack a later sign-in. Only the safe internal path is stored. */
export function rememberLoginReturnPath(path: string | null | undefined): string | null {
  const safe = safeLoginReturnPath(path);
  if (!safe || typeof window === 'undefined') return safe;
  try {
    window.localStorage.setItem(
      LOGIN_RETURN_STORAGE_KEY,
      JSON.stringify({ path: safe, expiresAt: Date.now() + LOGIN_RETURN_TTL_MS })
    );
  } catch { /* storage may be unavailable; ?next= still carries the path */ }
  return safe;
}

export function readStoredLoginReturnPath(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOGIN_RETURN_STORAGE_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as { path?: unknown; expiresAt?: unknown };
      if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt < Date.now()) {
        clearStoredLoginReturnPath();
        return null;
      }
      return safeLoginReturnPath(typeof parsed.path === 'string' ? parsed.path : null);
    }
    // Legacy plain values have no expiry; accept once, then they are cleared
    // by the successful-return path.
    return safeLoginReturnPath(raw);
  } catch {
    return null;
  }
}

export function clearStoredLoginReturnPath(): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem(LOGIN_RETURN_STORAGE_KEY); } catch { /* ignore */ }
  try { window.sessionStorage.removeItem(LOGIN_RETURN_STORAGE_KEY); } catch { /* ignore */ }
}

/** Current page as a return path, preserving query and hash. */
export function currentLoginReturnPath(fallback = '/'): string {
  if (typeof window === 'undefined') return fallback;
  const { pathname, search, hash } = window.location;
  return safeLoginReturnPath(`${pathname}${search}${hash}`) ?? fallback;
}
