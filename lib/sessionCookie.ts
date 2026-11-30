export const TEMPLE_SESSION_COOKIE = 'temple_session';
export const TEMPLE_BROWSER_ENTRY_COOKIE = 'temple_browser_entry';
export const TEMPLE_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * The existing Temple session cookie contract.
 *
 * Mini App initData and the Telegram browser entry both mint the same signed
 * `temple_session` JWT, so every existing Temple reader accepts either one.
 * `SameSite=None` is required for the Telegram Mini App WebView; browsers also
 * accept it when `Secure` is set (production).
 */
export function buildTempleSessionCookie(
  token: string,
  options: { isProduction?: boolean; maxAgeSeconds?: number } = {}
): string {
  const isProduction =
    options.isProduction ?? process.env.NODE_ENV === 'production';
  const maxAge = options.maxAgeSeconds ?? TEMPLE_SESSION_MAX_AGE_SECONDS;

  return `${TEMPLE_SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; SameSite=None; HttpOnly${isProduction ? '; Secure' : ''}`;
}

/**
 * Non-HttpOnly hint used only by the client identity hook to attempt a
 * cookie-session restore in an ordinary browser. It grants nothing; the
 * HttpOnly signed session remains the only credential.
 */
export function buildTempleBrowserEntryHintCookie(
  options: { isProduction?: boolean; maxAgeSeconds?: number } = {}
): string {
  const isProduction =
    options.isProduction ?? process.env.NODE_ENV === 'production';
  const maxAge = options.maxAgeSeconds ?? TEMPLE_SESSION_MAX_AGE_SECONDS;

  return `${TEMPLE_BROWSER_ENTRY_COOKIE}=1; Path=/; Max-Age=${maxAge}; SameSite=Lax${isProduction ? '; Secure' : ''}`;
}
