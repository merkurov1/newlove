import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { signUnframedRestoreToken } from '@/lib/unframed/access';
import {
  findUnframedOrderByEmail,
  normalizeBuyerEmail,
  recordUnframedOrder,
} from '@/lib/unframed/orders';
import { sendUnframedRestoreEmail } from '@/lib/unframed/sendRestoreEmail';
import { unframedBaseUrl } from '@/lib/unframed/siteUrl';

export const dynamic = 'force-dynamic';

// Constructed lazily, like the other UNFRAMED payment routes.
function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured');
  return new Stripe(key, {
    apiVersion: '2025-08-27.basil',
  });
}

const GENERIC_MESSAGE =
  'If this email bought UNFRAMED, an access link is on its way. Check your inbox.';

function genericResponse() {
  // Always the same answer: this endpoint must not reveal whether an
  // email has bought the book.
  return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
}

/**
 * Buyers from before the order registry existed have no row to find.
 * Their paid Stripe session is still proof of purchase, so fall back to
 * Stripe and backfill the registry from it.
 */
async function findLegacyStripePurchase(email: string): Promise<boolean> {
  try {
    const sessions = await getStripe().checkout.sessions.list({
      customer_details: { email },
      status: 'complete',
      limit: 20,
    });

    const paid = sessions.data.find(
      (session) =>
        session.payment_status === 'paid' && session.metadata?.type === 'unframed_book'
    );

    if (!paid) return false;

    try {
      const store = getServerSupabaseClient({ useServiceRole: true });
      await recordUnframedOrder(store, paid);
    } catch {
      // Backfill is best-effort; the restore link does not depend on it.
    }

    return true;
  } catch (error) {
    console.error('[unframed/restore] Legacy Stripe lookup failed', error);
    return false;
  }
}

export async function POST(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 60 * 1000,
    maxRequests: 5,
    keyPrefix: 'unframed-restore',
  });
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeBuyerEmail(body?.email);
    if (!email) return genericResponse();

    // Per-address limit as well, so one inbox cannot be flooded from
    // rotating IPs. Still answered generically.
    const emailLimited = checkRateLimit(email, {
      interval: 60 * 60 * 1000,
      maxRequests: 3,
      keyPrefix: 'unframed-restore-email',
    });
    if (emailLimited) return genericResponse();

    let hasPurchase = false;

    try {
      const store = getServerSupabaseClient({ useServiceRole: true });
      const { order } = await findUnframedOrderByEmail(store, email);
      hasPurchase = Boolean(order);
    } catch (error) {
      console.error('[unframed/restore] Order registry unavailable', error);
    }

    if (!hasPurchase) {
      hasPurchase = await findLegacyStripePurchase(email);
    }

    if (!hasPurchase) return genericResponse();

    const token = signUnframedRestoreToken(email);
    if (!token) {
      console.error('[unframed/restore] Restore token secret is not configured');
      return genericResponse();
    }

    const restoreUrl = `${unframedBaseUrl()}/api/unframed/restore/claim?token=${encodeURIComponent(token)}`;
    const result = await sendUnframedRestoreEmail({ email, restoreUrl });

    if (result.status !== 'sent') {
      console.error('[unframed/restore] Restore email was not sent', result);
    }

    return genericResponse();
  } catch (error) {
    console.error('[unframed/restore] Restore request failed', error);
    return genericResponse();
  }
}
