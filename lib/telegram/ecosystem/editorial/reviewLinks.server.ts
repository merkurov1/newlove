/**
 * Server-only link resolver for the owner review message.
 *
 * The daily digest has a stricter rule than other editorial formats: Instant
 * View is only attached when the item explicitly presents a real article for
 * reading. Ordinary links, bare URLs, link previews and non-article resources
 * keep their canonical URL. A canonical public Flow item is still wrapped by
 * the existing Telegram Instant View URL builder only when the digest rule
 * allows it. The template hash is read from server configuration and is never
 * included in the typed content, the admin preview or any log line.
 */

import { assertServerOnly } from '@/lib/serverOnly';
import { buildTelegramInstantViewUrl, type InstantViewEnv } from '@/lib/telegram/instantView';
import { shouldEnableDigestInstantView } from './digestLinks';
import type { EditorialHrefContext } from './presentation';

assertServerOnly('lib/telegram/ecosystem/editorial/reviewLinks.server');

export function resolveEditorialReviewHref(
  url: string,
  context?: EditorialHrefContext,
  env: InstantViewEnv = process.env as InstantViewEnv
): string {
  if (context?.format === 'daily_summary' && !shouldEnableDigestInstantView(url, context)) {
    return url;
  }

  return buildTelegramInstantViewUrl(url, env) ?? url;
}
