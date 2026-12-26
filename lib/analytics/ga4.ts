export const GA_MEASUREMENT_ID = 'G-J1F4ZTK9ND';

export const GA_EVENTS = {
  pageView: 'page_view',
  sectionView: 'section_view',
  projectView: 'project_view',
  flowView: 'flow_view',
  flowSubscribeStart: 'flow_subscribe_start',
  flowSubscribeComplete: 'flow_subscribe_complete',
  ritualEnter: 'ritual_enter',
  artEngineView: 'art_engine_view',
  artEngineInteraction: 'art_engine_interaction',
  artifactInteraction: 'artifact_interaction',
  outboundClick: 'outbound_click',
  // Tribute is the Temple's primary financial KPI. Amounts are reported in
  // whole currency units and never include donor identity or payment data.
  tributeSupportView: 'tribute_support_view',
  tributeAmountSelected: 'tribute_amount_selected',
  tributeCheckoutCreated: 'tribute_checkout_created',
  tributeCheckoutReturned: 'tribute_checkout_returned',
  tributePaymentConfirmed: 'tribute_payment_confirmed',
  tributePaymentFailed: 'tribute_payment_failed',
  tributePaymentAbandoned: 'tribute_payment_abandoned',
  // GA4 recommended ecommerce events (postcard + UNFRAMED funnels).
  postcardViewItem: 'view_item',
  postcardBeginCheckout: 'begin_checkout',
  postcardPurchase: 'purchase',
  viewItem: 'view_item',
  beginCheckout: 'begin_checkout',
  purchase: 'purchase',
  // GA4's recommended lead event. One event per confirmed Kitchen signup;
  // the surface is distinguished by the `method` param, never by a second
  // parallel event that could double-count the same lead.
  generateLead: 'generate_lead',
} as const;

export type GaEventName = (typeof GA_EVENTS)[keyof typeof GA_EVENTS] | string;
export type GaParamValue = string | number | boolean | null | undefined;
export type GaItem = Record<string, GaParamValue>;
export type GaParams = Record<string, GaParamValue | GaItem[]>;

type DataLayerWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

/**
 * Keys that must never reach GA4. The list is intentionally broad: it is
 * better to lose a useful dimension than to leak owner data.
 */
const BLOCKED_KEY = /(?:email|e-mail|mail|message|prompt|dialog|conversation|intake|food|drink|brain|token|secret|password|user_?id|owner|phone|private|notes?|query|search|name|address|ip)/i;
const EVENT_NAME = /^[a-z][a-z0-9_]{0,39}$/;

export function isGoogleAnalyticsEnabled(): boolean {
  return process.env.NODE_ENV === 'production';
}

type CleanGaValue = string | number | boolean;
type CleanGaParams = Record<string, CleanGaValue | Array<Record<string, CleanGaValue>>>;

/**
 * GA4 ecommerce `items` is the one nested payload allowed through, and only
 * with this fixed field list: item_name would otherwise fall to the broad
 * `name` block above. Everything else nested is still dropped.
 */
const GA_ITEM_KEYS = new Set([
  'item_id',
  'item_name',
  'item_brand',
  'item_category',
  'item_variant',
  'price',
  'quantity',
  'discount',
  'currency',
]);

function cleanScalar(raw: GaParamValue): CleanGaValue | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const value = raw
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
    return value || undefined;
  }
  return undefined;
}

function sanitizeGaItems(items: GaItem[]): Array<Record<string, CleanGaValue>> {
  const cleanItems: Array<Record<string, CleanGaValue>> = [];

  for (const item of items.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const cleanItem: Record<string, CleanGaValue> = {};
    for (const [key, raw] of Object.entries(item)) {
      if (!GA_ITEM_KEYS.has(key)) continue;
      const value = cleanScalar(raw);
      if (value !== undefined) cleanItem[key] = value;
    }
    if (Object.keys(cleanItem).length > 0) cleanItems.push(cleanItem);
  }

  return cleanItems;
}

export function sanitizeGaParams(params: GaParams | undefined): CleanGaParams {
  const clean: CleanGaParams = {};
  if (!params) return clean;

  for (const [key, raw] of Object.entries(params)) {
    if (!key) continue;

    if (key === 'items' && Array.isArray(raw)) {
      const items = sanitizeGaItems(raw);
      if (items.length > 0) clean.items = items;
      continue;
    }

    if (BLOCKED_KEY.test(key)) continue;
    if (Array.isArray(raw)) continue;

    const value = cleanScalar(raw);
    if (value !== undefined) clean[key.slice(0, 40)] = value;
    // Other objects are deliberately dropped: nested payloads are the
    // easiest way to leak private data into analytics.
  }

  return clean;
}

/**
 * Sends one GA4 event. It is a no-op outside production and when gtag has not
 * loaded yet; in that case the event is queued on dataLayer in the GA4 object
 * form. Never throws into a UI event handler.
 */
export function trackGaEvent(name: GaEventName, params?: GaParams): boolean {
  if (!isGoogleAnalyticsEnabled()) return false;
  if (typeof window === 'undefined') return false;
  if (!name || !EVENT_NAME.test(name)) return false;

  const clean = sanitizeGaParams(params);
  const target = window as DataLayerWindow;

  try {
    if (typeof target.gtag === 'function') {
      target.gtag('event', name, clean);
      return true;
    }
    target.dataLayer = target.dataLayer || [];
    target.dataLayer.push({ event: name, ...clean });
    return true;
  } catch {
    return false;
  }
}

export function resetGaForTests(): void {
  if (typeof window === 'undefined') return;
  const target = window as DataLayerWindow;
  delete target.gtag;
  delete target.dataLayer;
}
