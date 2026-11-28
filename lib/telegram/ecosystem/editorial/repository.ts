/**
 * Storage boundary for Stage 2. Pure pipeline and review code depend on this
 * interface only; the Supabase adapter lives in `store.server.ts` and an
 * in-memory adapter exists for integration tests.
 */

import type {
  EditorialDraft,
  EditorialEvent,
  EditorialJournalEntry,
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
  listManualCovered(channelKey?: string): Promise<ManualCoveredEvent[]>;
  upsertManualCovered(entry: ManualCoveredEvent): Promise<void>;
  getSettings(): Promise<EditorialSettings>;
  setSetting(key: string, value: unknown): Promise<void>;
};

export class EditorialStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditorialStorageError';
  }
}
