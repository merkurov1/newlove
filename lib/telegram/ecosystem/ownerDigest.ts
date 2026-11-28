/**
 * Owner-only delivery for the dry-run digest.
 *
 * The recipient is resolved on the server from the owner environment. Nothing
 * from a request body, callback data or channel registry may select the
 * recipient. The injected sender exists so this contract is testable without a
 * network call.
 */

export type OwnerDigestSendResult = {
  messageId?: number;
  chatId?: number;
} | null;

export type OwnerDigestSender = (chatId: number, text: string) => Promise<OwnerDigestSendResult>;

export type OwnerDigestDelivery =
  | { ok: true; chatId: number; messageId: number | null }
  | { ok: false; reason: 'owner_not_configured' | 'empty_digest' | 'send_failed' };

export function normalizeOwnerChatId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }

  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;

  const parsed = Number(value.trim());

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function sendOwnerDigest(input: {
  ownerId: unknown;
  text: string;
  send: OwnerDigestSender;
}): Promise<OwnerDigestDelivery> {
  const ownerId = normalizeOwnerChatId(input.ownerId);

  if (ownerId === null) {
    return { ok: false, reason: 'owner_not_configured' };
  }

  if (typeof input.text !== 'string' || !input.text.trim()) {
    return { ok: false, reason: 'empty_digest' };
  }

  const result = await input.send(ownerId, input.text);

  if (!result) {
    return { ok: false, reason: 'send_failed' };
  }

  return {
    ok: true,
    chatId: ownerId,
    messageId:
      typeof result.messageId === 'number' && Number.isSafeInteger(result.messageId)
        ? result.messageId
        : null,
  };
}
