/**
 * Cross-cutting UTM attribution: capture once on landing, keep it for the
 * session (sessionStorage) plus a first-party cookie so server routes can
 * read it even when a checkout caller forgets to forward it, and hand it to
 * Stripe Checkout as session metadata. Attribution only — these values never
 * control price, status or any trusted order field, so they are sanitized
 * hard and capped well below Stripe's metadata limits.
 */

export const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
] as const;

export type UtmKey = (typeof UTM_KEYS)[number];
export type UtmParams = Partial<Record<UtmKey, string>>;

export const UTM_COOKIE_NAME = 'merkurov_utm';
const UTM_STORAGE_KEY = 'merkurov:utm';
const UTM_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const MAX_VALUE_LENGTH = 200;

function cleanValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_VALUE_LENGTH);
  return clean || null;
}

/**
 * Accepts a query string (`?utm_source=threads`), a URLSearchParams, or a
 * plain object (request body `utm` field / flat `utm_*` fields). Unknown keys
 * are dropped; only the five standard utm_* keys survive.
 */
export function sanitizeUtmParams(input: unknown): UtmParams {
  const params: UtmParams = {};
  if (!input) return params;

  const read = (key: UtmKey): unknown => {
    if (typeof input === 'string') {
      try {
        return new URLSearchParams(
          input.startsWith('?') ? input.slice(1) : input
        ).get(key);
      } catch {
        return null;
      }
    }
    if (input instanceof URLSearchParams) return input.get(key);
    if (typeof input === 'object') {
      return (input as Record<string, unknown>)[key];
    }
    return null;
  };

  for (const key of UTM_KEYS) {
    const value = cleanValue(read(key));
    if (value) params[key] = value;
  }
  return params;
}

export function hasUtm(params: UtmParams): boolean {
  return Object.keys(params).length > 0;
}

function readCookieUtm(cookieHeader: string | null | undefined): UtmParams {
  if (!cookieHeader) return {};
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== UTM_COOKIE_NAME) continue;
    try {
      return sanitizeUtmParams(
        JSON.parse(decodeURIComponent(part.slice(eq + 1).trim()))
      );
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Server side: UTM for Stripe metadata. The request body wins (freshest,
 * sent by the checkout caller); the first-party cookie set at landing is the
 * fallback, so attribution survives internal navigation and callers that do
 * not forward UTM explicitly.
 */
export function utmFromRequest(
  request: { headers: { get(name: string): string | null } },
  body?: unknown
): UtmParams {
  const record =
    body && typeof body === 'object'
      ? (body as Record<string, unknown>)
      : {};
  const fromBody = sanitizeUtmParams(record.utm ?? record);
  if (hasUtm(fromBody)) return fromBody;
  return readCookieUtm(request.headers.get('cookie'));
}

function readStoredUtm(): UtmParams {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeUtmParams(JSON.parse(raw));
      if (hasUtm(parsed)) return parsed;
    }
  } catch {
    // Storage can be unavailable (private mode); the cookie still works.
  }
  return readCookieUtm(document.cookie);
}

function storeUtm(params: UtmParams): void {
  if (typeof window === 'undefined' || !hasUtm(params)) return;
  try {
    window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Best effort only; attribution must never break a page.
  }
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie =
      `${UTM_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(params))}` +
      `; Path=/; Max-Age=${UTM_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    // Best effort only.
  }
}

/**
 * Client side, called on navigation: a landing URL carrying utm_* replaces
 * the stored set (last touch); a URL without UTM leaves the stored set
 * untouched, so attribution survives the walk from landing to checkout.
 */
export function captureUtmFromLocation(search?: string | null): UtmParams {
  if (typeof window === 'undefined') return {};
  const fromUrl = sanitizeUtmParams(search ?? window.location.search);
  if (hasUtm(fromUrl)) {
    storeUtm(fromUrl);
    return fromUrl;
  }
  return readStoredUtm();
}

/** Stored UTM for forwarding in a checkout/lead request body. */
export function getStoredUtm(search?: string | null): UtmParams {
  return captureUtmFromLocation(search);
}

/** Spreadable request-body field: `{}` when there is nothing to attribute. */
export function utmRequestField(search?: string | null): { utm?: UtmParams } {
  const utm = getStoredUtm(search);
  return hasUtm(utm) ? { utm } : {};
}
