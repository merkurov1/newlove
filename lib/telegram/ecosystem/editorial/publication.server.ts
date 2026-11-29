/**
 * Server-side delivery for the Telegram Editorial pipeline.
 *
 * Two separate operations share the same exact payload:
 *   * a complete approve sends the channel-ready preview to the owner DM and
 *     stores its hash and rendered parts;
 *   * a separate owner callback sends those stored parts to the registry
 *     channel, claims one publication row, and records the Telegram message id.
 *
 * There is no scheduled or automatic publish path.
 */

import { assertServerOnly } from '@/lib/serverOnly';
import type { ChannelRegistry } from '@/lib/telegram/ecosystem/channels';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';

import { hashFingerprint } from './fingerprint';
import type { EditorialRenderOptions } from './presentation';
import {
  buildEditorialPublicationPlan,
  buildEditorialPublishKeyboard,
  buildEditorialSendOperations,
  editorialContentHash,
  normalizeEditorialMedia,
  resolveEditorialPublishTarget,
  type EditorialPublicationPlan,
  type EditorialSendOperation,
} from './publication';
import type { EditorialRepository } from './repository';
import { authorizeEditorialReviewer } from './review';
import type { EditorialDraft, EditorialPublication } from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/publication.server');

export type EditorialSendOperationResult =
  | { ok: true; messageId: number; chatId: number | string }
  | { ok: false; error: string };

export type EditorialTelegramSender = (input: {
  target: string | number;
  tokenEnvName: string;
  operation: EditorialSendOperation;
  replyMarkup?: unknown;
  timeoutMs?: number;
}) => Promise<EditorialSendOperationResult>;

type FetchLike = typeof fetch;

function safeTarget(value: string | number): string | number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value !== 0 ? value : null;
  }

  const trimmed = value.trim();

  if (/^-?\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);

    return Number.isSafeInteger(numeric) && numeric !== 0 ? numeric : null;
  }

  return /^@[a-z][a-z0-9_]{2,63}$/i.test(trimmed) ? trimmed : null;
}

function telegramError(value: unknown): string {
  if (!value || typeof value !== 'object') return 'telegram_error';

  const row = value as { description?: unknown; error_code?: unknown };
  const description =
    typeof row.description === 'string' && row.description.trim()
      ? row.description.trim().slice(0, 200)
      : 'telegram_error';

  return typeof row.error_code === 'number' ? `${row.error_code}: ${description}` : description;
}

/**
 * Real Bot API transport. The token is read from the registry-provided
 * environment-variable NAME only; the URL and token are never logged.
 */
export function createEditorialTelegramSender(
  env: NodeJS.ProcessEnv = process.env,
  fetcher: FetchLike = fetch
): EditorialTelegramSender {
  return async ({ target, tokenEnvName, operation, replyMarkup, timeoutMs }) => {
    const token = env[tokenEnvName];

    if (!token) return { ok: false, error: 'bot_token_missing' };

    const resolvedTarget = safeTarget(target);

    if (resolvedTarget === null) return { ok: false, error: 'invalid_channel_target' };

    const endpoint = operation.kind === 'photo' ? 'sendPhoto' : 'sendMessage';
    const payload: Record<string, unknown> = {
      chat_id: resolvedTarget,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    };

    if (operation.kind === 'photo') {
      payload.photo = operation.url;
      if (operation.caption) payload.caption = operation.caption.slice(0, 1024);
    } else {
      payload.text = operation.text.slice(0, 4096);
    }

    if (replyMarkup) payload.reply_markup = replyMarkup;

    try {
      const response = await fetcher(`https://api.telegram.org/bot${token}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs ?? 10_000),
      });

      const result = await response.json().catch(() => null);
      const messageId = Number(
        result && typeof result === 'object'
          ? (result as { result?: { message_id?: unknown } }).result?.message_id
          : NaN
      );

      if (
        !response.ok ||
        !result ||
        result.ok !== true ||
        !Number.isSafeInteger(messageId) ||
        messageId <= 0
      ) {
        console.error('[telegram-editorial] Delivery failed:', {
          status: response.status,
          description: telegramError(result),
        });

        return { ok: false, error: telegramError(result) };
      }

      const chat = (result as { result?: { chat?: { id?: unknown } } }).result?.chat;
      const chatId = Number(chat?.id);

      return {
        ok: true,
        messageId,
        chatId: Number.isSafeInteger(chatId) && chatId !== 0 ? chatId : resolvedTarget,
      };
    } catch {
      // Never log the request URL: it contains the bot token.
      console.error('[telegram-editorial] Delivery request failed');
      return { ok: false, error: 'telegram_request_failed' };
    }
  };
}

export type EditorialPlanDelivery = {
  ok: boolean;
  messageIds: number[];
  chatId: number | null;
  error: string | null;
  delivered: number;
};

export async function sendEditorialPlan(input: {
  plan: Pick<EditorialPublicationPlan, 'parts' | 'media'>;
  target: string | number;
  tokenEnvName: string;
  sender: EditorialTelegramSender;
  replyMarkupOnLast?: unknown;
  timeoutMs?: number;
}): Promise<EditorialPlanDelivery> {
  const operations = buildEditorialSendOperations(input.plan);

  if (operations.length === 0) {
    return {
      ok: false,
      messageIds: [],
      chatId: null,
      error: 'empty_content',
      delivered: 0,
    };
  }

  const messageIds: number[] = [];
  let chatId: number | null = null;

  for (let index = 0; index < operations.length; index += 1) {
    const isLast = index === operations.length - 1;
    const result = await input.sender({
      target: input.target,
      tokenEnvName: input.tokenEnvName,
      operation: operations[index],
      ...(isLast && input.replyMarkupOnLast ? { replyMarkup: input.replyMarkupOnLast } : {}),
      timeoutMs: input.timeoutMs,
    });

    if (!result.ok) {
      return {
        ok: false,
        messageIds,
        chatId,
        error: result.error,
        delivered: messageIds.length,
      };
    }

    if (!Number.isSafeInteger(result.messageId) || result.messageId <= 0) {
      return {
        ok: false,
        messageIds,
        chatId,
        error: 'telegram_message_id_missing',
        delivered: messageIds.length,
      };
    }

    messageIds.push(result.messageId);

    if (typeof result.chatId === 'number' && Number.isSafeInteger(result.chatId)) {
      chatId = result.chatId;
    }
  }

  return {
    ok: true,
    messageIds,
    chatId,
    error: null,
    delivered: messageIds.length,
  };
}

function ownerTokenEnvName(env: NodeJS.ProcessEnv): string {
  if (env.PIERROT_BOT_TOKEN) return 'PIERROT_BOT_TOKEN';
  if (env.OSIRIS_BOT_TOKEN) return 'OSIRIS_BOT_TOKEN';

  return 'TELEGRAM_BOT_TOKEN';
}

export type ApprovedPreviewDelivery =
  | {
      ok: true;
      draft: EditorialDraft;
      contentHash: string;
      delivered: number;
      messageId: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
      delivered: number;
      contentHash: string | null;
    };

/**
 * Sends the exact channel-ready preview to the configured owner DM. The preview
 * is persisted only after every part was confirmed with a positive message id.
 * The publish button is attached to the final part.
 */
export async function deliverApprovedPreviewToOwner(
  repository: EditorialRepository,
  draft: EditorialDraft,
  input: {
    ownerId?: unknown;
    now?: string;
    sender?: EditorialTelegramSender;
    env?: NodeJS.ProcessEnv;
    resolveHref?: EditorialRenderOptions['resolveHref'];
  } = {}
): Promise<ApprovedPreviewDelivery> {
  const ownerId = input.ownerId ?? getNotificationOwnerId();
  const env = input.env ?? process.env;

  if (!authorizeEditorialReviewer({ fromUserId: ownerId, ownerId })) {
    return {
      ok: false,
      code: 'not_owner',
      message: 'Only the configured owner can receive a preview.',
      delivered: 0,
      contentHash: null,
    };
  }

  if (draft.status !== 'approved') {
    return {
      ok: false,
      code: 'invalid_transition',
      message: 'Only an approved draft can produce a publishable preview.',
      delivered: 0,
      contentHash: null,
    };
  }

  const plan = buildEditorialPublicationPlan(draft, {
    resolveHref: input.resolveHref,
  });
  const keyboard = buildEditorialPublishKeyboard(draft.id);
  const sender = input.sender ?? createEditorialTelegramSender(env);
  const now = input.now ?? new Date().toISOString();
  const delivery = await sendEditorialPlan({
    plan,
    target: ownerId as number,
    tokenEnvName: ownerTokenEnvName(env),
    sender,
    replyMarkupOnLast: keyboard ?? undefined,
  });

  if (!delivery.ok || delivery.messageIds.length === 0) {
    return {
      ok: false,
      code: delivery.error ?? 'preview_delivery_failed',
      message: 'The final preview was not delivered; nothing can be published yet.',
      delivered: delivery.delivered,
      contentHash: plan.contentHash,
    };
  }

  const stored = await repository.markDraftPreviewed({
    draftId: draft.id,
    previewHash: plan.contentHash,
    previewParts: plan.parts,
    previewedAt: now,
    reviewChatId: delivery.chatId,
    reviewMessageId: delivery.messageIds[delivery.messageIds.length - 1],
    now,
  });

  return {
    ok: true,
    draft: stored,
    contentHash: plan.contentHash,
    delivered: delivery.delivered,
    messageId: delivery.messageIds[delivery.messageIds.length - 1],
  };
}

export type EditorialPublishResult =
  | {
      ok: true;
      alreadyPublished: boolean;
      publication: EditorialPublication;
      delivered: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
      publication: EditorialPublication | null;
      delivered: number;
    };

/**
 * Publishes only the last stored preview after an explicit owner callback.
 * Repeated or concurrent callbacks are rejected by the atomic publication
 * claim, so a successful post is never sent twice.
 */
export async function publishEditorialDraft(
  repository: EditorialRepository,
  input: {
    draftId: string;
    ownerId: unknown;
    actorUserId: unknown;
    registry: ChannelRegistry;
    now?: string;
    sender?: EditorialTelegramSender;
    env?: NodeJS.ProcessEnv;
  }
): Promise<EditorialPublishResult> {
  if (
    !authorizeEditorialReviewer({
      fromUserId: input.actorUserId,
      ownerId: input.ownerId,
    })
  ) {
    return {
      ok: false,
      code: 'not_owner',
      message: 'Only the configured owner can publish.',
      publication: null,
      delivered: 0,
    };
  }

  const draft = await repository.getDraft(input.draftId);

  if (!draft) {
    return {
      ok: false,
      code: 'draft_not_found',
      message: 'Draft not found.',
      publication: null,
      delivered: 0,
    };
  }

  if (draft.publishedAt) {
    const existing = await repository.getPublication(draft.id);

    return {
      ok: false,
      code: 'already_published',
      message: 'This draft already has a confirmed channel publication.',
      publication: existing,
      delivered: 0,
    };
  }

  if (draft.status !== 'approved') {
    return {
      ok: false,
      code: 'invalid_status',
      message: 'The draft is not approved. Approve it again to create a new preview.',
      publication: await repository.getPublication(draft.id),
      delivered: 0,
    };
  }

  const contentHash = editorialContentHash(draft);
  const previewHash = typeof draft.previewHash === 'string' ? draft.previewHash : '';
  const previewParts = Array.isArray(draft.previewParts) ? draft.previewParts : [];

  if (!previewHash || previewHash !== contentHash) {
    return {
      ok: false,
      code: 'preview_stale',
      message: 'The draft changed after the last preview. Approve it again.',
      publication: await repository.getPublication(draft.id),
      delivered: 0,
    };
  }

  if (previewParts.length === 0) {
    return {
      ok: false,
      code: 'preview_missing',
      message: 'No proven preview exists for this draft.',
      publication: await repository.getPublication(draft.id),
      delivered: 0,
    };
  }

  const target = resolveEditorialPublishTarget(input.registry, draft.channelKey);

  if (!target.ok) {
    return {
      ok: false,
      code: target.code,
      message: target.message,
      publication: await repository.getPublication(draft.id),
      delivered: 0,
    };
  }

  const now = input.now ?? new Date().toISOString();
  const claim = await repository.claimPublication({
    draftId: draft.id,
    channelKey: target.channelKey,
    channelTarget: String(target.target),
    contentHash,
    previewHash,
    requestedBy: typeof input.actorUserId === 'number' ? input.actorUserId : null,
    now,
  });

  if (claim.status === 'already_sent') {
    return {
      ok: true,
      alreadyPublished: true,
      publication: claim.publication,
      delivered: 0,
    };
  }

  if (claim.status === 'in_progress') {
    return {
      ok: false,
      code: 'publish_in_progress',
      message: 'A publication attempt is already in progress.',
      publication: claim.publication,
      delivered: 0,
    };
  }

  const plan: EditorialPublicationPlan = {
    contentHash,
    parts: previewParts,
    media: normalizeEditorialMedia(draft.media),
  };
  const sender = input.sender ?? createEditorialTelegramSender(input.env ?? process.env);
  const delivery = await sendEditorialPlan({
    plan,
    target: target.target,
    tokenEnvName: target.tokenEnvName,
    sender,
  });

  if (!delivery.ok || delivery.messageIds.length === 0) {
    const publication = await repository.markPublicationFailed({
      draftId: draft.id,
      error: delivery.error ?? 'delivery_failed',
      telegramChatId: delivery.chatId,
      telegramMessageIds: delivery.messageIds,
      now,
    });

    return {
      ok: false,
      code: 'delivery_failed',
      message: 'Telegram did not confirm the channel message.',
      publication,
      delivered: delivery.delivered,
    };
  }

  const messageId = delivery.messageIds[delivery.messageIds.length - 1];
  const publication = await repository.markPublicationSent({
    draftId: draft.id,
    telegramChatId: delivery.chatId,
    telegramMessageId: messageId,
    telegramMessageIds: delivery.messageIds,
    now,
  });

  // The publication row is the source of truth. A failure to denormalise the
  // timestamp onto the draft must not turn a confirmed send into an error.
  await repository.markDraftPublished(draft.id, now).catch(() => undefined);

  return {
    ok: true,
    alreadyPublished: false,
    publication,
    delivered: delivery.delivered,
  };
}

/**
 * Short deterministic label for logs and tests. Never includes media URLs or a
 * token; it only proves that the stored preview and the channel hash agree.
 */
export function previewHashMatches(draft: EditorialDraft): boolean {
  return Boolean(draft.previewHash) && draft.previewHash === editorialContentHash(draft);
}

export function publicationDigest(publication: EditorialPublication): string {
  return hashFingerprint(
    `${publication.draftId}:${publication.status}:${publication.telegramMessageId ?? ''}`
  );
}
