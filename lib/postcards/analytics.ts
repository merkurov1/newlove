import { GA_EVENTS, trackGaEvent } from '@/lib/analytics/ga4';

const PURCHASE_SESSION_KEY = 'heartandangel:postcard:purchase-sessions';
const MAX_REMEMBERED_SESSIONS = 25;

/**
 * GA4 ecommerce events for the £29 postcard, following the Temple tribute
 * pattern (lib/tributes/analytics.ts). Amounts are whole GBP; no buyer
 * identity, address or message ever reaches GA4. The shared sanitizer
 * drops nested `items` arrays, so the item is described with flat fields.
 */
function itemParams(priceMinor: number) {
  return {
    currency: 'GBP',
    value: priceMinor / 100,
    item_id: 'heart_angel_postcard',
    quantity: 1,
  };
}

export function trackPostcardViewItem(priceMinor: number): void {
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) return;
  trackGaEvent(GA_EVENTS.postcardViewItem, itemParams(priceMinor));
}

export function trackPostcardBeginCheckout(priceMinor: number): void {
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) return;
  trackGaEvent(GA_EVENTS.postcardBeginCheckout, itemParams(priceMinor));
}

/** Success page may re-check; report purchase once per checkout session. */
export function markPostcardPurchaseOnce(sessionId: string): boolean {
  if (!sessionId || typeof window === 'undefined') return false;
  let seen: string[] = [];
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(PURCHASE_SESSION_KEY) || '[]'
    );
    seen = Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    seen = [];
  }
  if (seen.includes(sessionId)) return false;
  try {
    window.sessionStorage.setItem(
      PURCHASE_SESSION_KEY,
      JSON.stringify([sessionId, ...seen].slice(0, MAX_REMEMBERED_SESSIONS))
    );
  } catch {
    // Deduplication is best effort; analytics must never break checkout.
  }
  return true;
}

export function trackPostcardPurchase(args: {
  sessionId: string;
  transactionId: string;
  amountMinor: number;
}): void {
  if (!markPostcardPurchaseOnce(args.sessionId)) return;
  trackGaEvent(GA_EVENTS.postcardPurchase, {
    ...itemParams(args.amountMinor),
    transaction_id: args.transactionId.slice(0, 64),
  });
}
