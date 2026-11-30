/**
 * Storage boundary for Stage 2. Pure pipeline and review code depend on this
 * interface only; the Supabase adapter lives in `store.server.ts` and an
 * in-memory adapter exists for integration tests.
 */

import type { DailySummaryTemplateResolution } from './dailySummaryTemplate';
import type {
  EditorialDraft,
  EditorialEvent,
  EditorialJournalEntry,
  EditorialPublication,
  EditorialPublicationClaim,
  EditorialRefreshRecord,
  EditorialRunLock,
  EditorialRunRecord,
  EditorialSettings,
  ManualCoveredEvent,
} from './types';

export type EditorialRepository = {
  upsertEvents(events: readonly EditorialEvent[]): Promise<EditorialEvent[]>;
  listEvents(input: { since: string; channelKey?: string }): Promise<EditorialEvent[]>;
  getEventsByIds(ids: readonly string[]): Promise<EditorialEvent[]>;
  listRecentDrafts(input: { since: string; channelKey?: string }): Promise<EditorialDraft[]>;
  getDraft(id: string): Promise<EditorialDraft | null>;
  insertDraft(draft: EditorialDraft): Promise<EditorialDraft>;
  updateDraft(draft: EditorialDraft): Promise<EditorialDraft>;
  appendJournal(entries: readonly EditorialJournalEntry[]): Promise<void>;
  listJournal(draftId?: string): Promise<EditorialJournalEntry[]>;
  listRecentJournal(limit: number): Promise<EditorialJournalEntry[]>;
  listManualCovered(channelKey?: string): Promise<ManualCoveredEvent[]>;
  upsertManualCovered(entry: ManualCoveredEvent): Promise<void>;
  getSettings(): Promise<EditorialSettings>;
  setSetting(key: string, value: unknown): Promise<void>;
  /**
   * Active database-editable template. Implementations must never throw for a
   * missing table, an unavailable database or invalid JSON; they return the
   * built-in fallback resolution instead.
   */
  getActiveDailySummaryTemplate(): Promise<DailySummaryTemplateResolution>;
  tryAcquireRunLock(input: { token: string; now: string; ttlSeconds: number }): Promise<boolean>;
  releaseRunLock(token: string): Promise<void>;
  getRunLock(): Promise<EditorialRunLock | null>;
  getLastRun(): Promise<EditorialRunRecord | null>;
  setLastRun(record: EditorialRunRecord): Promise<void>;
  getLastRefresh(): Promise<EditorialRefreshRecord | null>;
  setLastRefresh(record: EditorialRefreshRecord): Promise<void>;
  /**
   * Persist the exact rendered preview that the owner just received. Only a
   * complete, confirmed delivery calls this; the stored hash must equal the
   * draft content hash at publish time.
   */
  markDraftPreviewed(input: {
    draftId: string;
    previewHash: string;
    previewParts: string[];
    previewedAt: string;
    reviewChatId?: number | null;
    reviewMessageId?: number | null;
    now: string;
  }): Promise<EditorialDraft>;
  /** Set only after Telegram returned a positive message id. */
  markDraftPublished(draftId: string, now: string): Promise<EditorialDraft>;
  getPublication(draftId: string): Promise<EditorialPublication | null>;
  listPublications(draftIds: readonly string[]): Promise<EditorialPublication[]>;
  /**
   * Atomic one-sender claim. A sent row is never claimed again; a failed row
   * may be retried explicitly; a fresh `sending` row blocks concurrent callers.
   */
  claimPublication(input: {
    draftId: string;
    channelKey: string;
    channelTarget: string;
    contentHash: string;
    previewHash: string;
    requestedBy: number | null;
    now: string;
    leaseTtlSeconds?: number;
  }): Promise<EditorialPublicationClaim>;
  markPublicationSent(input: {
    draftId: string;
    telegramChatId: number | null;
    telegramMessageId: number;
    telegramMessageIds: number[];
    now: string;
  }): Promise<EditorialPublication>;
  markPublicationFailed(input: {
    draftId: string;
    error: string;
    telegramChatId?: number | null;
    telegramMessageIds?: number[];
    now: string;
  }): Promise<EditorialPublication>;
};

export class EditorialStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditorialStorageError';
  }
}
