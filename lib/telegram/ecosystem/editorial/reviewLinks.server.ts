/**
 * Server-only link resolver for the owner review message.
 *
 * Instant View is attached only when an editorial item explicitly presents a
 * real article for reading and a valid server-side template hash exists.
 * Ordinary Flow publications (link/photo/note/video and any other non-article
 * resource) keep their canonical `merkurov.love/flow/...` URL. A Flow URL is
 * never enough on its own: the item type must be an explicit article marker.
 *
 * The rule is shared by all editorial formats, so a Flow Selection and a Daily
 * Summary cannot drift apart. The template hash is read from server
 * configuration and is never included in the typed content, the admin preview
 * or any log line.
 */

import { assertServerOnly } from '@/lib/serverOnly';
import { buildTelegramInstantViewUrl, type InstantViewEnv } from '@/lib/telegram/instantView';
import { shouldEnableInstantView } from './digestLinks';
import type { EditorialHrefContext } from './presentation';

assertServerOnly('lib/telegram/ecosystem/editorial/reviewLinks.server');

export function resolveEditorialReviewHref(
  url: string,
  context?: EditorialHrefContext,
  env: InstantViewEnv = process.env as InstantViewEnv
): string {
  if (!context || !shouldEnableInstantView(url, context)) return url;

  return buildTelegramInstantViewUrl(url, env) ?? url;
}
