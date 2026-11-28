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
import { createUtcWindow } from '@/lib/telegram/ecosystem/metrics/windows';
import { EDITORIAL_CHANNEL_KEY, type EditorialEventInput } from './types';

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

function ritualLines(byRitual: Record<string, { starts: number; completions: number }>): string[] {
  return Object.entries(byRitual)
    .filter(([, value]) => value.completions > 0)
    .sort(([leftKey, left], [rightKey, right]) => {
      if (right.completions !== left.completions) return right.completions - left.completions;
      return leftKey.localeCompare(rightKey);
    })
    .slice(0, 8)
    .map(([name, value]) => `${name} — ${value.completions} завершений`);
}

async function loadTempleEvents(
  supabase: SupabaseClient,
  now: Date
): Promise<EditorialEventInput[]> {
  try {
    // Seven complete UTC days, ending at today's UTC midnight. This matches the
    // Temple report methodology and keeps the event identity stable per day.
    const endMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const end = new Date(endMs).toISOString();
    const start = new Date(endMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const window = createUtcWindow(start, end);
    const inputs = await loadDailySummaryInputs(supabase, { now, window });
    const temple = inputs.temple;
    const sparks = temple.sparks.value;

    if (sparks === null) return [];

    const byRitual = temple.byRitual.value ?? {};
    const reliableSince = temple.reliableSince;

    return [
      {
        channelKey: EDITORIAL_CHANNEL_KEY,
        source: 'temple',
        // One stable weekly identity per UTC day the report is generated on.
        // Repeated owner-triggered runs update the same row instead of creating
        // a new event every minute.
        sourceId: `temple-week:${window.end.slice(0, 10)}`,
        eventKind: 'temple_metrics',
        occurredAt: window.end,
        verified:
          typeof reliableSince === 'string' &&
          Date.parse(reliableSince) <= Date.parse(window.start),
        topicKey: 'temple:weekly',
        payload: {
          sparks,
          sessions: temple.sessions.value,
          rituals: ritualLines(byRitual),
          windowStart: window.start,
          windowEnd: window.end,
          reliableSince,
          neverPublished: true,
          crossEcosystem: true,
          verifiableNumber: true,
        },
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
