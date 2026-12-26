import { Resend } from 'resend';

export type RestoreEmailResult =
  | { status: 'sent'; providerId: string | null }
  | { status: 'skipped'; reason: 'missing_api_key' }
  | { status: 'error'; reason: 'provider_error' | 'exception' };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Mails the UNFRAMED access-recovery link through the same Resend setup as
 * the newsletter. The caller answers generically either way, so this result
 * is for logs only and never reveals whether an order exists.
 */
export async function sendUnframedRestoreEmail({
  email,
  restoreUrl,
  resendApiKey,
}: {
  email: string;
  restoreUrl: string;
  resendApiKey?: string;
}): Promise<RestoreEmailResult> {
  const apiKey = resendApiKey || process.env.RESEND_API_KEY;
  if (!apiKey) return { status: 'skipped', reason: 'missing_api_key' };

  const subject = 'Your UNFRAMED access link';
  const heading = 'Restore your access';
  const body =
    'You already bought UNFRAMED. Use the button below to reopen the book in this browser — no new payment. The link works for 24 hours.';
  const button = 'Open UNFRAMED';
  const fallback = 'If the button does not work, open this link:';
  const ignore = 'If you did not ask for this, ignore this email.';

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#050505;color:#f5f5f5;font-family:Georgia,serif;">
    <div style="max-width:560px;margin:0 auto;padding:40px 24px;">
      <p style="font:11px/1.5 Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#a1a1aa;margin:0 0 18px;">UNFRAMED / Anton Merkurov</p>
      <h1 style="font-size:28px;font-weight:400;margin:0 0 16px;">${escapeHtml(heading)}</h1>
      <p style="font:16px/1.7 Georgia,serif;color:#d4d4d8;margin:0 0 24px;">${escapeHtml(body)}</p>
      <p style="margin:0 0 24px;">
        <a href="${escapeHtml(restoreUrl)}" style="display:inline-block;background:#ffffff;color:#000000;text-decoration:none;padding:14px 22px;font:12px/1 Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;">${escapeHtml(button)}</a>
      </p>
      <p style="font:12px/1.6 Arial,sans-serif;color:#a1a1aa;margin:0 0 8px;">${escapeHtml(fallback)}</p>
      <p style="font:12px/1.6 Arial,sans-serif;word-break:break-all;margin:0 0 24px;">
        <a href="${escapeHtml(restoreUrl)}" style="color:#a1a1aa;">${escapeHtml(restoreUrl)}</a>
      </p>
      <p style="font:12px/1.6 Arial,sans-serif;color:#71717a;margin:0;">${escapeHtml(ignore)}</p>
    </div>
  </body>
</html>`;

  const text = `${heading}\n\n${body}\n\n${button}: ${restoreUrl}\n\n${ignore}`;

  try {
    const resend = new Resend(apiKey);
    const response = await resend.emails.send({
      from: `${process.env.NOREPLY_DISPLAY || 'Anton Merkurov'} <${
        process.env.NEWSLETTER_FROM_EMAIL || 'anton@merkurov.love'
      }>`,
      to: email,
      subject,
      html,
      text,
    });

    const result = response as {
      id?: string;
      data?: { id?: string };
      error?: { message?: string };
    };

    if (result.error) return { status: 'error', reason: 'provider_error' };
    return { status: 'sent', providerId: result.id || result.data?.id || null };
  } catch {
    return { status: 'error', reason: 'exception' };
  }
}
