import { SITE_URL } from '@/lib/seo';

/**
 * Absolute base URL for UNFRAMED payment redirects and restore links.
 * Never derived from the request Origin header: it is browser-controlled.
 * Uses the configured application domain, with the canonical site URL as
 * the final fallback.
 */
export function unframedBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (configured) {
    try {
      const url = new URL(configured);
      if (
        url.protocol === 'https:' ||
        (process.env.NODE_ENV !== 'production' && url.protocol === 'http:')
      ) {
        return url.origin;
      }
    } catch {
      // Fall through to the canonical domain.
    }
  }

  return SITE_URL;
}
