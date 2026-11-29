import { assertServerOnly } from '@/lib/serverOnly';
import { buildTelegramMiniAppDirectUrl } from '@/lib/telegram/miniAppLinks';
import { normalizeVigilHeartTotal } from '@/lib/vigil/liveTotal';

assertServerOnly('lib/vigil/channelPost');

const DEFAULT_TEMPLE_CHANNEL_ID = '@heartandangel';
const DEFAULT_TEMPLE_BOT_USERNAME = 'Love_Temple_bot';
const DEFAULT_TEMPLE_APP_SHORT_NAME = 'temple';
const REQUEST_TIMEOUT_MS = 8_000;

export const VIGIL_CHANNEL_MESSAGE = 'Зажгли ещё одно сердечко. ❤️';
export const VIGIL_CHANNEL_TOTAL_PREFIX = 'Всего сейчас — ';
export const VIGIL_CHANNEL_LINK_LABEL = 'Открыть храм';
export const VIGIL_CHANNEL_BOT_USERNAME = DEFAULT_TEMPLE_BOT_USERNAME;
export const VIGIL_CHANNEL_APP_SHORT_NAME = DEFAULT_TEMPLE_APP_SHORT_NAME;

/**
 * The channel link must open the Temple screen inside the Telegram Mini App,
 * not the bot chat.
 *
 * The direct-link format is the intended one. The public
 * `https://t.me/Love_Temple_bot/temple` page does **not** prove that `temple`
 * is a registered BotFather short name: it renders the same generic
 * `Open App` / `tg://resolve?...&appname=<segment>` action for any segment,
 * including a bogus one. The actual short name, enabled state and mobile
 * launch must be confirmed in BotFather and with a real Telegram client.
 * See `docs/TEMPLE_MINI_APP_LINK_BLOCKER_2026-11-29.md`.
 *
 * The `startapp=temple` parameter is kept so the shared allowlist in
 * `lib/telegram/miniAppRoutes.ts` resolves `/temple` inside the app once it
 * launches.
 */
export const VIGIL_CHANNEL_DESTINATION = `https://t.me/${DEFAULT_TEMPLE_BOT_USERNAME}/${DEFAULT_TEMPLE_APP_SHORT_NAME}?startapp=${DEFAULT_TEMPLE_APP_SHORT_NAME}`;

export type VigilChannelPostResult =
  | { ok: true; messageId: number; chatId: number }
  | { ok: false; reason: 'not_configured' | 'request_failed' };

type TelegramSendResponse = {
  ok?: boolean;
  description?: unknown;
  result?: {
    message_id?: unknown;
    chat?: { id?: unknown };
  };
};

export type VigilChannelPostDeps = {
  fetch?: typeof fetch;
  token?: string;
  channelId?: string;
  siteUrl?: string;
  timeoutMs?: number;
  /** Authoritative live heart total read by the outbox immediately before send. */
  total: number;
};

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function readTempleBotToken(): string {
  return (process.env.TEMPLE_BOT_TOKEN || '').trim();
}

function readTempleChannelId(): string {
  return (
    process.env.TEMPLE_CHANNEL_ID ||
    process.env.HEART_AND_ANGEL_CHANNEL_ID ||
    DEFAULT_TEMPLE_CHANNEL_ID
  ).trim();
}

function templeBotUsername(): string {
  return (
    process.env.TEMPLE_BOT_USERNAME ||
    process.env.TELEGRAM_TEMPLE_BOT_USERNAME ||
    DEFAULT_TEMPLE_BOT_USERNAME
  ).trim();
}

/** Exact channel copy: one fixed line plus the current authoritative total. */
export function buildVigilChannelMessage(total: number): string {
  const normalized = normalizeVigilHeartTotal(total);

  if (normalized === null) {
    throw new Error('A finite authoritative heart total is required.');
  }

  return `${VIGIL_CHANNEL_MESSAGE}\n${VIGIL_CHANNEL_TOTAL_PREFIX}${normalized}`;
}

export function getVigilChannelDestination(_siteUrl?: string): string {
  // The builder validates the bot username, the BotFather short name and the
  // allowlisted `/temple` route. Only an accepted direct Mini App link is used;
  // otherwise the fixed documented bot + app route remains the destination.
  return (
    buildTelegramMiniAppDirectUrl('/temple', templeBotUsername(), VIGIL_CHANNEL_APP_SHORT_NAME) ??
    VIGIL_CHANNEL_DESTINATION
  );
}

export function buildVigilChannelPost(total: number, _siteUrl?: string): string {
  const destination = getVigilChannelDestination();

  return [
    buildVigilChannelMessage(total),
    '',
    `<a href="${escapeHtmlAttribute(destination)}">${VIGIL_CHANNEL_LINK_LABEL}</a>`,
  ].join('\n');
}

/**
 * Publishes exactly one anonymous post to the Heart & Angel channel through the
 * existing Temple bot. Identity, intention and supporter counts are never
 * accepted or included. A missing configuration or a Telegram failure must
 * never change the outcome of the Vigil itself.
 */
export async function publishVigilChannelPost(
  deps: VigilChannelPostDeps
): Promise<VigilChannelPostResult> {
  const token = deps.token ?? readTempleBotToken();
  const channelId = deps.channelId ?? readTempleChannelId();
  const total = normalizeVigilHeartTotal(deps.total);

  if (!token || !channelId) {
    console.warn('[vigil] Channel post skipped: Temple bot token or channel is not configured.');
    return { ok: false, reason: 'not_configured' };
  }

  if (total === null) {
    console.warn('[vigil] Channel post skipped: no authoritative heart total.');
    return { ok: false, reason: 'request_failed' };
  }

  const fetcher = deps.fetch ?? fetch;

  try {
    const response = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: channelId,
        text: buildVigilChannelPost(total, deps.siteUrl),
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });

    const result = (await response.json().catch(() => null)) as TelegramSendResponse | null;

    if (!response.ok || result?.ok !== true || !result.result) {
      console.warn('[vigil] Channel post failed:', {
        status: response.status,
        description: result?.description ?? 'Unknown Telegram API error',
      });
      return { ok: false, reason: 'request_failed' };
    }

    return {
      ok: true,
      messageId: Number(result.result.message_id),
      chatId: Number(result.result.chat?.id ?? 0),
    };
  } catch {
    // Never log the request URL: it contains the bot token.
    console.warn('[vigil] Channel post failed: request error');
    return { ok: false, reason: 'request_failed' };
  }
}
