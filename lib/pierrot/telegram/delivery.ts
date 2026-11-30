import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/delivery');

import { GrammyError, type Context } from 'grammy';
import { toTelegramHtml } from '@/lib/telegram/format';
import {
  isRichMessageUnsupported,
  sendRichMessage,
  TelegramApiError,
} from './botApi';
import { buildTelegramRichReply } from './richReply';
import { markTelegramDelivery } from './requestContext';

export type TelegramDeliveryInput = {
  text: string;
  rich?: unknown;
  replyMarkup?: Record<string, unknown> | null;
  replyToMessageId?: number | null;
  messageThreadId?: number | null;
  question?: string;
  /** Disable Rich Messages for a specific delivery (compatibility test). */
  allowRich?: boolean;
  fetchImpl?: typeof fetch;
  /** Opaque request id; never a user, chat or message id. */
  correlationId?: string | null;
};

export type TelegramDeliveryResult = {
  deliveredChunks: number;
  richUsed: boolean;
  fallbackUsed: boolean;
};

export function splitTelegramText(value: string, maxChars = 4_000): string[] {
  const text = String(value || '').trim();
  if (!text) return [''];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > maxChars) {
    let cut = remaining.lastIndexOf('\n', maxChars);
    if (cut < maxChars * 0.5) cut = remaining.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.5) cut = maxChars;

    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks.length > 0 ? chunks : [''];
}

function richEnabled(): boolean {
  return process.env.TELEGRAM_RICH_MESSAGES !== '0';
}

async function sendLegacyChunks(
  ctx: Context,
  input: TelegramDeliveryInput,
  textPrefix: string
): Promise<number> {
  const chatId = ctx.chat?.id;
  if (!chatId) return 0;

  const chunks = splitTelegramText(input.text);
  let delivered = 0;

  for (const chunk of chunks) {
    try {
      await ctx.api.sendMessage(chatId, toTelegramHtml(chunk), {
        parse_mode: 'HTML',
        ...(input.messageThreadId ? { message_thread_id: input.messageThreadId } : {}),
        ...(input.replyToMessageId
          ? {
              reply_parameters: {
                message_id: input.replyToMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
        ...(input.replyMarkup && input.replyMarkup ? { reply_markup: input.replyMarkup as never } : {}),
      });
      delivered += 1;
      await markTelegramDelivery();
    } catch (error) {
      // A 400 means Telegram rejected the HTML and nothing was sent; a plain
      // retry is safe. Network/ambiguous failures must not trigger a second
      // reply because that is a real source of visible duplicates.
      if (error instanceof GrammyError && error.error_code === 400) {
        await ctx.api.sendMessage(chatId, `${textPrefix}${chunk}`, {
          ...(input.messageThreadId ? { message_thread_id: input.messageThreadId } : {}),
          ...(input.replyToMessageId
            ? {
                reply_parameters: {
                  message_id: input.replyToMessageId,
                  allow_sending_without_reply: true,
                },
              }
            : {}),
          ...(input.replyMarkup ? { reply_markup: input.replyMarkup as never } : {}),
        });
        delivered += 1;
        await markTelegramDelivery();
        continue;
      }
      throw error;
    }
  }

  return delivered;
}

/**
 * Deliver one assistant answer. Rich Messages are attempted first and fall
 * back to the established HTML/text path only when Telegram explicitly rejects
 * the method or payload (400/404). A network error is ambiguous and never
 * triggers a second send.
 */
export async function deliverTelegramReply(
  ctx: Context,
  input: TelegramDeliveryInput
): Promise<TelegramDeliveryResult> {
  const chatId = ctx.chat?.id;
  if (!chatId) return { deliveredChunks: 0, richUsed: false, fallbackUsed: false };

  const text = String(input.text || '').trim() || 'Silence.';
  const prefix = input.question ? `${input.question}\n\n` : '';
  const rich = buildTelegramRichReply({ reply: text, response: input.rich });
  const shouldTryRich =
    Boolean(input.allowRich !== false && richEnabled() && rich.chunks.length > 0 && !input.question);

  if (shouldTryRich) {
    let deliveredChunks = 0;

    try {
      for (const chunk of rich.chunks) {
        await sendRichMessage({
          chatId,
          html: chunk.html,
          messageThreadId: input.messageThreadId ?? ctx.message?.message_thread_id ?? null,
          replyToMessageId: input.replyToMessageId ?? null,
          replyMarkup: input.replyMarkup ?? undefined,
          fetchImpl: input.fetchImpl,
          correlationId: input.correlationId,
        });
        deliveredChunks += 1;
      }

      return { deliveredChunks, richUsed: true, fallbackUsed: false };
    } catch (error) {
      const unsupported =
        isRichMessageUnsupported(error) ||
        (error instanceof TelegramApiError && error.info.errorCode === 400);

      if (deliveredChunks > 0 || !unsupported) {
        // Either a partial answer already reached the user (do not duplicate),
        // or the outcome is ambiguous (network). Stop and report.
        if (deliveredChunks > 0) return { deliveredChunks, richUsed: true, fallbackUsed: false };
        throw error;
      }
      // Nothing was delivered: a 400/404 is atomic, so legacy delivery is safe.
    }
  }

  const deliveredChunks = await sendLegacyChunks(ctx, { ...input, text }, prefix);
  return {
    deliveredChunks,
    richUsed: false,
    fallbackUsed: shouldTryRich,
  };
}
