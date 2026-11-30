/**
 * Read-only ingestion from approved public sources.
 *
 * Allowed: `items` (published public Flow records), `letters` (published
 * Journal issues) and the Stage 1 Temple metrics computed from
 * `temple_analytics_events` / sessions. Forbidden: private chats, group
 * transcripts, DMs, `pierrot_tg_*` and any assistant store.
 *
 * This module returns normalization inputs and per-source diagnostics only. It
 * does not insert, send or publish; the owner-triggered refresh route decides
 * whether to persist them. A failed source reports `error` and contributes no
 * events, which lets the caller preserve its previously stored rows.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import { loadDailySummaryInputs } from '@/lib/telegram/ecosystem/loader.server';
import { utcDayWindow } from '@/lib/telegram/ecosystem/metrics/windows';
import { buildTempleDailySnapshot, templeDailyEventPayload } from './templeDaily';
import {
  EDITORIAL_CHANNEL_KEY,
  EDITORIAL_INGEST_SOURCES,
  type EditorialEventInput,
  type EditorialRefreshSources,
  type EditorialSourceFetchResult,
  type EditorialSourceKey,
} from './types';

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

type SourceOutcome = {
  events: EditorialEventInput[];
  error: string | null;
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

function diagnosticMessage(context: string, error: unknown): string {
  let message = 'unknown error';

  if (error instanceof Error && error.message.trim()) {
    message = error.message;
  } else if (error && typeof error === 'object') {
    const row = error as { message?: unknown };
    if (typeof row.message === 'string' && row.message.trim()) message = row.message;
  } else if (typeof error === 'string' && error.trim()) {
    message = error;
  }

  return `${context}: ${message}`.replace(/\s+/g, ' ').slice(0, 300);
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

async function loadFlowEvents(supabase: SupabaseClient, since: string): Promise<SourceOutcome> {
  try {
    const { data, error } = await supabase
      .from('items')
      .select(FLOW_COLUMNS)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(50);

    if (error) return { events: [], error: diagnosticMessage('Flow query failed', error) };
    if (!data) return { events: [], error: 'Flow query returned no data.' };

    return {
      events: (data as ItemRow[])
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
        }),
      error: null,
    };
  } catch (error) {
    return { events: [], error: diagnosticMessage('Flow request failed', error) };
  }
}

async function loadJournalEvents(supabase: SupabaseClient, since: string): Promise<SourceOutcome> {
  try {
    const { data, error } = await supabase
      .from('letters')
      .select(LETTER_COLUMNS)
      .eq('published', true)
      .eq('kind', 'issue')
      .gte('publishedAt', since)
      .order('publishedAt', { ascending: false })
      .limit(10);

    if (error) return { events: [], error: diagnosticMessage('Journal query failed', error) };
    if (!data) return { events: [], error: 'Journal query returned no data.' };

    return {
      events: (data as LetterRow[])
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
        })),
      error: null,
    };
  } catch (error) {
    return { events: [], error: diagnosticMessage('Journal request failed', error) };
  }
}

async function loadTempleEvents(supabase: SupabaseClient, now: Date): Promise<SourceOutcome> {
  try {
    // Current UTC day only. The Daily Summary carries a short «Сегодня в Храме»
    // block; there is no separate Temple draft or weekly standalone post.
    const window = utcDayWindow(now);
    const inputs = await loadDailySummaryInputs(supabase, { now, window });
    const snapshot = buildTempleDailySnapshot(inputs.temple, window);

    // `dailyAvailable` is the source-availability flag, not the numeric value:
    // a verified zero still produces an event, while a missing daily source is
    // a successful empty result rather than an error.
    if (!snapshot.dailyAvailable) return { events: [], error: null };

    return {
      events: [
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
      ],
      error: null,
    };
  } catch (error) {
    return { events: [], error: diagnosticMessage('Temple request failed', error) };
  }
}

function fetchResult(input: {
  key: EditorialSourceKey;
  outcome: SourceOutcome;
  fetchedAt: string;
  previous?: EditorialSourceFetchResult | null;
}): EditorialSourceFetchResult {
  const status = input.outcome.error
    ? 'error'
    : input.outcome.events.length > 0
      ? 'success'
      : 'empty';

  return {
    key: input.key,
    status,
    eventCount: input.outcome.events.length,
    fetchedAt: input.fetchedAt,
    lastSuccessAt:
      status === 'error' ? (input.previous?.lastSuccessAt ?? null) : input.fetchedAt,
    error: input.outcome.error,
  };
}

export type EditorialIngestResult = {
  events: EditorialEventInput[];
  sources: EditorialRefreshSources;
};

/**
 * Loads public source events inside the editorial window. Each source is
 * diagnosed independently: one failure never stops the other two, and an error
 * contributes no events so the caller can keep the previously stored rows.
 */
export async function loadEditorialSourceEvents(
  supabase: SupabaseClient,
  options: {
    now?: Date;
    sinceHours?: number;
    previousSources?: Partial<EditorialRefreshSources> | null;
  } = {}
): Promise<EditorialIngestResult> {
  const now = options.now ?? new Date();
  const fetchedAt = now.toISOString();
  const since = new Date(
    now.getTime() - (options.sinceHours ?? DEFAULT_SINCE_HOURS) * 60 * 60 * 1000
  ).toISOString();

  const [flow, journal, temple] = await Promise.all([
    loadFlowEvents(supabase, since),
    loadJournalEvents(supabase, since),
    loadTempleEvents(supabase, now),
  ]);

  const sources = {
    flow: fetchResult({
      key: 'flow',
      outcome: flow,
      fetchedAt,
      previous: options.previousSources?.flow,
    }),
    journal: fetchResult({
      key: 'journal',
      outcome: journal,
      fetchedAt,
      previous: options.previousSources?.journal,
    }),
    temple: fetchResult({
      key: 'temple',
      outcome: temple,
      fetchedAt,
      previous: options.previousSources?.temple,
    }),
  } satisfies EditorialRefreshSources;

  // The key order is fixed so a refresh payload is byte-stable.
  const orderedSources = Object.fromEntries(
    EDITORIAL_INGEST_SOURCES.map((key) => [key, sources[key]])
  ) as EditorialRefreshSources;

  return {
    events: [...flow.events, ...journal.events, ...temple.events],
    sources: orderedSources,
  };
}
