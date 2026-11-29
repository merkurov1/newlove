/**
 * Server-only link resolver for the owner review message.
 *
 * A canonical public Flow item is wrapped in the existing Telegram Instant View
 * URL builder. Everything else keeps its canonical URL. The template hash is
 * read from server configuration and is never included in the typed content,
 * the admin preview or any log line.
 */

import { assertServerOnly } from '@/lib/serverOnly';
import { buildTelegramInstantViewUrl, type InstantViewEnv } from '@/lib/telegram/instantView';

assertServerOnly('lib/telegram/ecosystem/editorial/reviewLinks.server');

export function resolveEditorialReviewHref(
  url: string,
  env: InstantViewEnv = process.env as InstantViewEnv
): string {
  return buildTelegramInstantViewUrl(url, env) ?? url;
}
