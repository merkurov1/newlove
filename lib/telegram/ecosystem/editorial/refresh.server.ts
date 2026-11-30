/**
 * Owner-triggered source refresh: ingest public sources, persist normalized
 * events and record per-source diagnostics. It deliberately has no draft
 * generation, Telegram send, owner DM or publication path.
 */

import { randomUUID } from 'crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import { normalizeEvents } from './events';
import { loadEditorialSourceEvents } from './ingest.server';
import type { EditorialRepository } from './repository';
import {
  EDITORIAL_INGEST_SOURCES,
  type EditorialRefreshRecord,
  type EditorialRefreshStatus,
} from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/refresh.server');

export type EditorialRefreshOutcome = {
  record: EditorialRefreshRecord;
  duplicates: Array<{ identityKey: string; source: string; sourceId: string }>;
  rejected: Array<{ code: string; message: string }>;
  storedEventCount: number;
};

function refreshStatus(errorCount: number): EditorialRefreshStatus {
  if (errorCount === EDITORIAL_INGEST_SOURCES.length) return 'failed';
  if (errorCount > 0) return 'partial';

  return 'completed';
}

export async function refreshEditorialSources(
  repository: EditorialRepository,
  supabase: SupabaseClient,
  input: { now?: string; actorTelegramId?: number | null } = {}
): Promise<EditorialRefreshOutcome> {
  const now = input.now ?? new Date().toISOString();
  const previous = await repository.getLastRefresh();
  const ingest = await loadEditorialSourceEvents(supabase, {
    now: new Date(now),
    previousSources: previous?.sources ?? null,
  });
  const normalized = normalizeEvents(ingest.events);
  const saved = await repository.upsertEvents(normalized.events);
  const failedSources = EDITORIAL_INGEST_SOURCES.filter(
    (key) => ingest.sources[key].status === 'error'
  );
  const status = refreshStatus(failedSources.length);
  const record: EditorialRefreshRecord = {
    id: randomUUID(),
    status,
    startedAt: now,
    finishedAt: new Date().toISOString(),
    actorTelegramId: input.actorTelegramId ?? null,
    sources: ingest.sources,
    eventCount: normalized.events.length,
    storedEventCount: saved.length,
    error:
      failedSources.length > 0
        ? `Source refresh ${status}: ${failedSources.join(', ')}`
        : null,
    mode: 'review',
    publicSend: false,
    published: false,
  };

  await repository.setLastRefresh(record);

  return {
    record,
    duplicates: normalized.duplicates,
    rejected: normalized.rejected,
    storedEventCount: saved.length,
  };
}
