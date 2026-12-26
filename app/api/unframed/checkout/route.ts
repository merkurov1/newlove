import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { unframedBaseUrl } from '@/lib/unframed/siteUrl';
import { sanitizeUtmParams } from '@/lib/unframed/utm';
import { UNFRAMED_CURRENCY, UNFRAMED_PRICE_CENTS } from '@/lib/unframed/pricing';
import {
  normalizePierrotUnframedRef,
  pierrotConversationIdFromUnframedRef,
} from '@/lib/pierrot/orderAttribution';
import { createPierrotStore, recordPierrotEventByConversationId } from '@/lib/pierrot/serverStore';

// Constructed lazily: a missing payment key must not fail the production
// build or any unrelated route. The error surfaces on the first payment call.
function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured');
  return new Stripe(key, {
  apiVersion: '2025-08-27.basil',
});
}

export const dynamic = 'force-dynamic';

// $4.99 reader access (lib/unframed/pricing). Dynamic price_data — no
// Stripe Price id — and the amount is fixed on the server so a browser
// cannot choose what to pay.
const UNFRAMED_ACCESS_AMOUNT = UNFRAMED_PRICE_CENTS;
const UNFRAMED_ACCESS_CURRENCY = UNFRAMED_CURRENCY;

export async function POST(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 60 * 1000,
    maxRequests: 10,
    keyPrefix: 'unframed-checkout',
  });
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => ({}));
    const baseUrl = unframedBaseUrl();
    const pierrotAttribution = normalizePierrotUnframedRef(body?.pierrotAttribution);
    const utm = sanitizeUtmParams(body?.utm);

    const session = await getStripe().checkout.sessions.create({
      // Card enables Apple Pay and Google Pay on Stripe's hosted Checkout.
      // Link is added explicitly and left on its default "auto" display so
      // compatible customers see it as an express wallet.
      payment_method_types: ['card', 'link'],
      wallet_options: {
        link: {
          display: 'auto',
        },
      },
      line_items: [
        {
          price_data: {
            currency: UNFRAMED_ACCESS_CURRENCY,
            product_data: {
              name: 'UNFRAMED Manuscript Access',
              description: 'Digital access to the UNFRAMED manuscript',
            },
            unit_amount: UNFRAMED_ACCESS_AMOUNT,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${baseUrl}/unframed/book?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/unframed/book?checkout=cancelled`,
      metadata: {
        type: 'unframed_book',
        ...(pierrotAttribution ? { pierrotAttribution } : {}),
        ...utm,
      },
    });

    const pierrotConversationId = pierrotConversationIdFromUnframedRef(pierrotAttribution);

    if (pierrotConversationId) {
      const store = createPierrotStore();

      if (store) {
        await recordPierrotEventByConversationId(store, {
          conversationId: pierrotConversationId,
          eventName: 'checkout_started',
          eventKey: `checkout_started:${session.id}`,
          payload: {
            offer_id: 'unframed',
            product_id: 'unframed',
            amount_total: UNFRAMED_ACCESS_AMOUNT,
            currency: UNFRAMED_ACCESS_CURRENCY,
          },
        });
      }
    }

    if (!session.url) {
      console.error('UNFRAMED checkout error: Stripe returned a session without a URL');
      return NextResponse.json({ error: 'Checkout temporarily unavailable' }, { status: 503 });
    }

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error('UNFRAMED checkout error:', err);
    return NextResponse.json({ error: 'Checkout temporarily unavailable' }, { status: 503 });
  }
}
