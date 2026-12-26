import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import {
  normalizePierrotPostcardRef,
  pierrotConversationIdFromRef,
} from '@/lib/pierrot/orderAttribution';
import { recordPierrotEvent } from '@/lib/pierrot/serverStore';
import { recordPierrotPurchaseCompleted } from '@/lib/pierrot/commercialAnalytics';
import {
  sendPostcardOrderNotifications,
  type PostcardOrderForEmail,
} from '@/lib/postcards/orderNotifications';

/**
 * Existing postcard payment confirmation, extracted from the Stripe webhook so
 * the trusted branch can be tested without creating a second webhook.
 *
 * Only a verified `checkout.session.completed` event with `payment_status` of
 * `paid` may mark an order PAID. Creating a Checkout Session is never enough.
 */
export type PostcardPaymentOutcome =
  | { status: 'ignored'; reason: 'not_postcard' | 'unpaid' }
  | { status: 'duplicate'; orderId: string; orderStatus: string }
  | { status: 'confirmed'; orderId: string }
  | {
      status: 'rejected';
      code: 'missing_order' | 'not_found' | 'lookup_failed' | 'update_failed';
      orderId?: string;
    };

const COMPLETED_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

/**
 * Records attribution in the existing Pierrot event table. It is deliberately
 * best-effort: payment confirmation must not fail because analytics failed,
 * and the event contains no email, address or personal message.
 */
async function recordConfirmedOrderAttribution(
  supabase: SupabaseClient,
  session: Stripe.Checkout.Session,
  orderId: string
): Promise<void> {
  const ref = normalizePierrotPostcardRef(session.metadata?.pierrotAttribution);
  const conversationId = pierrotConversationIdFromRef(ref);

  if (!conversationId) return;

  try {
    const { data, error } = await supabase
      .from('pierrot_conversations')
      .select('session_id')
      .eq('id', conversationId)
      .maybeSingle();

    if (error || !data || typeof data.session_id !== 'string') return;

    await recordPierrotEvent(supabase, {
      conversationId,
      sessionId: data.session_id,
      eventName: 'order_paid',
      // A repeated Stripe event reuses the same key and cannot insert twice.
      eventKey: `order_paid:${session.id}`,
      payload: {
        order_id: orderId,
        offer_id: 'heart_angel_postcard',
        product_id: 'heart_angel_postcard',
        amount_total: typeof session.amount_total === 'number' ? session.amount_total : null,
        currency: typeof session.currency === 'string' ? session.currency : null,
      },
    });

    await recordPierrotPurchaseCompleted(supabase, {
      conversationId,
      eventKey: `purchase_completed:${session.id}`,
      offerId: 'heart_angel_postcard',
      orderId,
      providerSessionId: session.id,
      amountTotal: typeof session.amount_total === 'number' ? session.amount_total : null,
      currency: typeof session.currency === 'string' ? session.currency : null,
      source: 'postcard_webhook',
    });
  } catch {
    // Attribution is optional and must never change payment handling.
  }
}


const ORDER_COLUMNS =
  'id, status, recipientName, buyerEmail, address, city, stateProvince, postalCode, country, phone, customMessage, amount, confirmationEmailSentAt';
const LEGACY_ORDER_COLUMNS =
  'id, status, recipientName, address, city, postalCode, country, phone, customMessage, amount';

type OrderRow = PostcardOrderForEmail & {
  status: string;
  confirmationEmailSentAt?: string | null;
};

/**
 * Reads the order, tolerating the pre-migration schema (no buyerEmail /
 * stateProvince / confirmationEmailSentAt columns yet). In that case the
 * buyer email falls back to the Stripe session, so notifications still
 * work before migrations/2026-12-26_postcard_orders_buyer_email.sql runs.
 */
async function loadOrder(
  supabase: SupabaseClient,
  orderId: string,
  session: Stripe.Checkout.Session
): Promise<{ order: OrderRow | null; error: unknown; hasEmailColumns: boolean }> {
  const sessionEmail =
    session.customer_details?.email || session.customer_email || null;

  const full = await supabase
    .from('postcard_orders')
    .select(ORDER_COLUMNS)
    .eq('id', orderId)
    .maybeSingle();

  if (!full.error) {
    const order = full.data as OrderRow | null;
    if (order && !order.buyerEmail && sessionEmail) {
      order.buyerEmail = sessionEmail;
    }
    return { order, error: null, hasEmailColumns: true };
  }

  const legacy = await supabase
    .from('postcard_orders')
    .select(LEGACY_ORDER_COLUMNS)
    .eq('id', orderId)
    .maybeSingle();

  if (legacy.error) {
    return { order: null, error: legacy.error, hasEmailColumns: false };
  }

  const order = legacy.data as OrderRow | null;
  if (order) order.buyerEmail = sessionEmail;
  return { order, error: null, hasEmailColumns: false };
}

/**
 * Notifies Anton and the buyer once per paid order. Best-effort: mail
 * failure never fails payment confirmation. When the schema supports it,
 * confirmationEmailSentAt is stamped only after a message was sent, so a
 * webhook retry re-attempts an order that was never notified but does
 * not duplicate one that was.
 */
async function notifyOrderPaid(
  supabase: SupabaseClient,
  order: OrderRow,
  hasEmailColumns: boolean
): Promise<void> {
  try {
    if (hasEmailColumns && order.confirmationEmailSentAt) return;
    const result = await sendPostcardOrderNotifications(order);
    if (result.anton !== 'sent' && result.buyer !== 'sent') return;
    if (hasEmailColumns) {
      await supabase
        .from('postcard_orders')
        .update({ confirmationEmailSentAt: new Date().toISOString() })
        .eq('id', order.id);
    }
  } catch {
    // Notifications are optional and must never change payment handling.
  }
}

export async function confirmPostcardCheckoutSession(
  supabase: SupabaseClient,
  session: Stripe.Checkout.Session
): Promise<PostcardPaymentOutcome> {
  const metadata = session.metadata || {};

  if (metadata.type !== 'postcard_v1') {
    return { status: 'ignored', reason: 'not_postcard' };
  }

  if (session.payment_status !== 'paid') {
    return { status: 'ignored', reason: 'unpaid' };
  }

  const orderId = metadata.orderId;

  if (!orderId) {
    return { status: 'rejected', code: 'missing_order' };
  }

  const { order, error: lookupError, hasEmailColumns } = await loadOrder(
    supabase,
    orderId,
    session
  );

  if (lookupError) {
    return { status: 'rejected', code: 'lookup_failed', orderId };
  }

  if (!order) {
    return { status: 'rejected', code: 'not_found', orderId };
  }

  if (COMPLETED_STATUSES.includes(order.status)) {
    // A retry may arrive after the order was marked PAID but before the
    // analytics write succeeded. The event key is idempotent, so this is a
    // safe backfill and still produces exactly one attributable purchase.
    await recordConfirmedOrderAttribution(supabase, session, orderId);
    // Retry path: notify only if the stamp column exists and is still
    // empty (pre-migration we cannot tell, and must not duplicate mail).
    if (hasEmailColumns) {
      await notifyOrderPaid(supabase, order, hasEmailColumns);
    }
    return { status: 'duplicate', orderId, orderStatus: order.status };
  }

  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null;

  const { error: updateError } = await supabase
    .from('postcard_orders')
    .update({
      status: 'PAID',
      stripePaymentIntentId: paymentIntentId,
      updatedAt: new Date().toISOString(),
    })
    .eq('id', orderId);

  if (updateError) {
    return { status: 'rejected', code: 'update_failed', orderId };
  }

  await recordConfirmedOrderAttribution(supabase, session, orderId);
  await notifyOrderPaid(supabase, order, hasEmailColumns);

  return { status: 'confirmed', orderId };
}
