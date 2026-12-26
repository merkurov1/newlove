/**
 * UTM attribution for the UNFRAMED reader funnel. Values arrive from the
 * landing/book URL, are kept for the browser session, travel to Stripe
 * Checkout as metadata, and land on the order record. They are campaign
 * labels only — never personal data — and are sanitized on both sides.
 */

export const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

export type UtmKey = (typeof UTM_KEYS)[number];
export type UtmParams = Partial<Record<UtmKey, string>>;

const UTM_VALUE = /^[A-Za-z0-9][A-Za-z0-9._\-+ ]{0,99}$/;
const STORAGE_KEY = 'unframed_utm';

export function sanitizeUtmParams(input: unknown): UtmParams {
  const clean: UtmParams = {};
  if (!input || typeof input !== 'object') return clean;

  const record = input as Record<string, unknown>;
  for (const key of UTM_KEYS) {
    const raw = record[key];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value && UTM_VALUE.test(value)) clean[key] = value;
  }

  return clean;
}

export function utmFromSearchParams(params: URLSearchParams): UtmParams {
  const raw: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (value) raw[key] = value;
  }
  return sanitizeUtmParams(raw);
}

/** Browser only: remember UTM labels from the current URL for checkout. */
export function captureUtmFromLocation(): UtmParams {
  if (typeof window === 'undefined') return {};
  const fromUrl = utmFromSearchParams(new URLSearchParams(window.location.search));
  if (Object.keys(fromUrl).length > 0) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(fromUrl));
    } catch {
      // Attribution is best-effort; private mode must not break the reader.
    }
    return fromUrl;
  }
  return storedUtmParams();
}

export function storedUtmParams(): UtmParams {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeUtmParams(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}
