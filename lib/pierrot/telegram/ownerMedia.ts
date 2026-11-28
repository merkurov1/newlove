import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/ownerMedia');

import { answerMediaArchiveQuestion } from '@/lib/pierrot/mediaAnswer';
import { isMediaCatalogQuestion } from '@/lib/pierrot/mediaCatalogIntent';

/**
 * Owner-only Media Archive access for new Telegram entry points (inline and
 * guest). The caller must have verified the sender against the Telegram owner
 * allowlist on the server and must have verified webhook authenticity. This
 * module never trusts message text or client-supplied flags.
 */

export function ownerTelegramIds(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const ids = new Set<string>();

  for (const candidate of [env.PIERROT_OWNER_TELEGRAM_ID, env.MY_TELEGRAM_ID]) {
    const value = String(candidate || '').trim();
    if (/^\d+$/.test(value)) ids.add(value);
  }

  for (const value of String(env.TELEGRAM_ALLOWED_USER_IDS || '').split(',')) {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) ids.add(trimmed);
  }

  return ids;
}

export function isOwnerTelegramUser(
  userId: number | string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const value = String(userId ?? '').trim();
  if (!/^\d+$/.test(value)) return false;
  return ownerTelegramIds(env).has(value);
}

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
