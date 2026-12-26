import { sanitizeUtmParams, type UtmParams } from './utm';

/**
 * UNFRAMED purchase registry (`public.unframed_orders`, see
 * migrations/2026-12-29_unframed_orders.sql).
 *
 * Access used to exist only as a 365-day cookie, so a buyer who lost the
 * cookie had no way back in. Every paid Stripe session is now recorded
 * with the buyer's email, which is what email access recovery checks.
 *
 * All functions are failure-tolerant: until the migration is applied (or
 * if the database is briefly unavailable) they log and report
 * `recorded: false` instead of breaking checkout, the webhook, or access
 * that Stripe has already confirmed.
 */

export const UNFRAMED_ORDERS_TABLE = 'unframed_orders';

export interface UnframedOrderSession {
  id: string;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  customer_email?: string | null;
  customer_details?: { email?: string | null } | null;
  payment_intent?: string | { id: string } | null;
  metadata?: Record<string, string> | null;
}

export interface UnframedOrder {
  email: string;
  stripe_session_id: string;
  amount_total: number | null;
  currency: string | null;
  status: string;
  created_at?: string;
}

type SupabaseLike = {
  // The query builder chain is untyped here on purpose: the orders table
  // is not in the generated Supabase types until the migration is applied.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

export function normalizeBuyerEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  // Deliberately permissive shape check; Stripe/Resend own deliverability.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function buyerEmailFromSession(session: UnframedOrderSession): string | null {
  return (
    normalizeBuyerEmail(session.customer_details?.email) ??
    normalizeBuyerEmail(session.customer_email)
  );
}

export function orderRowFromSession(session: UnframedOrderSession): Record<string, unknown> | null {
  const email = buyerEmailFromSession(session);
  if (!email || !session.id) return null;

  const utm: UtmParams = sanitizeUtmParams(session.metadata ?? {});
  const paymentIntent =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  return {
    email,
    stripe_session_id: session.id,
    stripe_payment_intent_id: paymentIntent,
    amount_total: typeof session.amount_total === 'number' ? session.amount_total : null,
    currency: typeof session.currency === 'string' ? session.currency : null,
    status: 'paid',
    utm_source: utm.utm_source ?? null,
    utm_medium: utm.utm_medium ?? null,
    utm_campaign: utm.utm_campaign ?? null,
    utm_content: utm.utm_content ?? null,
    utm_term: utm.utm_term ?? null,
    pierrot_attribution:
      typeof session.metadata?.pierrotAttribution === 'string'
        ? session.metadata.pierrotAttribution
        : null,
    updated_at: new Date().toISOString(),
  };
}

export async function recordUnframedOrder(
  supabase: SupabaseLike | null | undefined,
  session: UnframedOrderSession
): Promise<{ recorded: boolean; reason?: string }> {
  const row = orderRowFromSession(session);
  if (!row) return { recorded: false, reason: 'missing_email_or_session' };
  if (!supabase) return { recorded: false, reason: 'no_client' };

  try {
    const { error } = await supabase
      .from(UNFRAMED_ORDERS_TABLE)
      .upsert(row, { onConflict: 'stripe_session_id' });

    if (error) {
      // Most likely the migration has not been applied yet. Access must
      // not depend on the registry, so this is a log line, not a failure.
      console.error('[unframed/orders] Order was not recorded', {
        code: (error as { code?: string }).code ?? null,
        message: (error as { message?: string }).message ?? 'unknown',
      });
      return { recorded: false, reason: 'db_error' };
    }

    return { recorded: true };
  } catch (error) {
    console.error('[unframed/orders] Order recording failed', error);
    return { recorded: false, reason: 'exception' };
  }
}

export async function findUnframedOrderByEmail(
  supabase: SupabaseLike | null | undefined,
  email: string
): Promise<{ order: UnframedOrder | null; lookupFailed: boolean }> {
  const normalized = normalizeBuyerEmail(email);
  if (!normalized || !supabase) return { order: null, lookupFailed: !supabase };

  try {
    const { data, error } = await supabase
      .from(UNFRAMED_ORDERS_TABLE)
      .select('email, stripe_session_id, amount_total, currency, status, created_at')
      .eq('email', normalized)
      .eq('status', 'paid')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[unframed/orders] Order lookup failed', {
        code: (error as { code?: string }).code ?? null,
        message: (error as { message?: string }).message ?? 'unknown',
      });
      return { order: null, lookupFailed: true };
    }

    return { order: (data as UnframedOrder | null) ?? null, lookupFailed: false };
  } catch (error) {
    console.error('[unframed/orders] Order lookup threw', error);
    return { order: null, lookupFailed: true };
  }
}
