import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/surfaces');

import { createHash } from 'node:crypto';
import {
  buildInlineAnswer,
  inlineResultsForTelegram,
  isInlineQueryReady,
  normalizeInlineQuery,
  textOnlyInlineAnswer,
  type InlineAnswer,
} from './inline';
import {
  answerGuestQuery,
  answerInlineQuery,
  sanitizeTelegramDescription,
  TelegramApiError,
  isInlineQueryExpired,
  isRichContentRejected,
} from './botApi';
import {
  inlineCacheKey,
  readInlineCache,
  requestTelegramAssistantReply,
  writeInlineCache,
  type InlineCacheEntry,
} from './gateway';
import { readGuestMessage, readInlineQuery, type TelegramAssistantContext } from './context';
import { answerOwnerMediaQuestion, isOwnerTelegramUser } from './ownerMedia';
import { isMediaCatalogQuestion } from '@/lib/pierrot/mediaCatalogIntent';
import { buildTelegramRichReply } from './richReply';

export type TelegramSurfaceDependencies = {
  siteUrl: string;
  internalSecret?: string;
  botUsername?: string | null;
  botId?: number | null;
  fetchImpl?: typeof fetch;
};

export type TelegramSurfaceResult = {
  handled: boolean;
  kind: 'inline' | 'guest' | 'none';
  outcome: 'answered' | 'rejected' | 'failed' | 'skipped';
  correlationId?: string;
  durationMs?: number;
  safeError?: string;
};

/**
 * Inline query ids expire on Telegram's side. The backend wait plus delivery
 * must fit inside that window, otherwise both the rich attempt and the text
 * fallback fail with telegram_400 even though the answer was ready.
 *
 * 6s backend + 3s delivery leaves room for the webhook hop and still stays
 * well below the old 12s backend wait that regularly outlived the query id.
 */
export const INLINE_BACKEND_TIMEOUT_MS = 6_000;
export const INLINE_DELIVERY_TIMEOUT_MS = 3_000;
/**
 * Hard cap for one inline update, measured from the moment the handler starts.
 * It guarantees that a slow backend cannot consume the entire query lifetime
 * and leave no time for answerInlineQuery (or for its text fallback).
 */
export const INLINE_TOTAL_BUDGET_MS = 9_000;
/** Time kept back for the answerInlineQuery request itself. */
export const INLINE_DELIVERY_RESERVE_MS = 2_500;

const inlineCache = new Map<string, InlineCacheEntry>();

type InlinePayloadKind = 'rich_message' | 'text';

function stableId(prefix: string, value: string): string {
  return `${prefix}_${createHash('sha256').update(value).digest('hex').slice(0, 40)}`;
}

function safeErrorCode(error: unknown): string {
  if (error instanceof TelegramApiError) {
    return error.info.errorCode ? `telegram_${error.info.errorCode}` : 'telegram_unreachable';
  }
  if (error instanceof Error && /^[A-Za-z0-9_.:-]{1,80}$/.test(error.name)) return error.name;
  return 'surface_failed';
}

function safeErrorDescription(error: unknown): string | null {
  if (error instanceof TelegramApiError) {
    return sanitizeTelegramDescription(error.info.description);
  }
  return null;
}

function inlinePayloadKind(answer: InlineAnswer): InlinePayloadKind {
  return answer.results.some((result) => result.input_message_content.type === 'rich_message')
    ? 'rich_message'
    : 'text';
}

type SurfaceDiagnostics = {
  payloadKind?: InlinePayloadKind | null;
  fallback?: boolean;
  backendDurationMs?: number | null;
  deliveryDurationMs?: number | null;
  queryExpired?: boolean;
  richRejectionCode?: string | null;
  richRejectionDescription?: string | null;
};

function logSurface(
  input: {
    correlationId: string;
    kind: 'inline' | 'guest';
    stage: string;
    outcome: 'success' | 'failure';
    durationMs: number;
    errorCode?: string | null;
    errorDescription?: string | null;
  } & SurfaceDiagnostics
): void {
  // Structured, content-free diagnostics. Never log the query, answer, sender
  // id, chat id or inline query id.
  console.info(
    `[Pierrot TG surface] ${JSON.stringify({
      correlationId: input.correlationId,
      kind: input.kind,
      stage: input.stage,
      outcome: input.outcome,
      durationMs: input.durationMs,
      errorCode: input.errorCode || null,
      errorDescription: input.errorDescription || null,
      payloadKind: input.payloadKind || null,
      fallback: Boolean(input.fallback),
      backendDurationMs: input.backendDurationMs ?? null,
      deliveryDurationMs: input.deliveryDurationMs ?? null,
      queryExpired: Boolean(input.queryExpired),
      richRejectionCode: input.richRejectionCode || null,
      richRejectionDescription: input.richRejectionDescription || null,
    })}`
  );
}

function inlineCorrelationId(inlineQueryId: string): string {
  return `tgq_${createHash('sha256').update(inlineQueryId).digest('hex').slice(0, 32)}`;
}

function richHtmlFor(answer: { reply: string; rich?: unknown }): string | null {
  const rich = buildTelegramRichReply({ reply: answer.reply, response: answer.rich });
  return rich.chunks[0]?.html || null;
}

export async function handleInlineQueryUpdate(
  update: unknown,
  input: TelegramSurfaceDependencies & { webhookAuthentic: boolean }
): Promise<TelegramSurfaceResult> {
  const query = readInlineQuery(update);
  if (!query || !query.senderId) {
    return { handled: false, kind: 'none', outcome: 'skipped' };
  }

  const startedAt = Date.now();
  const deadlineAt = startedAt + INLINE_TOTAL_BUDGET_MS;
  const remainingMs = (): number => Math.max(0, deadlineAt - Date.now());
  const deliveryTimeoutMs = (): number =>
    Math.max(500, Math.min(INLINE_DELIVERY_TIMEOUT_MS, remainingMs() - 50));
  const correlationId = inlineCorrelationId(query.inlineQueryId);
  const ownerVerified = input.webhookAuthentic && isOwnerTelegramUser(query.senderId);
  const normalized = normalizeInlineQuery(query.query);

  let payloadKind: InlinePayloadKind | null = null;
  let fallbackUsed = false;
  let backendDurationMs: number | null = null;
  let deliveryDurationMs: number | null = null;
  let queryExpired = false;
  let richRejectionCode: string | null = null;
  let richRejectionDescription: string | null = null;

  const diagnostics = (): SurfaceDiagnostics => ({
    payloadKind,
    fallback: fallbackUsed,
    backendDurationMs,
    deliveryDurationMs,
    queryExpired,
    richRejectionCode,
    richRejectionDescription,
  });

  const deliver = async (answer: InlineAnswer): Promise<void> =>
    answerInlineQuery({
      inlineQueryId: query.inlineQueryId,
      results: inlineResultsForTelegram(answer),
      cacheTime: answer.cache_time,
      isPersonal: answer.is_personal,
      button: answer.button as unknown as Record<string, unknown> | undefined,
      timeoutMs: deliveryTimeoutMs(),
      fetchImpl: input.fetchImpl,
    });

  const send = async (answer: InlineAnswer): Promise<void> => {
    payloadKind = inlinePayloadKind(answer);
    const deliveryStartedAt = Date.now();

    try {
      await deliver(answer);
    } catch (error) {
      if (
        payloadKind === 'rich_message' &&
        isRichContentRejected(error) &&
        !isInlineQueryExpired(error)
      ) {
        // Nothing was sent: an answerInlineQuery 400 is atomic. Retry once with
        // the same answer as text so clients rejecting rich messages still get
        // the full content and the original question.
        richRejectionCode = safeErrorCode(error);
        richRejectionDescription = safeErrorDescription(error);
        fallbackUsed = true;
        const fallback = textOnlyInlineAnswer(answer);
        payloadKind = inlinePayloadKind(fallback);
        await deliver(fallback);
        return;
      }
      throw error;
    } finally {
      deliveryDurationMs = (deliveryDurationMs ?? 0) + (Date.now() - deliveryStartedAt);
    }
  };

  try {
    if (!isInlineQueryReady(normalized)) {
      await send(buildInlineAnswer({ query: normalized, reply: '' }));
      logSurface({
        correlationId,
        kind: 'inline',
        stage: 'empty_query',
        outcome: 'success',
        durationMs: Date.now() - startedAt,
        ...diagnostics(),
      });
      return { handled: true, kind: 'inline', outcome: 'answered', correlationId };
    }

    const cacheKey = inlineCacheKey({
      senderId: query.senderId,
      query: normalized,
      scopeKey: 'inline',
      owner: ownerVerified,
    });
    const cached = readInlineCache(inlineCache, cacheKey) as
      | { reply: string; richHtml: string | null; title?: string; description?: string }
      | null;

    if (cached) {
      await send(
        buildInlineAnswer({
          query: normalized,
          sourceText: query.sourceText,
          reply: cached.reply,
          richHtml: cached.richHtml,
          title: cached.title,
          description: cached.description,
        })
      );
      logSurface({
        correlationId,
        kind: 'inline',
        stage: 'cache_hit',
        outcome: 'success',
        durationMs: Date.now() - startedAt,
        ...diagnostics(),
      });
      return { handled: true, kind: 'inline', outcome: 'answered', correlationId };
    }

    if (ownerVerified) {
      const media = await answerOwnerMediaQuestion({
        ownerVerified,
        query: normalized,
        language: /[\u0400-\u04FF]/.test(normalized) ? 'ru' : 'en',
      });

      if (media) {
        const richHtml = richHtmlFor(media);
        const answer = buildInlineAnswer({
          query: normalized,
          sourceText: query.sourceText,
          reply: media.reply,
          richHtml,
          title: 'Media Archive',
          description: `Owner result · ${media.kind}`,
        });
        await send(answer);
        writeInlineCache(
          inlineCache,
          cacheKey,
          { reply: media.reply, richHtml, title: 'Media Archive', description: `Owner result · ${media.kind}` },
          20_000
        );
        logSurface({
          correlationId,
          kind: 'inline',
          stage: 'owner_media',
          outcome: 'success',
          durationMs: Date.now() - startedAt,
          ...diagnostics(),
        });
        return { handled: true, kind: 'inline', outcome: 'answered', correlationId };
      }
    }

    if (!ownerVerified && isMediaCatalogQuestion(normalized)) {
      await send(
        buildInlineAnswer({
          query: normalized,
          reply: '',
          ownerOnlyNotice: true,
        })
      );
      logSurface({
        correlationId,
        kind: 'inline',
        stage: 'owner_required',
        outcome: 'success',
        durationMs: Date.now() - startedAt,
        ...diagnostics(),
      });
      return { handled: true, kind: 'inline', outcome: 'answered', correlationId };
    }

    let assistant: Awaited<ReturnType<typeof requestTelegramAssistantReply>>;

    const backendBudgetMs = remainingMs() - INLINE_DELIVERY_RESERVE_MS;
    if (backendBudgetMs < 1_000) {
      // The query id is about to expire. Calling the backend now would only
      // spend the remaining window and guarantee a telegram_400 on delivery.
      logSurface({
        correlationId,
        kind: 'inline',
        stage: 'deadline',
        outcome: 'failure',
        durationMs: Date.now() - startedAt,
        errorCode: 'inline_deadline_exceeded',
        ...diagnostics(),
      });
      await send(buildInlineAnswer({ query: normalized, reply: '', error: true }));
      return { handled: true, kind: 'inline', outcome: 'failed', correlationId };
    }

    const backendStartedAt = Date.now();

    try {
      assistant = await requestTelegramAssistantReply({
        siteUrl: input.siteUrl,
        internalSecret: input.internalSecret,
        senderId: query.senderId,
        chatId: query.senderId,
        chatType:
          query.chatType === 'sender' ? 'private' : query.chatType || 'private',
        scopeKey: 'inline',
        text: normalized,
        messageId: stableId('tgi', `${query.senderId}:${normalized}`),
        contextPrompt: null,
        groupContext: false,
        correlationId,
        // Inline query ids expire. A bounded backend wait keeps enough time to
        // deliver a result (or a usable error) inside Telegram's window, even
        // after cache/media checks and the webhook hop.
        timeoutMs: Math.min(INLINE_BACKEND_TIMEOUT_MS, backendBudgetMs),
        fetchImpl: input.fetchImpl,
      });
      backendDurationMs = Date.now() - backendStartedAt;
    } catch (error) {
      backendDurationMs = Date.now() - backendStartedAt;
      logSurface({
        correlationId,
        kind: 'inline',
        stage: 'backend',
        outcome: 'failure',
        durationMs: Date.now() - startedAt,
        errorCode: safeErrorCode(error),
        errorDescription: safeErrorDescription(error),
        ...diagnostics(),
      });
      await send(buildInlineAnswer({ query: normalized, reply: '', error: true }));
      return { handled: true, kind: 'inline', outcome: 'failed', correlationId };
    }

    const richHtml = richHtmlFor(assistant);
    const title = /[\u0400-\u04FF]/.test(assistant.reply) ? 'Пьеро' : 'Pierrot';
    const description = assistant.reply.replace(/\s+/g, ' ').slice(0, 150);
    const answer = buildInlineAnswer({
      query: normalized,
      sourceText: query.sourceText,
      reply: assistant.reply,
      richHtml,
      title,
      description,
    });

    await send(answer);
    writeInlineCache(
      inlineCache,
      cacheKey,
      { reply: assistant.reply, richHtml, title, description },
      30_000
    );

    logSurface({
      correlationId,
      kind: 'inline',
      stage: 'completed',
      outcome: 'success',
      durationMs: Date.now() - startedAt,
      ...diagnostics(),
    });
    return { handled: true, kind: 'inline', outcome: 'answered', correlationId };
  } catch (error) {
    queryExpired = isInlineQueryExpired(error);
    logSurface({
      correlationId,
      kind: 'inline',
      stage: 'delivery',
      outcome: 'failure',
      durationMs: Date.now() - startedAt,
      errorCode: safeErrorCode(error),
      errorDescription: safeErrorDescription(error),
      ...diagnostics(),
    });
    return { handled: true, kind: 'inline', outcome: 'failed', correlationId };
  }
}

function guestArticle(input: {
  reply: string;
  richHtml: string | null;
  id: string;
  title?: string;
  description?: string;
}): Record<string, unknown> {
  const plain = input.reply.replace(/\s+/g, ' ').trim().slice(0, 4096);
  const html = input.richHtml && input.richHtml.length <= 30_000 ? input.richHtml : null;

  return {
    type: 'article',
    id: input.id.slice(0, 64),
    title: (input.title || 'Pierrot').slice(0, 64),
    description: (input.description || plain).slice(0, 160),
    input_message_content: html
      ? { type: 'rich_message', rich_message: { html } }
      : { type: 'text', message_text: plain, parse_mode: 'HTML' },
  };
}

export async function handleGuestMessageUpdate(
  update: unknown,
  input: TelegramSurfaceDependencies & { webhookAuthentic: boolean }
): Promise<TelegramSurfaceResult> {
  const guest = readGuestMessage(update, input.botUsername, input.botId);
  if (!guest || guest.context.fromBot) return { handled: false, kind: 'none', outcome: 'skipped' };

  const startedAt = Date.now();
  const correlationId = `tgg_${createHash('sha256')
    .update(guest.guestQueryId)
    .digest('hex')
    .slice(0, 32)}`;
  const senderId = guest.context.senderId;
  const ownerVerified = input.webhookAuthentic && isOwnerTelegramUser(senderId);
  const prompt = guest.context.prompt;
  const contextualPrompt = buildGuestContext(guest.context);

  const answer = async (article: Record<string, unknown>): Promise<boolean> => {
    try {
      await answerGuestQuery({
        guestQueryId: guest.guestQueryId,
        result: article,
        fetchImpl: input.fetchImpl,
      });
      return true;
    } catch (error) {
      if (isRichContentRejected(error) && article.input_message_content) {
        const content = article.input_message_content as Record<string, unknown>;
        if (content.type === 'rich_message') {
          const text = String(prompt || 'Pierrot').slice(0, 4_000);
          return answer(
            guestArticle({
              reply: text,
              richHtml: null,
              id: String(article.id || 'guest').slice(0, 64),
              title: 'Pierrot',
              description: 'Open the private chat to continue.',
            })
          );
        }
      }
      throw error;
    }
  };

  try {
    if (!prompt) {
      await answer(
        guestArticle({
          reply: 'Ask Pierrot a question. I can answer using only the message you reference.',
          richHtml: null,
          id: stableId('tgg', guest.guestQueryId),
          title: 'Ask Pierrot',
          description: 'Mention the bot with a question or reply to a message.',
        })
      );
      return { handled: true, kind: 'guest', outcome: 'answered', correlationId };
    }

    if (ownerVerified) {
      const media = await answerOwnerMediaQuestion({
        ownerVerified,
        query: prompt,
        language: /[\u0400-\u04FF]/.test(prompt) ? 'ru' : 'en',
      });

      if (media) {
        await answer(
          guestArticle({
            reply: media.reply,
            richHtml: richHtmlFor(media),
            id: stableId('tggm', `${guest.guestQueryId}:${media.kind}`),
            title: 'Media Archive',
            description: `Owner result · ${media.kind}`,
          })
        );
        logSurface({
          correlationId,
          kind: 'guest',
          stage: 'owner_media',
          outcome: 'success',
          durationMs: Date.now() - startedAt,
        });
        return { handled: true, kind: 'guest', outcome: 'answered', correlationId };
      }
    }

    if (!senderId) {
      await answer(
        guestArticle({
          reply: 'Open the private chat with Pierrot to continue.',
          richHtml: null,
          id: stableId('tggn', guest.guestQueryId),
          title: 'Open the private chat',
          description: 'A Telegram sender is required.',
        })
      );
      return { handled: true, kind: 'guest', outcome: 'answered', correlationId };
    }

    if (!ownerVerified && isMediaCatalogQuestion(prompt)) {
      await answer(
        guestArticle({
          reply:
            'This archive is available only after owner verification in the private chat with Pierrot.',
          richHtml: null,
          id: stableId('tggo', guest.guestQueryId),
          title: 'Owner archive',
          description: 'Open the private chat to continue.',
        })
      );
      return { handled: true, kind: 'guest', outcome: 'answered', correlationId };
    }

    let assistant: Awaited<ReturnType<typeof requestTelegramAssistantReply>>;

    try {
      assistant = await requestTelegramAssistantReply({
        siteUrl: input.siteUrl,
        internalSecret: input.internalSecret,
        senderId,
        chatId: guest.context.chatId || senderId,
        chatType: String(guest.message.chat?.type || 'group'),
        scopeKey: guest.context.scopeKey,
        text: prompt,
        messageId: stableId('tggu', `${guest.guestQueryId}:${senderId}`),
        contextPrompt: contextualPrompt,
        groupContext: true,
        correlationId,
        timeoutMs: 50_000,
        fetchImpl: input.fetchImpl,
      });
    } catch (error) {
      logSurface({
        correlationId,
        kind: 'guest',
        stage: 'backend',
        outcome: 'failure',
        durationMs: Date.now() - startedAt,
        errorCode: safeErrorCode(error),
      });
      await answer(
        guestArticle({
          reply: 'The request could not be completed. Open the private chat to retry.',
          richHtml: null,
          id: stableId('tgge', guest.guestQueryId),
          title: 'Open the private chat',
          description: 'Pierrot could not answer in this context.',
        })
      ).catch(() => false);
      return { handled: true, kind: 'guest', outcome: 'failed', correlationId };
    }

    await answer(
      guestArticle({
        reply: assistant.reply,
        richHtml: richHtmlFor(assistant),
        id: stableId('tgga', `${guest.guestQueryId}:${assistant.reply.slice(0, 120)}`),
        title: /[\u0400-\u04FF]/.test(assistant.reply) ? 'Пьеро' : 'Pierrot',
        description: assistant.reply.replace(/\s+/g, ' ').slice(0, 150),
      })
    );

    logSurface({
      correlationId,
      kind: 'guest',
      stage: 'completed',
      outcome: 'success',
      durationMs: Date.now() - startedAt,
    });
    return { handled: true, kind: 'guest', outcome: 'answered', correlationId };
  } catch (error) {
    logSurface({
      correlationId,
      kind: 'guest',
      stage: 'delivery',
      outcome: 'failure',
      durationMs: Date.now() - startedAt,
      errorCode: safeErrorCode(error),
    });
    return { handled: true, kind: 'guest', outcome: 'failed', correlationId };
  }
}

function buildGuestContext(context: TelegramAssistantContext): string | null {
  if (!context.replyToText && !context.quoteText) return null;
  return [
    'TELEGRAM_REPLY_CONTEXT',
    'This is the only context supplied by Telegram for the guest request. Do not claim to know other chat messages.',
    context.replyToSender ? `AUTHOR: ${context.replyToSender}` : null,
    'MESSAGE:',
    context.replyToText || context.quoteText,
  ]
    .filter(Boolean)
    .join('\n');
}
