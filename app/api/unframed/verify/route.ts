import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import Stripe from 'stripe';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { signUnframedToken, UNFRAMED_ACCESS_TTL_SECONDS } from '@/lib/unframed/access';
import { recordUnframedOrder } from '@/lib/unframed/orders';
import {
  normalizePierrotUnframedRef,
  pierrotConversationIdFromUnframedRef,
} from '@/lib/pierrot/orderAttribution';
import { recordPierrotEventByConversationId } from '@/lib/pierrot/serverStore';
import { recordPierrotPurchaseCompleted } from '@/lib/pierrot/commercialAnalytics';

export const dynamic = 'force-dynamic';

// Constructed lazily: a missing payment key must not fail the production
// build or any unrelated route. The error surfaces on the first payment call.
function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured');
  return new Stripe(key, {
  apiVersion: '2025-08-27.basil' as any,
});
}

export async function GET(request: Request) {
  const limited = checkRateLimit(getClientIp(request), {
    interval: 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'unframed-verify',
  });
  if (limited) return limited;

  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('session_id');

    if (!sessionId || !/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) {
      return NextResponse.json({ error: 'Missing session_id' }, { status: 400 });
    }

    const session = await getStripe().checkout.sessions.retrieve(sessionId);

    if (session.metadata?.type !== 'unframed_book') {
      return NextResponse.json({ error: 'Not an UNFRAMED access session' }, { status: 400 });
    }

    if (session.payment_status === 'paid') {
      const token = signUnframedToken('access', UNFRAMED_ACCESS_TTL_SECONDS);

      if (!token) {
        console.error('[unframed/verify] Access token secret is not configured');
        return NextResponse.json({ error: 'Access configuration error' }, { status: 503 });
      }

      const cookieStore = await cookies();
      cookieStore.set({
        name: 'unframed_access',
        value: token,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: UNFRAMED_ACCESS_TTL_SECONDS,
      });

      const ref = normalizePierrotUnframedRef(session.metadata?.pierrotAttribution);
      const conversationId = pierrotConversationIdFromUnframedRef(ref);

      // Registry first (webhook is the primary writer; this covers a
      // missed webhook). Failure-tolerant: confirmed access never depends
      // on the orders table existing yet.
      try {
        const store = getServerSupabaseClient({ useServiceRole: true });
        await recordUnframedOrder(store, session);
      } catch {
        // Access already granted above.
      }

      if (conversationId) {
        try {
          const store = getServerSupabaseClient({ useServiceRole: true });
          await recordPierrotEventByConversationId(store, {
            conversationId,
            eventName: 'unframed_purchase_confirmed',
            eventKey: `unframed_purchase_confirmed:${session.id}`,
            payload: {
              offer_id: 'unframed',
              product_id: 'unframed',
              amount_total: typeof session.amount_total === 'number' ? session.amount_total : null,
              currency: typeof session.currency === 'string' ? session.currency : null,
            },
          });

          await recordPierrotPurchaseCompleted(store, {
            conversationId,
            eventKey: `purchase_completed:${session.id}`,
            offerId: 'unframed',
            providerSessionId: session.id,
            amountTotal: typeof session.amount_total === 'number' ? session.amount_total : null,
            currency: typeof session.currency === 'string' ? session.currency : null,
            source: 'unframed_verify',
          });
        } catch {
          // Confirmed access still works if analytics is unavailable.
        }
      }

      return NextResponse.json({
        success: true,
        transactionId: session.id,
        amountTotal: typeof session.amount_total === 'number' ? session.amount_total : null,
        currency: typeof session.currency === 'string' ? session.currency : null,
      });
    }

    return NextResponse.json({ error: 'Not paid' }, { status: 400 });
  } catch (error) {
    const stripeError = error as { type?: string };
    const notFound = stripeError?.type === 'StripeInvalidRequestError';

    console.error('[unframed/verify] Verification failed', error);

    return NextResponse.json(
      {
        error: notFound ? 'Checkout session not found' : 'Verification temporarily unavailable',
      },
      { status: notFound ? 404 : 503 }
    );
  }
}
