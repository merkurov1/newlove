/**
 * Read-only owner dashboard snapshot.
 *
 * It reads persisted settings, drafts, journal rows and the last source-refresh
 * diagnostics through the repository and runs the pure pipeline in memory only
 * to explain current format eligibility. It never ingests, persists, sends or
 * publishes anything.
 */

import { randomUUID } from 'crypto';

import { assertServerOnly } from '@/lib/serverOnly';
import type { EditorialRepository } from './repository';
import { canonicalizeDraftHashes, toRecentDraft } from './service.server';
import { runEditorialPipeline } from './pipeline';
import {
  DEFAULT_EDITORIAL_SETTINGS,
  EDITORIAL_CHANNEL_KEY,
  EDITORIAL_FORMATS,
  EDITORIAL_INGEST_SOURCES,
  EDITORIAL_RUN_LOCK_TTL_SECONDS,
  type EditorialDashboardSnapshot,
  type EditorialFormatState,
  type EditorialJournalEntry,
  type EditorialRefreshRecord,
  type EditorialSourceState,
  type EditorialValidationViolation,
} from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/dashboard.server');

const DASHBOARD_WINDOW_DAYS = 14;
const JOURNAL_LIMIT = 60;
const DRAFT_DISPLAY_LIMIT = 100;

function daysAgo(now: string, days: number): string {
  return new Date(Date.parse(now) - days * 24 * 60 * 60 * 1000).toISOString();
}

export function unavailableEditorialSnapshot(error: unknown): EditorialDashboardSnapshot {
  console.error(
    'Telegram editorial dashboard unavailable:',
    error instanceof Error ? error.message : 'unknown error'
  );

  return {
    generatedAt: new Date().toISOString(),
    storage: 'unavailable',
    settings: { ...DEFAULT_EDITORIAL_SETTINGS },
    lastRun: null,
    lastRefresh: null,
    activeRun: null,
    drafts: [],
    publications: [],
    journal: [],
    sources: EDITORIAL_INGEST_SOURCES.map((key) => ({
      key,
      eventCount: 0,
      lastEventAt: null,
      status: 'not_run',
      lastFetchAt: null,
      lastSuccessAt: null,
      error: null,
    })),
    formats: EDITORIAL_FORMATS.map((format) => ({
      format,
      state: 'skipped',
      reason: 'storage_unavailable',
      violations: [],
    })),
  };
}

function sourceStates(
  events: Awaited<ReturnType<EditorialRepository['listEvents']>>,
  lastRefresh: EditorialRefreshRecord | null
): EditorialSourceState[] {
  return EDITORIAL_INGEST_SOURCES.map((key) => {
    const sourceEvents = events.filter((event) => event.source === key);
    let lastEventAt: string | null = null;

    for (const event of sourceEvents) {
      if (!lastEventAt || Date.parse(event.occurredAt) > Date.parse(lastEventAt)) {
        lastEventAt = event.occurredAt;
      }
    }

    const refresh = lastRefresh?.sources[key] ?? null;

    return {
      key,
      eventCount: sourceEvents.length,
      lastEventAt,
      status: refresh?.status ?? 'not_run',
      lastFetchAt: refresh?.fetchedAt || null,
      lastSuccessAt: refresh?.lastSuccessAt ?? null,
      error: refresh?.error ?? null,
    };
  });
}

function formatStates(input: {
  skipped: Array<{ format: string | null; reason: string; action: string }>;
  blocked: Array<{
    format: string;
    reason: string;
    violations: EditorialValidationViolation[];
  }>;
}): EditorialFormatState[] {
  return EDITORIAL_FORMATS.map((format) => {
    const blocked = input.blocked.find((entry) => entry.format === format);

    if (blocked) {
      return {
        format,
        state: 'blocked' as const,
        reason: blocked.reason,
        violations: blocked.violations,
      };
    }

    const skipped = input.skipped.find(
      (entry) => entry.format === format && entry.action === 'format_skipped'
    );

    if (skipped) {
      return {
        format,
        state: 'skipped' as const,
        reason: skipped.reason,
        violations: [],
      };
    }

    return { format, state: 'ready' as const, reason: null, violations: [] };
  });
}

function newestJournal(entries: EditorialJournalEntry[]): EditorialJournalEntry[] {
  return [...entries]
    .sort((left, right) => {
      const byTime = Date.parse(right.createdAt) - Date.parse(left.createdAt);
      return byTime !== 0 ? byTime : left.action.localeCompare(right.action);
    })
    .slice(0, JOURNAL_LIMIT);
}

export async function loadEditorialDashboardSnapshot(
  repository: EditorialRepository,
  options: { now?: string; channelKey?: string } = {}
): Promise<EditorialDashboardSnapshot> {
  const now = options.now ?? new Date().toISOString();
  const channelKey = options.channelKey ?? EDITORIAL_CHANNEL_KEY;

  try {
    const since = daysAgo(now, DASHBOARD_WINDOW_DAYS);
    const [
      settings,
      lastRun,
      lastRefresh,
      activeRun,
      drafts,
      journal,
      events,
      manualCovered,
      template,
    ] = await Promise.all([
      repository.getSettings(),
      repository.getLastRun(),
      repository.getLastRefresh(),
      repository.getRunLock(),
      repository.listRecentDrafts({ since, channelKey }),
      repository.listRecentJournal(JOURNAL_LIMIT),
      repository.listEvents({ since, channelKey }),
      repository.listManualCovered(channelKey),
      repository.getActiveDailySummaryTemplate(),
    ]);

    const lockStartedMs = activeRun ? Date.parse(activeRun.startedAt) : NaN;
    const activeRunIsFresh =
      activeRun !== null &&
      Number.isFinite(lockStartedMs) &&
      lockStartedMs + EDITORIAL_RUN_LOCK_TTL_SECONDS * 1000 > Date.parse(now);

    const pipeline = runEditorialPipeline({
      channelKey,
      events,
      now,
      recentDrafts: drafts.map(toRecentDraft),
      manualCovered,
      settings,
      dailySummaryTemplate: template.template,
      createDraftId: randomUUID,
    });
    const displayedDrafts = drafts
      .slice(0, DRAFT_DISPLAY_LIMIT)
      .map(canonicalizeDraftHashes);
    const publications = await repository.listPublications(
      displayedDrafts.map((draft) => draft.id)
    );

    return {
      generatedAt: now,
      storage: 'available',
      settings,
      lastRun,
      lastRefresh,
      activeRun: activeRunIsFresh ? activeRun : null,
      drafts: displayedDrafts,
      publications,
      journal: newestJournal(journal),
      sources: sourceStates(events, lastRefresh),
      formats: formatStates({
        skipped: pipeline.skipped,
        blocked: pipeline.blocked.map((entry) => ({
          format: entry.format,
          reason: entry.reason,
          violations: entry.violations,
        })),
      }),
    };
  } catch (error) {
    return unavailableEditorialSnapshot(error);
  }
}
