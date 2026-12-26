import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import { validateKitchenSubscribe } from '@/lib/kitchen/subscribe';
import { sendKitchenWelcome } from '@/lib/kitchen/welcomeEmail';
import {
  NEWSLETTER_BOT_FIELD,
  NEWSLETTER_FORM_STARTED_FIELD,
  checkSignupTiming,
  honeypotWasFilled,
} from '@/lib/newsletter/botProtection';
import { getTrustedClientIp } from '@/lib/newsletter/clientIp';
import {
  checkNewsletterRateLimit,
  newsletterRateLimitResponse,
} from '@/lib/newsletter/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * Lead capture for Merkurov's Kitchen. Writes only to the dedicated
 * kitchen_subscribers table (see migrations/2026-12-25_kitchen_subscribers.sql,
 * prepared, not applied by this code). The subscriber's language is stored
 * with the lead because the project is multilingual.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (honeypotWasFilled(body[NEWSLETTER_BOT_FIELD], body.company, body._gotcha)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (!checkSignupTiming(body[NEWSLETTER_FORM_STARTED_FIELD]).ok) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const validation = validateKitchenSubscribe(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const { email, language, interests, source } = validation.value;

  const rateLimit = await checkNewsletterRateLimit({
    ip: getTrustedClientIp(req.headers),
    email,
  });
  if (!rateLimit.allowed) return newsletterRateLimitResponse(rateLimit);

  let store: ReturnType<typeof getServerSupabaseClient>;
  try {
    store = getServerSupabaseClient({ useServiceRole: true });
  } catch {
    return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  }

  // The welcome letter goes only to a genuinely new lead: a repeat signup
  // must not re-mail the address (and the response shape below never reveals
  // whether it was already on the list). A failed lookup errs towards not
  // sending rather than double-sending.
  const { data: existing, error: lookupError } = await store
    .from('kitchen_subscribers')
    .select('email')
    .eq('email', email)
    .maybeSingle();
  const isNewLead = !lookupError && !existing;

  // Soft duplicate handling: a repeat signup refreshes language/interests and
  // answers the same success shape, so the response never reveals whether an
  // address was already on the list.
  const { error } = await store.from('kitchen_subscribers').upsert(
    {
      email,
      language,
      interests,
      source,
      status: 'pending',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'email' }
  );

  if (error) {
    console.error('Kitchen subscribe failed:', error.code || 'unknown');
    return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  }

  if (isNewLead) {
    // Best effort through the existing Resend mechanism, in the form's
    // language. A mail failure never fails the saved subscription.
    const welcome = await sendKitchenWelcome({ email, language }).catch(
      () => null
    );
    if (welcome && welcome.status === 'error') {
      console.error('Kitchen welcome email failed:', welcome.reason);
    }
  }

  return NextResponse.json({ success: true, status: 'subscribed' });
}
