/**
 * Read-only ingestion from approved public sources.
 *
 * Allowed: `items` (published public Flow records), `letters` (published
 * Journal issues) and the Stage 1 Temple metrics computed from
 * `temple_analytics_events` / sessions. Forbidden: private chats, group
 * transcripts, DMs, `pierrot_tg_*` and any assistant store.
 *
 * This module returns normalization inputs only. It does not insert, send or
 * publish; the owner-triggered route decides whether to persist them.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import { loadDailySummaryInputs } from '@/lib/telegram/ecosystem/loader.server';
import { utcDayWindow } from '@/lib/telegram/ecosystem/metrics/windows';
import { safeTelegramHref } from './presentation';
import { buildTempleDailySnapshot, templeDailyEventPayload } from './templeDaily';
import { EDITORIAL_CHANNEL_KEY, type EditorialEventInput, type EditorialMedia } from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/ingest.server');

const DEFAULT_SINCE_HOURS = 24 * 14;
const FLOW_COLUMNS = 'id,type,lang,slug,title,body_md,source_url,metadata,published_at';
const LETTER_COLUMNS = 'id,title,slug,kind,published,publishedAt';

type ItemRow = {
  id?: string | null;
  type?: string | null;
  lang?: string | null;
  slug?: string | null;
  title?: string | null;
  body_md?: string | null;
  source_url?: string | null;
  metadata?: unknown;
  published_at?: string | null;
};

type LetterRow = {
  id?: string | null;
  title?: string | null;
  slug?: string | null;
  kind?: string | null;
  published?: boolean | null;
  publishedAt?: string | null;
  content?: string | null;
};

function cleanText(value: unknown, max = 320): string | null {
  if (typeof value !== 'string') return null;

  const text = value
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return null;
  if (text.length <= max) return text;

  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');

  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function isOwnFlowItem(row: ItemRow): boolean {
  if (row.type === 'note' || row.type === 'photo') return true;

  return typeof row.source_url === 'string' && /(^|\.)merkurov\.love/i.test(row.source_url);
}

function flowUrl(row: ItemRow): string | null {
  if (typeof row.slug !== 'string' || !row.slug.trim()) return null;

  return `https://www.merkurov.love/flow/${encodeURIComponent(row.slug.trim())}`;
}

function itemIsMilestone(row: ItemRow): boolean {
  if (!row.metadata || typeof row.metadata !== 'object') return false;

  const metadata = row.metadata as Record<string, unknown>;

  return (
    metadata.milestone === true || metadata.kind === 'release' || metadata.kind === 'milestone'
  );
}

const NON_IMAGE_MEDIA_EXTENSION =
  /\.(?:mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav|ogg|oga|flac|pdf|zip)$/iu;
const GENERATED_MEDIA_FLAGS = [
  'generated',
  'synthetic',
  'placeholder',
  'isGeneratedCard',
  'is_generated_card',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function urlLooksLikeNonImage(url: string): boolean {
  try {
    return NON_IMAGE_MEDIA_EXTENSION.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function mediaUrl(entry: unknown): string | null {
  if (typeof entry === 'string') {
    const url = safeTelegramHref(entry);

    return url && !urlLooksLikeNonImage(url) ? url : null;
  }

  if (!isRecord(entry)) return null;
  if (GENERATED_MEDIA_FLAGS.some((flag) => entry[flag] === true)) return null;

  const kind = typeof entry.kind === 'string' ? entry.kind.toLowerCase() : '';
  const mime =
    typeof entry.mime === 'string'
      ? entry.mime.toLowerCase()
      : typeof entry.mime_type === 'string'
        ? entry.mime_type.toLowerCase()
        : typeof entry.mimeType === 'string'
          ? entry.mimeType.toLowerCase()
          : '';

  if (mime && !mime.startsWith('image/')) return null;

  if (kind && !['photo', 'image', 'picture', 'фото', 'изображение'].includes(kind)) {
    return null;
  }

  const url = safeTelegramHref(
    entry.url ?? entry.public_url ?? entry.publicUrl ?? entry.image_url ?? entry.imageUrl
  );

  if (!url) return null;

  return mime || !urlLooksLikeNonImage(url) ? url : null;
}

function mediaAlt(entry: unknown): string | null {
  if (!isRecord(entry)) return null;

  for (const key of ['alt', 'alt_text', 'altText', 'caption', 'description']) {
    const value = entry[key];

    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  return null;
}

/**
 * Only media attached to the published Flow item is copied into the editorial
 * payload. Generated OG cards, link-preview images and video thumbnails are not
 * original media and are deliberately excluded.
 */
export function originalFlowMedia(metadata: unknown): EditorialMedia[] {
  if (!isRecord(metadata)) return [];

  const media: EditorialMedia[] = [];

  for (const key of ['media', 'images', 'photos', 'attachments']) {
    const value = metadata[key];

    if (!Array.isArray(value)) continue;

    for (const entry of value) {
      const url = mediaUrl(entry);

      if (!url) continue;

      const alt = mediaAlt(entry);
      media.push({ kind: 'photo', url, ...(alt ? { alt } : {}) });
    }
  }

  for (const key of [
    'image',
    'image_url',
    'imageUrl',
    'photo',
    'photo_url',
    'photoUrl',
    'public_url',
    'publicUrl',
    'src',
  ]) {
    const entry = metadata[key];
    const url = mediaUrl(entry);

    if (!url) continue;

    const alt = mediaAlt(entry);
    media.push({ kind: 'photo', url, ...(alt ? { alt } : {}) });
  }

  const seen = new Set<string>();

  return media.filter((entry) => {
    if (seen.has(entry.url)) return false;

    seen.add(entry.url);
    return true;
  });
}

async function loadFlowEvents(
  supabase: SupabaseClient,
  since: string
): Promise<EditorialEventInput[]> {
  try {
    const { data, error } = await supabase
      .from('items')
      .select(FLOW_COLUMNS)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(50);

    if (error || !data) return [];

    return (data as ItemRow[])
      .filter((row) => typeof row.id === 'string' && typeof row.published_at === 'string')
      .map((row) => {
        const title = cleanText(row.title, 180);
        const summary = cleanText(row.body_md, 320);
        const url = flowUrl(row);
        const media = originalFlowMedia(row.metadata);

        return {
          channelKey: EDITORIAL_CHANNEL_KEY,
          source: 'flow' as const,
          sourceId: row.id as string,
          eventKind: 'flow_publication',
          occurredAt: row.published_at as string,
          verified: true,
          payload: {
            itemId: row.id,
            title: title ?? 'Публикация Flow',
            type: row.type ?? 'note',
            lang: row.lang ?? 'ru',
            ...(url ? { url } : {}),
            ...(summary ? { summary } : {}),
            ...(media.length > 0 ? { media } : {}),
            own: isOwnFlowItem(row),
            neverPublished: true,
            milestone: itemIsMilestone(row),
            ...(itemIsMilestone(row)
              ? {
                  project: 'Flow',
                  change: title ?? 'Изменение в Flow',
                  why: summary ?? title ?? 'Изменение в Flow',
                }
              : {}),
            publishedAt: row.published_at,
          },
        };
      });
  } catch {
    return [];
  }
}

async function loadJournalEvents(
  supabase: SupabaseClient,
  since: string
): Promise<EditorialEventInput[]> {
  try {
    const { data, error } = await supabase
      .from('letters')
      .select(LETTER_COLUMNS)
      .eq('published', true)
      .eq('kind', 'issue')
      .gte('publishedAt', since)
      .order('publishedAt', { ascending: false })
      .limit(10);

    if (error || !data) return [];

    return (data as LetterRow[])
      .filter((row) => typeof row.id === 'string' && typeof row.publishedAt === 'string')
      .map((row) => ({
        channelKey: EDITORIAL_CHANNEL_KEY,
        source: 'journal' as const,
        sourceId: row.id as string,
        eventKind: 'journal_issue',
        occurredAt: row.publishedAt as string,
        verified: true,
        payload: {
          issueId: row.id,
          title: cleanText(row.title, 180) ?? 'Новый выпуск Journal',
          ...(row.slug
            ? { url: `https://www.merkurov.love/journal/${encodeURIComponent(row.slug)}` }
            : {}),
          neverPublished: true,
          crossEcosystem: true,
          verifiableNumber: true,
          publishedAt: row.publishedAt,
        },
      }));
  } catch {
    return [];
  }
}

async function loadTempleEvents(
  supabase: SupabaseClient,
  now: Date
): Promise<EditorialEventInput[]> {
  try {
    // Current UTC day only. The Daily Summary carries a short «Сегодня в Храме»
    // block; there is no separate Temple draft or weekly standalone post.
    const window = utcDayWindow(now);
    const inputs = await loadDailySummaryInputs(supabase, { now, window });
    const snapshot = buildTempleDailySnapshot(inputs.temple, window);

    // `dailyAvailable` is the source-availability flag, not the numeric value:
    // a verified zero still produces an event, while a missing daily source is
    // not replaced by lifetime totals that the block no longer renders.
    if (!snapshot.dailyAvailable) return [];

    return [
      {
        channelKey: EDITORIAL_CHANNEL_KEY,
        source: 'temple',
        // One stable daily identity. Repeated owner-triggered runs update the
        // same row instead of creating a new event every minute.
        sourceId: `temple-day:${snapshot.day}`,
        eventKind: 'temple_daily_metrics',
        occurredAt: now.toISOString(),
        verified: snapshot.dailyAvailable,
        // Day-scoped so the daily-summary topic de-duplication never suppresses
        // today's Temple block merely because yesterday used the same section.
        topicKey: `temple:daily:${snapshot.day}`,
        payload: templeDailyEventPayload(snapshot),
      },
    ];
  } catch {
    return [];
  }
}

export type EditorialIngestResult = {
  events: EditorialEventInput[];
  sources: {
    flow: boolean;
    journal: boolean;
    temple: boolean;
  };
};

/**
 * Loads public source events inside the editorial window. A failed source
 * contributes no events; it is never zero-filled.
 */
export async function loadEditorialSourceEvents(
  supabase: SupabaseClient,
  options: { now?: Date; sinceHours?: number } = {}
): Promise<EditorialIngestResult> {
  const now = options.now ?? new Date();
  const since = new Date(
    now.getTime() - (options.sinceHours ?? DEFAULT_SINCE_HOURS) * 60 * 60 * 1000
  ).toISOString();

  const [flow, journal, temple] = await Promise.all([
    loadFlowEvents(supabase, since),
    loadJournalEvents(supabase, since),
    loadTempleEvents(supabase, now),
  ]);

  return {
    events: [...flow, ...journal, ...temple],
    sources: {
      flow: flow.length > 0,
      journal: journal.length > 0,
      temple: temple.length > 0,
    },
  };
}
