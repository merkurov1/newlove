import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import {
  normalizePierrotTributeRef,
  pierrotConversationIdFromTributeRef,
} from '@/lib/pierrot/orderAttribution';
import { createPierrotStore, recordPierrotEventByConversationId } from '@/lib/pierrot/serverStore';
import { toTributeCents } from '@/lib/tributes/amount';
import { utmFromRequest } from '@/lib/analytics/utm';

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

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://merkurov.love'
).replace(/\/+$/, '');

function cleanMetadataValue(
  value: unknown,
  fallback: string,
  maxLength: number
) {
  if (typeof value !== 'string') {
    return fallback;
  }

  return value.trim().slice(0, maxLength) || fallback;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const amount = Number(body?.amount);
    const currency =
      typeof body?.currency === 'string'
        ? body.currency.toLowerCase()
        : 'usd';

    const donorName = cleanMetadataValue(
      body?.donor_name,
      'Anonymous',
      120
    );

    const message = cleanMetadataValue(
      body?.message,
      '',
      500
    );

    // Opaque attribution only. It is validated against the same convention as
    // the other commercial paths and never controls the amount or status.
    const pierrotAttribution = normalizePierrotTributeRef(
      body?.pierrotAttribution
    );

    if (!Number.isFinite(amount) || amount < 1) {
      return NextResponse.json(
        { error: 'That amount is not valid. Please choose another amount.' },
        { status: 400 }
      );
    }

    // Tribute currently exists as a USD flow.
    if (currency !== 'usd') {
      return NextResponse.json(
        { error: 'Tributes are processed in US dollars.' },
        { status: 400 }
      );
    }

    const amountCents = toTributeCents(amount);

    if (amountCents === null) {
      return NextResponse.json(
        { error: 'That amount is not valid. Please choose another amount.' },
        { status: 400 }
      );
    }

    // Placement + campaign attribution for Stripe metadata only. Neither
    // controls the amount or status; values are trimmed and bounded here
    // regardless of what the browser sent.
    const placementSource =
      typeof body?.source === 'string' &&
      /^[a-z][a-z0-9_]*(:[a-z][a-z0-9_]*)?$/.test(body.source.trim())
        ? body.source.trim().slice(0, 40)
        : '';
    const utmMetadata: Record<string, string> = {};
    for (const key of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'utm_term',
    ] as const) {
      const value = cleanMetadataValue(body?.[key], '', 100).replace(
        /[\u0000-\u001f\u007f]/g,
        ''
      );
      if (value) utmMetadata[key] = value;
    }

    const attributionQuery = pierrotAttribution
      ? `&pierrot=${encodeURIComponent(pierrotAttribution)}`
      : '';

    // The checkout returns to the same localized Tribute page. Only the real
    // Temple locales are accepted; anything else returns to English.
    const returnLocale =
      body?.locale === 'ru' ||
      body?.locale === 'de' ||
      body?.locale === 'fr' ||
      body?.locale === 'es'
        ? body.locale
        : '';
    const returnBase = `${SITE_URL}${returnLocale ? `/${returnLocale}` : ''}/tribute`;

    const session =
      await getStripe().checkout.sessions.create({
        // Deliberately no `payment_method_types`: hosted Checkout uses the
        // account's automatic payment methods, so Apple Pay, Google Pay, Link
        // and other wallets appear only when Stripe reports them available
        // for this account, currency, country and device. The page never
        // advertises a method on its own.
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: 'Temple Tribute',
                description:
                  'A tribute that helps keep the Digital Temple open.',
              },
              unit_amount: amountCents,
            },
            quantity: 1,
          },
        ],

        mode: 'payment',

        // The session id lets /tribute verify payment server-side. The browser
        // return alone is never treated as proof of payment.
        success_url:
          `${returnBase}?status=success&session_id={CHECKOUT_SESSION_ID}${attributionQuery}`,

        cancel_url:
          `${returnBase}?status=cancel${attributionQuery}`,

        metadata: {
          type: 'tribute_v1',
          ...utmFromRequest(req, body),
          donor_name: donorName,
          message,
          public_identity: body?.public_identity === true ? 'true' : 'false',
          ...(placementSource ? { source: placementSource } : {}),
          ...utmMetadata,
          ...(pierrotAttribution
            ? { pierrotAttribution }
            : {}),
        },
      });

    // Initiation only. A donation is confirmed exclusively by a verified
    // Stripe webhook or the server-side session verification endpoint.
    const pierrotConversationId =
      pierrotConversationIdFromTributeRef(pierrotAttribution);

    if (pierrotConversationId) {
      try {
        const store = createPierrotStore();

        if (store) {
          await recordPierrotEventByConversationId(store, {
            conversationId: pierrotConversationId,
            eventName: 'checkout_started',
            eventKey: `checkout_started:${session.id}`,
            payload: {
              offer_id: 'temple_tribute',
              product_id: 'temple_tribute',
              provider_session_id: session.id,
              amount_total: amountCents,
              currency: 'usd',
            },
          });
        }
      } catch {
        // Analytics must never interrupt a donation checkout.
      }
    }

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
    });
  } catch (error) {
    console.error(
      'Tribute Stripe checkout error:',
      error
    );

    return NextResponse.json(
      {
        error:
          'The checkout could not be opened. Please try again.',
      },
      { status: 500 }
    );
  }
}
