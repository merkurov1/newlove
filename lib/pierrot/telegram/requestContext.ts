import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-webhook-request state shared by the bot handlers.
 *
 * AsyncLocalStorage keeps concurrent Telegram updates isolated even when the
 * serverless instance handles more than one request. Nothing here is global:
 * a delivery in one update can never suppress a retry of another update.
 */

export type TelegramRequestContext = {
  /** The webhook request carried a valid secret token (or no secret is configured). */
  ownerVerified: boolean;
  /** At least one user-visible Telegram message has been accepted by the API. */
  delivered: boolean;
  /**
   * Called once, after the first confirmed delivery. The webhook uses it to mark
   * the update completed immediately, so a crash after sending can never cause
   * a retried update to send the same answer again.
   */
  onFirstDelivery?: () => Promise<void>;
};

const storage = new AsyncLocalStorage<TelegramRequestContext>();

export function runWithTelegramRequestContext<T>(
  context: TelegramRequestContext,
  task: () => Promise<T>
): Promise<T> {
  return storage.run(context, task);
}

export function currentTelegramRequestContext(): TelegramRequestContext | undefined {
  return storage.getStore();
}

/**
 * Fail closed only when a request context exists. Handlers always run inside a
 * request context; the fallback `true` keeps direct unit-level calls and the
 * documented opt-in behaviour for deployments without a webhook secret.
 */
export function isOwnerRequestVerified(): boolean {
  return storage.getStore()?.ownerVerified ?? true;
}

/**
 * Methods that produce a user-visible result. `sendChatAction` is deliberately
 * excluded: a typing indicator is not an answer.
 */
const DELIVERY_METHODS = new Set([
  'sendMessage',
  'sendPhoto',
  'sendDocument',
  'sendVideo',
  'sendAudio',
  'sendVoice',
  'sendAnimation',
  'sendSticker',
  'sendMediaGroup',
  'sendLocation',
  'sendVenue',
  'sendContact',
  'sendPoll',
  'sendDice',
  'sendRichMessage',
  'answerInlineQuery',
  'answerGuestQuery',
  'answerCallbackQuery',
  'editMessageText',
  'editMessageCaption',
  'editMessageMedia',
  'editMessageReplyMarkup',
  'forwardMessage',
  'copyMessage',
]);

export function isTelegramDeliveryMethod(method: string): boolean {
  return DELIVERY_METHODS.has(method);
}

/**
 * Record one confirmed Telegram delivery. Idempotent and safe to call from
 * parallel sends: only the first call runs `onFirstDelivery`.
 */
export async function markTelegramDelivery(): Promise<void> {
  const context = storage.getStore();
  if (!context || context.delivered) return;

  context.delivered = true;

  if (!context.onFirstDelivery) return;

  try {
    await context.onFirstDelivery();
  } catch {
    // Persisting the delivery marker must never break the reply that already
    // reached the user.
  }
}
