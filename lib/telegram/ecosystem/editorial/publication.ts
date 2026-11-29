/**
 * Pure publication contract for Telegram Editorial.
 *
 * Nothing here sends or persists. It defines the only callback shape that can
 * request a channel post, the exact channel-ready blocks, and a deterministic
 * content hash so a publish is allowed only for the last proven preview.
 */

import type { ChannelRegistry, EcosystemChannelKey } from '@/lib/telegram/ecosystem/channels';

import { hashFingerprint } from './fingerprint';
import {
  parseEditorialContent,
  renderEditorialBlocksParts,
  safeTelegramHref,
  TELEGRAM_MESSAGE_LIMIT,
  type EditorialBlock,
  type EditorialRenderOptions,
} from './presentation';
import type { EditorialDraft, EditorialMedia } from './types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLISH_CALLBACK_PATTERN =
  /^ed:publish:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Only the main registry entry is allowed to receive editorial posts. The
 * callback and request body cannot choose a different channel.
 */
export const EDITORIAL_PUBLISH_ALLOWED_CHANNELS = ['main'] as const;

export type EditorialPublishChannelKey = (typeof EDITORIAL_PUBLISH_ALLOWED_CHANNELS)[number];

export function isEditorialPublishChannelAllowed(
  value: unknown
): value is EditorialPublishChannelKey {
  return (
    typeof value === 'string' &&
    (EDITORIAL_PUBLISH_ALLOWED_CHANNELS as readonly string[]).includes(value)
  );
}

export type ParsedEditorialPublishCallback = { draftId: string };

/**
 * Returns null for anything that is not exactly `ed:publish:<uuid>`. Owner,
 * chat, channel and recipient fields can never be supplied by callback data.
 */
export function parseEditorialPublishCallback(
  data: unknown
): ParsedEditorialPublishCallback | null {
  if (typeof data !== 'string' || data.length > 64) return null;

  const match = PUBLISH_CALLBACK_PATTERN.exec(data);

  if (!match) return null;

  return { draftId: match[1].toLowerCase() };
}

export function buildEditorialPublishCallbackData(draftId: string): string | null {
  if (!UUID_PATTERN.test(draftId)) return null;

  return `ed:publish:${draftId.toLowerCase()}`;
}

/**
 * Media URLs must be absolute http(s) URLs. The Bot API accepts remote URLs for
 * sendPhoto, so no local path or arbitrary file id can enter the payload.
 */
export function normalizeEditorialMedia(value: unknown): EditorialMedia[] {
  if (!Array.isArray(value)) return [];

  const media: EditorialMedia[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;

    const row = entry as Record<string, unknown>;
    const url = safeTelegramHref(row.url);

    if (!url || row.kind !== 'photo') continue;

    media.push({
      kind: 'photo',
      url,
      ...(typeof row.alt === 'string' && row.alt.trim() ? { alt: row.alt.trim() } : {}),
    });
  }

  return media;
}

/**
 * Content identity is body + media, not the rendered URL wrapper. A body edit
 * or media change therefore invalidates the stored preview before any send.
 */
export function editorialContentHash(draft: Pick<EditorialDraft, 'body' | 'media'>): string {
  const media = normalizeEditorialMedia(draft.media)
    .map((entry) => `${entry.kind}:${encodeURIComponent(entry.url)}`)
    .join('\n');

  return hashFingerprint(`${draft.body}\n\n${media}`);
}

/**
 * Channel-ready blocks. The owner review wrapper ("Черновик на проверку",
 * review footer) is deliberately excluded so the preview is exactly what the
 * channel will receive.
 */
export function buildEditorialPublishBlocks(
  draft: Pick<EditorialDraft, 'body' | 'format'>
): EditorialBlock[] {
  const content = parseEditorialContent(draft.body, draft.format);

  return [{ kind: 'heading', level: 1, text: content.kicker }, ...content.blocks];
}

export type EditorialPublicationPlan = {
  contentHash: string;
  parts: string[];
  media: EditorialMedia[];
};

export function buildEditorialPublicationPlan(
  draft: Pick<EditorialDraft, 'body' | 'format' | 'media'>,
  options: EditorialRenderOptions = {}
): EditorialPublicationPlan {
  const parts = renderEditorialBlocksParts(
    buildEditorialPublishBlocks(draft),
    { ...options, format: draft.format },
    TELEGRAM_MESSAGE_LIMIT
  );

  return {
    contentHash: editorialContentHash(draft),
    parts,
    media: normalizeEditorialMedia(draft.media),
  };
}

export type EditorialSendOperation =
  | { kind: 'message'; text: string }
  | { kind: 'photo'; url: string; caption?: string };

/**
 * A single deterministic operation list used for both the owner preview and the
 * channel send. The first media item may carry the first text part as its
 * caption only when Telegram's 1024-character caption limit allows it.
 */
export function buildEditorialSendOperations(
  plan: Pick<EditorialPublicationPlan, 'parts' | 'media'>
): EditorialSendOperation[] {
  const parts = [...plan.parts].filter((part) => typeof part === 'string' && part.length > 0);
  const media = normalizeEditorialMedia(plan.media);
  const operations: EditorialSendOperation[] = [];

  if (media.length > 0) {
    const firstPart = parts[0];

    media.forEach((entry, index) => {
      if (index === 0 && firstPart && firstPart.length <= 1024) {
        operations.push({ kind: 'photo', url: entry.url, caption: firstPart });
        parts.shift();
      } else {
        operations.push({ kind: 'photo', url: entry.url });
      }
    });
  }

  for (const part of parts) {
    operations.push({ kind: 'message', text: part });
  }

  return operations;
}

export type EditorialPublishKeyboard = {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
};

export function buildEditorialPublishKeyboard(draftId: string): EditorialPublishKeyboard | null {
  const callbackData = buildEditorialPublishCallbackData(draftId);

  if (!callbackData) return null;

  return {
    inline_keyboard: [[{ text: '📣 Опубликовать в канал', callback_data: callbackData }]],
  };
}

export type EditorialPublishTarget =
  | {
      ok: true;
      channelKey: EditorialPublishChannelKey;
      target: string | number;
      tokenEnvName: string;
      label: string;
    }
  | { ok: false; code: 'channel_not_allowed' | 'channel_unresolved'; message: string };

/**
 * Resolves the destination from the server-side registry only. The callback
 * carries a draft id; the channel key comes from the stored draft, and the
 * registry must map it to a configured target and token environment-variable
 * NAME. No caller can inject a channel id.
 */
export function resolveEditorialPublishTarget(
  registry: ChannelRegistry,
  channelKey: unknown
): EditorialPublishTarget {
  if (!isEditorialPublishChannelAllowed(channelKey)) {
    return {
      ok: false,
      code: 'channel_not_allowed',
      message: 'The draft channel is not in the editorial publish allowlist.',
    };
  }

  const entry = registry.entries[channelKey as EcosystemChannelKey];

  if (!entry || entry.resolution === 'unresolved' || !entry.target || !entry.tokenEnvName) {
    return {
      ok: false,
      code: 'channel_unresolved',
      message: 'The editorial channel is not configured in the server registry.',
    };
  }

  const target = entry.chatId ?? (entry.username ? `@${entry.username}` : null);

  if (target === null) {
    return {
      ok: false,
      code: 'channel_unresolved',
      message: 'The editorial channel has no numeric id or username.',
    };
  }

  return {
    ok: true,
    channelKey: channelKey as EditorialPublishChannelKey,
    target,
    tokenEnvName: entry.tokenEnvName,
    label: entry.label,
  };
}
