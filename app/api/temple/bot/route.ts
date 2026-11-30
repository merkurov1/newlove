import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

import { checkRateLimit } from '@/lib/rateLimit';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { prepareTelegramBrowserEntry } from '@/lib/tg/browserEntry.server';
import { normalizeTelegramId } from '@/lib/tg/browserToken';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type TelegramUpdate = {
  message?: {
    text?: unknown;
    chat?: { id?: unknown; type?: unknown };
    from?: {
      id?: unknown;
      is_bot?: unknown;
      username?: unknown;
      first_name?: unknown;
    };
  };
};

function webhookSecret(): string {
  return (process.env.TEMPLE_BOT_WEBHOOK_SECRET || '').trim();
}

function botToken(): string {
  return (process.env.TEMPLE_BOT_TOKEN || '').trim();
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');

  if (!a.length || a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

function siteUrl(request: Request): string {
  const configured = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    ''
  ).trim();

  return (configured || new URL(request.url).origin).replace(/\/+$/, '');
}

export function isHeartCommand(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  const command = text.trim().split(/\s+/)[0]?.split('@')[0]?.toLowerCase();

  return command === '/heart';
}

async function sendTelegramMessage(input: {
  token: string;
  chatId: string;
  text: string;
  buttonUrl: string;
}): Promise<boolean> {
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${input.token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: input.chatId,
          text: input.text,
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: 'Open Temple',
                  url: input.buttonUrl,
                },
              ],
            ],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );

    return response.ok;
  } catch {
    return false;
  }
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * Minimal webhook for the Heart & Angel Temple bot.
 *
 * It deliberately handles only `/heart` in a private chat. It does not create
 * an account, link identities, verify Mini App initData or mint fragments. The
 * reply contains a one-time browser link whose signed owner key is the numeric
 * Telegram id.
 */
export async function POST(request: Request) {
  const expectedSecret = webhookSecret();

  if (!expectedSecret) {
    console.error('[temple/bot] TEMPLE_BOT_WEBHOOK_SECRET is not configured');
    return json({ ok: false, error: 'Webhook is not configured.' }, 503);
  }

  const receivedSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';

  if (!safeEqual(receivedSecret, expectedSecret)) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }

  const token = botToken();

  if (!token) {
    console.error('[temple/bot] TEMPLE_BOT_TOKEN is not configured');
    return json({ ok: false, error: 'Bot is not configured.' }, 503);
  }

  const update = (await request.json().catch(() => null)) as TelegramUpdate | null;
  const message = update?.message;
  const from = message?.from;
  const chat = message?.chat;
  const telegramId = normalizeTelegramId(from?.id);

  if (
    !message ||
    !from ||
    from.is_bot === true ||
    !telegramId ||
    chat?.type !== 'private' ||
    !isHeartCommand(message.text)
  ) {
    return json({ ok: true, ignored: true });
  }

  const limited = checkRateLimit(telegramId, {
    interval: 60 * 1000,
    maxRequests: 5,
    keyPrefix: 'temple-heart-link',
  });

  if (limited) return limited;

  let supabaseAdmin;

  try {
    supabaseAdmin = getServerSupabaseClient({ useServiceRole: true });
  } catch {
    console.error('[temple/bot] Supabase is not configured');
    return json({ ok: false, error: 'Entrance is unavailable.' }, 503);
  }

  const prepared = await prepareTelegramBrowserEntry(supabaseAdmin, {
    telegramId,
    username: typeof from.username === 'string' ? from.username : null,
    firstName: typeof from.first_name === 'string' ? from.first_name : null,
  });

  if (!prepared.ok) {
    console.error('[temple/bot] Entrance could not be prepared:', prepared.reason);
    return json({ ok: false, error: 'Entrance is unavailable.' }, 503);
  }

  const link = `${siteUrl(request)}/tg/enter#${prepared.token}`;
  const sent = await sendTelegramMessage({
    token,
    chatId: String(chat.id),
    text: 'Your one-time Temple entrance is ready. It expires in 24 hours and can be used once.',
    buttonUrl: link,
  });

  if (!sent) {
    return json({ ok: false, error: 'Telegram reply failed.' }, 502);
  }

  return json({ ok: true, expiresAt: prepared.expiresAt });
}
