/**
 * Build a Telegram Mini App deep link for a first-party Flow route.
 *
 * The bot username is deployment configuration, never guessed from a channel
 * name. When it is absent (or the path is not on the Mini App allowlist) the
 * caller keeps the canonical web URL, so publishing still works.
 */

import { buildTelegramStartParam } from './miniAppRoutes';

const BOT_USERNAME = /^[a-z][a-z0-9_]{3,31}$/i;
const APP_SHORT_NAME = /^[a-z][a-z0-9_]{0,63}$/i;

type MiniAppEnv = {
  TELEGRAM_MINI_APP_BOT_USERNAME?: string;
  NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?: string;
};

export function telegramMiniAppBotUsername(
  env: MiniAppEnv = process.env as MiniAppEnv
): string | null {
  const raw = env.TELEGRAM_MINI_APP_BOT_USERNAME || env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || '';
  const username = raw.trim().replace(/^@/, '');

  return BOT_USERNAME.test(username) ? username : null;
}

export function buildTelegramMiniAppUrl(
  path: string,
  botUsername: string | null | undefined = telegramMiniAppBotUsername()
): string | null {
  const username = (botUsername ?? '').trim().replace(/^@/, '');

  if (!BOT_USERNAME.test(username)) return null;

  const startParam = buildTelegramStartParam(path);
  if (!startParam) return null;

  return `https://t.me/${username}?startapp=${encodeURIComponent(startParam)}`;
}

/**
 * Build a Telegram direct Mini App link for a BotFather short name.
 *
 * `https://t.me/<bot>/<short-name>` opens the named Mini App directly instead
 * of the bot chat. The `startapp` parameter is kept as well so the in-app
 * allowlist still resolves the exact first-party route even if the named app's
 * configured URL is a different entry page.
 *
 * Returns `null` for an invalid bot username, short name or path so callers
 * keep their canonical fallback instead of publishing a broken link.
 */
export function buildTelegramMiniAppDirectUrl(
  path: string,
  botUsername: string | null | undefined = telegramMiniAppBotUsername(),
  appShortName: string = ''
): string | null {
  const username = (botUsername ?? '').trim().replace(/^@/, '');
  const shortName = appShortName.trim().replace(/^\/+|\/+$/g, '');

  if (!BOT_USERNAME.test(username)) return null;
  if (!APP_SHORT_NAME.test(shortName)) return null;

  const startParam = buildTelegramStartParam(path);
  if (!startParam) return null;

  return `https://t.me/${username}/${shortName}?startapp=${encodeURIComponent(startParam)}`;
}
