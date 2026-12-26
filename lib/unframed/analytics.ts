import { GA_EVENTS, trackGaEvent } from '@/lib/analytics/ga4';
import { UNFRAMED_PRICE_USD } from './pricing';

/**
 * GA4 ecommerce events for the UNFRAMED reader funnel:
 * view_item (book/preview seen) → begin_checkout (Stripe button) →
 * purchase (paid session verified on return). Amounts only, no identity.
 * Price comes from lib/unframed/pricing and is fixed server-side.
 */

const ITEM = {
  item_id: 'unframed_book',
  item_name: 'UNFRAMED Manuscript Access',
  item_category: 'book',
  price: UNFRAMED_PRICE_USD,
  quantity: 1,
} as const;

export function trackUnframedViewItem(source: 'landing' | 'reader_preview' | 'paywall'): void {
  trackGaEvent(GA_EVENTS.viewItem, {
    currency: 'USD',
    value: UNFRAMED_PRICE_USD,
    source,
    items: [ITEM],
  });
}

export function trackUnframedBeginCheckout(): void {
  trackGaEvent(GA_EVENTS.beginCheckout, {
    currency: 'USD',
    value: UNFRAMED_PRICE_USD,
    items: [ITEM],
  });
}

export function trackUnframedPurchase({
  transactionId,
  amountTotal,
  currency,
}: {
  transactionId: string;
  amountTotal?: number | null;
  currency?: string | null;
}): void {
  // One purchase event per Stripe session, even if the success URL is
  // reopened in the same browser session.
  const guardKey = `unframed_purchase_tracked:${transactionId}`;
  try {
    if (window.sessionStorage.getItem(guardKey)) return;
    window.sessionStorage.setItem(guardKey, '1');
  } catch {
    // Tracking is best-effort.
  }

  const value =
    typeof amountTotal === 'number' && amountTotal > 0
      ? amountTotal / 100
      : UNFRAMED_PRICE_USD;

  trackGaEvent(GA_EVENTS.purchase, {
    transaction_id: transactionId,
    currency: (currency || 'usd').toUpperCase(),
    value,
    items: [{ ...ITEM, price: value }],
  });
}
