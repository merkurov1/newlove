/**
 * Supabase adapter for the additive Stage 2 tables.
 *
 * Service-role only. The migration enables RLS and grants nothing to anon or
 * authenticated. Missing tables are reported as storage errors; they are never
 * silently replaced by an in-memory store in production.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import { loadActiveDailySummaryTemplate } from './dailySummaryTemplate.server';
import { normalizeEvent } from './events';
import { EditorialStorageError, type EditorialRepository } from './repository';
import {
  DEFAULT_EDITORIAL_SETTINGS,
  isEditorialDraftStatus,
  isEditorialFormat,
  type EditorialDraft,
  type EditorialEvent,
  type EditorialJournalEntry,
  type EditorialRunLock,
  type EditorialRunRecord,
  type EditorialRunSources,
  type EditorialSettings,
  type EditorialValidationSummary,
  type EditorialValidationViolation,
  type ManualCoveredEvent,
} from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/store.server');

const EVENTS_TABLE = 'telegram_editorial_events';
const DRAFTS_TABLE = 'telegram_editorial_drafts';
const JOURNAL_TABLE = 'telegram_editorial_journal';
const COVERED_TABLE = 'telegram_editorial_manual_covered';
const SETTINGS_TABLE = 'telegram_editorial_settings';
const RUN_LOCK_KEY = 'run_lock';
const LAST_RUN_KEY = 'last_run';

type Row = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function safeNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  return null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function violationList(value: unknown): EditorialValidationViolation[] {
  return Array.isArray(value)
    ? value
        .filter((entry): entry is Row => Boolean(entry) && typeof entry === 'object')
        .map((entry) => ({
          code: text(entry.code),
          message: text(entry.message),
          ...(typeof entry.detail === 'string' ? { detail: entry.detail } : {}),
        }))
    : [];
}

function validationSummary(value: unknown): EditorialValidationSummary {
  if (!value || typeof value !== 'object') {
    return { ok: false, checkedAt: '', fingerprint: '', bodyHash: '', violations: [] };
  }

  const row = value as Row;
  const violations = violationList(row.violations);
  const warnings = violationList(row.warnings);

  return {
    ok: row.ok === true,
    checkedAt: text(row.checkedAt),
    fingerprint: text(row.fingerprint),
    bodyHash: text(row.bodyHash),
    violations,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

function eventFromRow(row: Row): EditorialEvent | null {
  const normalized = normalizeEvent({
    id: row.id,
    channelKey: row.channel_key,
    source: row.source,
    sourceId: row.source_id,
    eventKind: row.event_kind,
    occurredAt: row.occurred_at,
    fingerprint: row.fingerprint,
    payload: row.payload,
    verified: row.verified,
    topicKey: row.topic_key,
  });

  return normalized.ok ? normalized.event : null;
}

function eventToRow(event: EditorialEvent): Row {
  return {
    channel_key: event.channelKey,
    source: event.source,
    source_id: event.sourceId,
    event_kind: event.eventKind,
    occurred_at: event.occurredAt,
    fingerprint: event.fingerprint,
    payload: event.payload,
    verified: event.verified,
    topic_key: event.topicKey,
  };
}

function draftFromRow(row: Row): EditorialDraft | null {
  if (!isEditorialFormat(row.format)) return null;
  if (!isEditorialDraftStatus(row.status)) return null;

  return {
    id: text(row.id),
    channelKey: text(row.channel_key),
    format: row.format,
    status: row.status,
    body: text(row.body),
    bodyHash: text(row.body_hash),
    fingerprint: text(row.fingerprint),
    sourceKeys: stringArray(row.source_keys),
    sourceEventIds: stringArray(row.source_event_ids),
    topicKeys: stringArray(row.topic_keys),
    mode: 'review',
    reason: nullableText(row.reason),
    approvedBy: safeNumber(row.approved_by),
    approvedAt: nullableText(row.approved_at),
    delayedUntil: nullableText(row.delayed_until),
    reviewChatId: safeNumber(row.review_chat_id),
    reviewMessageId: safeNumber(row.review_message_id),
    validation: validationSummary(row.validation),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
}

function draftToRow(draft: EditorialDraft): Row {
  return {
    id: draft.id,
    channel_key: draft.channelKey,
    format: draft.format,
    status: draft.status,
    body: draft.body,
    body_hash: draft.bodyHash,
    fingerprint: draft.fingerprint,
    source_keys: draft.sourceKeys,
    source_event_ids: draft.sourceEventIds,
    topic_keys: draft.topicKeys,
    mode: 'review',
    reason: draft.reason,
    approved_by: draft.approvedBy,
    approved_at: draft.approvedAt,
    delayed_until: draft.delayedUntil,
    review_chat_id: draft.reviewChatId,
    review_message_id: draft.reviewMessageId,
    validation: draft.validation,
    created_at: draft.createdAt,
    updated_at: draft.updatedAt,
  };
}

function journalFromRow(row: Row): EditorialJournalEntry {
  return {
    draftId: nullableText(row.draft_id),
    eventIds: stringArray(row.event_ids),
    channelKey: text(row.channel_key),
    action: text(row.action) as EditorialJournalEntry['action'],
    status: text(row.status) as EditorialJournalEntry['status'],
    actor: row.actor === 'owner' ? 'owner' : 'system',
    actorTelegramId: safeNumber(row.actor_telegram_id),
    reason: nullableText(row.reason),
    bodyHash: nullableText(row.body_hash),
    metadata:
      row.metadata && typeof row.metadata === 'object'
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: text(row.created_at),
  };
}

function journalToRow(entry: EditorialJournalEntry): Row {
  return {
    draft_id: entry.draftId,
    event_ids: entry.eventIds,
    channel_key: entry.channelKey,
    action: entry.action,
    status: entry.status,
    actor: entry.actor,
    actor_telegram_id: entry.actorTelegramId,
    reason: entry.reason,
    body_hash: entry.bodyHash,
    metadata: entry.metadata,
    created_at: entry.createdAt,
  };
}

function coveredFromRow(row: Row): ManualCoveredEvent | null {
  const channelKey = text(row.channel_key);
  const source = text(row.source);
  const sourceId = text(row.source_id);

  if (!channelKey || !source || !sourceId) return null;

  return {
    channelKey,
    source: source as ManualCoveredEvent['source'],
    sourceId,
    identityKey: `${channelKey}:${source}:${sourceId}`,
    coveredBy: safeNumber(row.covered_by),
    reason: text(row.reason) || 'owner_already_covered',
    coveredAt: text(row.covered_at),
  };
}

function settingEnabled(value: unknown): boolean {
  if (value === true) return true;
  if (value && typeof value === 'object' && (value as { enabled?: unknown }).enabled === true) {
    return true;
  }

  return false;
}

function runSources(value: unknown): EditorialRunSources {
  const source = value && typeof value === 'object' ? (value as Row) : {};

  return {
    flow: source.flow === true,
    journal: source.journal === true,
    temple: source.temple === true,
  };
}

function runLockFromValue(value: unknown): EditorialRunLock | null {
  if (!value || typeof value !== 'object') return null;

  const row = value as Row;
  const token = text(row.token);
  const startedAt = text(row.startedAt);

  if (!token || !startedAt) return null;

  return { token, startedAt };
}

function runRecordFromValue(value: unknown): EditorialRunRecord | null {
  if (!value || typeof value !== 'object') return null;

  const row = value as Row;
  const id = text(row.id);
  const status =
    row.status === 'failed' ? 'failed' : row.status === 'completed' ? 'completed' : null;
  const startedAt = text(row.startedAt);
  const finishedAt = text(row.finishedAt);

  if (!id || !status || !startedAt || !finishedAt) return null;

  return {
    id,
    status,
    startedAt,
    finishedAt,
    actorTelegramId: safeNumber(row.actorTelegramId),
    sources: runSources(row.sources),
    draftCount: safeNumber(row.draftCount) ?? 0,
    blockedCount: safeNumber(row.blockedCount) ?? 0,
    skippedCount: safeNumber(row.skippedCount) ?? 0,
    delivered: safeNumber(row.delivered) ?? 0,
    failures: safeNumber(row.failures) ?? 0,
    error: nullableText(row.error),
    mode: 'review',
    publicSend: false,
    published: false,
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const row = error as { code?: unknown; message?: unknown };
  const code = text(row.code);

  return code === '23505' || /duplicate key|already exists/i.test(text(row.message));
}

function storageError(context: string, error: unknown): EditorialStorageError {
  let message = 'unknown error';

  if (error instanceof Error) {
    message = error.message;
  } else if (error && typeof error === 'object') {
    const row = error as { message?: unknown };
    if (typeof row.message === 'string' && row.message.trim()) message = row.message;
  } else if (typeof error === 'string' && error.trim()) {
    message = error;
  }

  return new EditorialStorageError(`${context}: ${message}`);
}

export function createEditorialStore(supabase: SupabaseClient): EditorialRepository {
  return {
    async upsertEvents(events) {
      if (events.length === 0) return [];

      const { data, error } = await supabase
        .from(EVENTS_TABLE)
        .upsert(events.map(eventToRow), { onConflict: 'channel_key,source,source_id' })
        .select('*');

      if (error) throw storageError('Could not upsert editorial events', error);

      return (data ?? [])
        .map((row) => eventFromRow(row as Row))
        .filter((event): event is EditorialEvent => event !== null);
    },

    async listEvents(input) {
      let query = supabase
        .from(EVENTS_TABLE)
        .select('*')
        .gte('occurred_at', input.since)
        .order('occurred_at', { ascending: true })
        .limit(2000);

      if (input.channelKey) query = query.eq('channel_key', input.channelKey);

      const { data, error } = await query;

      if (error) throw storageError('Could not read editorial events', error);

      return (data ?? [])
        .map((row) => eventFromRow(row as Row))
        .filter((event): event is EditorialEvent => event !== null);
    },

    async getEventsByIds(ids) {
      if (ids.length === 0) return [];

      const { data, error } = await supabase.from(EVENTS_TABLE).select('*').in('id', ids);

      if (error) throw storageError('Could not read editorial events', error);

      return (data ?? [])
        .map((row) => eventFromRow(row as Row))
        .filter((event): event is EditorialEvent => event !== null);
    },

    async listRecentDrafts(input) {
      let query = supabase
        .from(DRAFTS_TABLE)
        .select('*')
        .gte('created_at', input.since)
        .order('created_at', { ascending: false })
        .limit(500);

      if (input.channelKey) query = query.eq('channel_key', input.channelKey);

      const { data, error } = await query;

      if (error) throw storageError('Could not read editorial drafts', error);

      return (data ?? [])
        .map((row) => draftFromRow(row as Row))
        .filter((draft): draft is EditorialDraft => draft !== null);
    },

    async getDraft(id) {
      const { data, error } = await supabase
        .from(DRAFTS_TABLE)
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error) throw storageError('Could not read editorial draft', error);

      return data ? draftFromRow(data as Row) : null;
    },

    async insertDraft(draft) {
      const { data, error } = await supabase
        .from(DRAFTS_TABLE)
        .insert(draftToRow(draft))
        .select('*')
        .single();

      if (error) throw storageError('Could not insert editorial draft', error);

      const stored = draftFromRow(data as Row);

      if (!stored) throw new EditorialStorageError('Stored draft could not be read back.');

      return stored;
    },

    async updateDraft(draft) {
      const row = draftToRow(draft);
      const { id: _id, created_at: _createdAt, ...updates } = row;
      const { data, error } = await supabase
        .from(DRAFTS_TABLE)
        .update(updates)
        .eq('id', draft.id)
        .select('*')
        .single();

      if (error) throw storageError('Could not update editorial draft', error);

      const stored = draftFromRow(data as Row);

      if (!stored) throw new EditorialStorageError('Updated draft could not be read back.');

      return stored;
    },

    async appendJournal(entries) {
      if (entries.length === 0) return;

      // The SQL grant is select + insert only; there is no update/delete path.
      const { error } = await supabase.from(JOURNAL_TABLE).insert(entries.map(journalToRow));

      if (error) throw storageError('Could not append editorial journal', error);
    },

    async listJournal(draftId) {
      let query = supabase.from(JOURNAL_TABLE).select('*').order('created_at', {
        ascending: true,
      });

      if (draftId) query = query.eq('draft_id', draftId);

      const { data, error } = await query;

      if (error) throw storageError('Could not read editorial journal', error);

      return (data ?? []).map((row) => journalFromRow(row as Row));
    },

    async listRecentJournal(limit) {
      const { data, error } = await supabase
        .from(JOURNAL_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(Math.max(0, limit));

      if (error) throw storageError('Could not read editorial journal', error);

      return (data ?? []).map((row) => journalFromRow(row as Row));
    },

    async listManualCovered(channelKey) {
      let query = supabase.from(COVERED_TABLE).select('*').order('covered_at', {
        ascending: false,
      });

      if (channelKey) query = query.eq('channel_key', channelKey);

      const { data, error } = await query;

      if (error) throw storageError('Could not read covered editorial events', error);

      return (data ?? [])
        .map((row) => coveredFromRow(row as Row))
        .filter((entry): entry is ManualCoveredEvent => entry !== null);
    },

    async upsertManualCovered(entry) {
      const { error } = await supabase.from(COVERED_TABLE).upsert(
        {
          channel_key: entry.channelKey,
          source: entry.source,
          source_id: entry.sourceId,
          covered_by: entry.coveredBy,
          reason: entry.reason,
          covered_at: entry.coveredAt,
        },
        { onConflict: 'channel_key,source,source_id' }
      );

      if (error) throw storageError('Could not mark editorial event as covered', error);
    },

    async getSettings() {
      const { data, error } = await supabase.from(SETTINGS_TABLE).select('key,value');

      if (error) throw storageError('Could not read editorial settings', error);

      const settings: EditorialSettings = { ...DEFAULT_EDITORIAL_SETTINGS };

      for (const row of data ?? []) {
        const entry = row as Row;

        if (entry.key === 'editorial_enabled') {
          settings.editorialEnabled = settingEnabled(entry.value);
        } else if (entry.key === 'manual_day') {
          settings.manualDay = settingEnabled(entry.value);
        }
      }

      return settings;
    },

    async setSetting(key, value) {
      const { error } = await supabase
        .from(SETTINGS_TABLE)
        .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });

      if (error) throw storageError('Could not update editorial setting', error);
    },

    async getActiveDailySummaryTemplate() {
      // The loader owns fallback semantics. A missing template table is a
      // degraded configuration, not a failed editorial run.
      return loadActiveDailySummaryTemplate(supabase);
    },

    /**
     * A durable, cross-instance lease built from the existing settings table.
     * The conditional UPDATE is atomic in Postgres (READ COMMITTED re-checks
     * the predicate after a concurrent writer), and the INSERT conflict is the
     * tie-breaker when the row does not exist yet. No new migration is needed.
     */
    async tryAcquireRunLock(input) {
      const nowMs = Date.parse(input.now);
      const cutoff = new Date(
        (Number.isFinite(nowMs) ? nowMs : Date.now()) - Math.max(30, input.ttlSeconds) * 1000
      ).toISOString();

      const { data, error } = await supabase
        .from(SETTINGS_TABLE)
        .update({
          value: { token: input.token, startedAt: input.now },
          updated_at: input.now,
        })
        .eq('key', RUN_LOCK_KEY)
        .lt('updated_at', cutoff)
        .select('key');

      if (error) throw storageError('Could not acquire editorial run lock', error);
      if (Array.isArray(data) && data.length > 0) return true;

      const { error: insertError } = await supabase.from(SETTINGS_TABLE).insert({
        key: RUN_LOCK_KEY,
        value: { token: input.token, startedAt: input.now },
        updated_at: input.now,
      });

      if (!insertError) return true;
      if (isUniqueViolation(insertError)) return false;

      throw storageError('Could not acquire editorial run lock', insertError);
    },

    async releaseRunLock(token) {
      // The token is unique per run, so an expired lock that was already
      // reclaimed by another instance is never deleted by the old holder.
      const { error } = await supabase
        .from(SETTINGS_TABLE)
        .delete()
        .eq('key', RUN_LOCK_KEY)
        .contains('value', { token });

      if (error) throw storageError('Could not release editorial run lock', error);
    },

    async getRunLock() {
      const { data, error } = await supabase
        .from(SETTINGS_TABLE)
        .select('value')
        .eq('key', RUN_LOCK_KEY)
        .maybeSingle();

      if (error) throw storageError('Could not read editorial run lock', error);

      return data ? runLockFromValue((data as Row).value) : null;
    },

    async getLastRun() {
      const { data, error } = await supabase
        .from(SETTINGS_TABLE)
        .select('value')
        .eq('key', LAST_RUN_KEY)
        .maybeSingle();

      if (error) throw storageError('Could not read editorial last run', error);

      return data ? runRecordFromValue((data as Row).value) : null;
    },

    async setLastRun(record) {
      const { error } = await supabase.from(SETTINGS_TABLE).upsert(
        {
          key: LAST_RUN_KEY,
          value: {
            ...record,
            mode: 'review',
            publicSend: false,
            published: false,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

      if (error) throw storageError('Could not write editorial last run', error);
    },
  };
}
