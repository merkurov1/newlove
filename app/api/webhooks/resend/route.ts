import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { recipientHash, verifyResendWebhook } from '@/lib/newsletter/resendWebhook';

export const dynamic = 'force-dynamic';

/**
 * Resend open/click/bounce events. Storage needs the prepared migration
 * (newsletter_events); until it is applied the endpoint accepts and drops
 * events so Resend does not retry forever. No recipient address is stored.
 */
export async function POST(request: Request) {
  const body = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET || '';
  if (secret) {
    const ok = verifyResendWebhook({
      secret,
      id: request.headers.get('svix-id'),
      timestamp: request.headers.get('svix-timestamp'),
      signature: request.headers.get('svix-signature'),
      body,
    });
    if (!ok) return NextResponse.json({ error: 'bad signature' }, { status: 401 });
  }

  let event: { type?: string; created_at?: string; data?: Record<string, unknown> };
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  const data = (event?.data || {}) as Record<string, any>;
  const tags = Array.isArray(data.tags)
    ? Object.fromEntries(data.tags.map((t: any) => [t?.name, t?.value]))
    : data.tags || {};
  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const { error } = await supabase.from('newsletter_events').insert({
      provider_id: data.email_id || data.id || null,
      event_type: String(event?.type || 'unknown'),
      letter_id: tags.letter_id || null,
      campaign: tags.campaign || null,
      recipient_hash: recipientHash(Array.isArray(data.to) ? data.to[0] : data.to),
      payload: { type: event?.type, created_at: event?.created_at || null },
    });
    if (error) {
      return NextResponse.json({ ok: true, stored: false });
    }
  } catch {
    return NextResponse.json({ ok: true, stored: false });
  }
  return NextResponse.json({ ok: true, stored: true });
}
