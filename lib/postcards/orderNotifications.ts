import { Resend } from 'resend';

/**
 * Order notifications for a paid Heart & Angel postcard, sent through the
 * site's existing Resend mechanism (same sender env as Journal/letters,
 * see lib/newsletter/sendSubscriptionConfirmation.ts).
 *
 * Best-effort by design: a mail failure must never fail payment
 * confirmation. The caller records confirmationEmailSentAt only when at
 * least one message was actually sent, so a Stripe webhook retry can
 * re-attempt delivery for an order that was never notified.
 */

export type PostcardOrderForEmail = {
  id: string;
  recipientName?: string | null;
  buyerEmail?: string | null;
  address?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  postalCode?: string | null;
  country?: string | null;
  phone?: string | null;
  customMessage?: string | null;
  amount?: number | null;
};

export type NotificationResult = {
  anton: 'sent' | 'skipped' | 'error';
  buyer: 'sent' | 'skipped' | 'error';
};

const ANTON_EMAIL = 'merkurov@gmail.com';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAmount(amountMinor: number | null | undefined): string {
  if (typeof amountMinor !== 'number' || !Number.isFinite(amountMinor)) {
    return '£29';
  }
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
  }).format(amountMinor / 100);
}

function addressLines(order: PostcardOrderForEmail): string[] {
  return [
    order.recipientName || '',
    order.address || '',
    [order.city, order.stateProvince, order.postalCode]
      .filter(Boolean)
      .join(', '),
    order.country || '',
  ].filter(Boolean);
}

function shell(heading: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;background:#faf8f5;color:#141210;font-family:Georgia,serif;">
    <div style="max-width:560px;margin:0 auto;padding:40px 24px;">
      <p style="font:11px/1.5 Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#8a8176;margin:0 0 18px;">Heart &amp; Angel · Postcard</p>
      <h1 style="font-size:28px;font-weight:400;margin:0 0 16px;">${escapeHtml(heading)}</h1>
      ${bodyHtml}
    </div>
  </body>
</html>`;
}

export function buildAntonEmail(order: PostcardOrderForEmail) {
  const ref = String(order.id).slice(-8);
  const lines = addressLines(order);
  const details: Array<[string, string]> = [
    ['Order', `#${ref} (${order.id})`],
    ['Amount', formatAmount(order.amount)],
    ['Buyer email', order.buyerEmail || '—'],
    ['Recipient', lines.join(', ') || '—'],
    ['Phone', order.phone || '—'],
    ['Message', order.customMessage || '—'],
  ];
  const html = shell(
    'New postcard order — paid',
    `<table style="font:15px/1.6 Georgia,serif;color:#5b544c;border-collapse:collapse;">${details
      .map(
        ([k, v]) =>
          `<tr><td style="padding:4px 16px 4px 0;vertical-align:top;color:#8a8176;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(v)}</td></tr>`
      )
      .join('')}</table>
     <p style="font:14px/1.6 Georgia,serif;color:#5b544c;margin:20px 0 0;">Orders live in the admin: /admin/orders</p>`
  );
  const text = [
    'New postcard order — paid',
    '',
    ...details.map(([k, v]) => `${k}: ${v}`),
    '',
    'Orders: /admin/orders',
  ].join('\n');
  return { subject: `Postcard order paid #${ref} — ${formatAmount(order.amount)}`, html, text };
}

export function buildBuyerEmail(order: PostcardOrderForEmail) {
  const ref = String(order.id).slice(-8);
  const lines = addressLines(order);
  const destination = lines.join(', ');
  const html = shell(
    'Your postcard is on its way to being prepared',
    `<p style="font:16px/1.7 Georgia,serif;color:#5b544c;margin:0 0 16px;">Thank you. Payment is confirmed and your Heart &amp; Angel postcard will be prepared and posted${destination ? ` to ${escapeHtml(destination)}` : ''}.</p>
     <p style="font:14px/1.6 Georgia,serif;color:#5b544c;margin:0;">Order #${escapeHtml(ref)} · ${escapeHtml(formatAmount(order.amount))}, postage included.</p>`
  );
  const text = [
    'Thank you. Payment is confirmed and your Heart & Angel postcard will be prepared and posted' +
      (destination ? ` to ${destination}.` : '.'),
    '',
    `Order #${ref} · ${formatAmount(order.amount)}, postage included.`,
  ].join('\n');
  return { subject: `Heart & Angel postcard — order #${ref} confirmed`, html, text };
}

async function sendOne(
  resend: Resend,
  to: string,
  mail: { subject: string; html: string; text: string }
): Promise<'sent' | 'error'> {
  try {
    const response = (await resend.emails.send({
      from: `${process.env.NOREPLY_DISPLAY || 'Anton Merkurov'} <${
        process.env.NEWSLETTER_FROM_EMAIL || 'anton@merkurov.love'
      }>`,
      to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    })) as { error?: { message?: string } | null };
    return response.error ? 'error' : 'sent';
  } catch {
    return 'error';
  }
}

export async function sendPostcardOrderNotifications(
  order: PostcardOrderForEmail,
  opts: { resendApiKey?: string; antonEmail?: string } = {}
): Promise<NotificationResult> {
  const apiKey = opts.resendApiKey || process.env.RESEND_API_KEY;
  if (!apiKey) return { anton: 'skipped', buyer: 'skipped' };

  const resend = new Resend(apiKey);
  const antonTo =
    opts.antonEmail || process.env.POSTCARD_NOTIFY_EMAIL || ANTON_EMAIL;
  const anton = await sendOne(resend, antonTo, buildAntonEmail(order));
  const buyer = order.buyerEmail
    ? await sendOne(resend, order.buyerEmail, buildBuyerEmail(order))
    : 'skipped';
  return { anton, buyer };
}
