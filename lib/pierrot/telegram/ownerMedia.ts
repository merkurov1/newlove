import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/ownerMedia');

import { answerMediaArchiveQuestion } from '@/lib/pierrot/mediaAnswer';
import { isMediaCatalogQuestion } from '@/lib/pierrot/mediaCatalogIntent';
import { isOwnerTelegramUser, ownerTelegramIds } from './owner';

/**
 * Owner-only Media Archive access for new Telegram entry points (inline and
 * guest). The caller must have verified the sender against the Telegram owner
 * allowlist on the server and must have verified webhook authenticity. This
 * module never trusts message text or client-supplied flags.
 *
 * The id resolution lives in `./owner` so the webhook, human presence,
 * notifications and this surface share one owner model.
 */

export { isOwnerTelegramUser, ownerTelegramIds };

export type OwnerMediaAnswer = {
  reply: string;
  kind: string;
  recordIds: string[];
};

export async function answerOwnerMediaQuestion(input: {
  ownerVerified: boolean;
  query: string;
  language?: 'ru' | 'en';
}): Promise<OwnerMediaAnswer | null> {
  if (!input.ownerVerified) return null;

  const query = String(input.query || '').trim();
  if (!query || query.length > 512) return null;
  if (!isMediaCatalogQuestion(query)) return null;

  const result = await answerMediaArchiveQuestion(query, input.language || 'ru');
  if (!result) return null;

  return {
    reply: result.text,
    kind: result.kind,
    recordIds: result.structured.recordIds.slice(0, 50),
  };
}
