/**
 * In-memory repository used by integration tests and by local dry runs. It has
 * the same append-only journal behaviour as the Supabase adapter and no send
 * path.
 */

import {
  fallbackDailySummaryTemplate,
  normalizeDailySummaryTemplate,
  type DailySummaryTemplateResolution,
} from './dailySummaryTemplate';
import { EditorialStorageError, type EditorialRepository } from './repository';
import {
  DEFAULT_EDITORIAL_SETTINGS,
  type EditorialDraft,
  type EditorialEvent,
  type EditorialJournalEntry,
  type EditorialRunLock,
  type EditorialRunRecord,
  type EditorialSettings,
  type ManualCoveredEvent,
} from './types';

function settingEnabled(value: unknown): boolean {
  if (value === true) return true;
  if (value && typeof value === 'object' && (value as { enabled?: unknown }).enabled === true) {
    return true;
  }

  return false;
}

export class InMemoryEditorialRepository implements EditorialRepository {
  private readonly events = new Map<string, EditorialEvent>();
  private readonly drafts = new Map<string, EditorialDraft>();
  private readonly journal: EditorialJournalEntry[] = [];
  private readonly covered = new Map<string, ManualCoveredEvent>();
  private settings: EditorialSettings = { ...DEFAULT_EDITORIAL_SETTINGS };
  private runLock: EditorialRunLock | null = null;
  private lastRun: EditorialRunRecord | null = null;
  private dailySummaryTemplate: DailySummaryTemplateResolution =
    fallbackDailySummaryTemplate('not_configured');
  private eventSequence = 0;
  private draftSequence = 0;

  constructor(settings: Partial<EditorialSettings> = {}) {
    this.settings = { ...DEFAULT_EDITORIAL_SETTINGS, ...settings };
  }

  /**
   * Test and local-dry-run helper that mirrors activating a database version.
   * Invalid config is stored exactly as the server loader would resolve it:
   * the built-in fallback, never a partially applied template.
   */
  useDailySummaryTemplate(config: unknown, version = 1): void {
    const validation = normalizeDailySummaryTemplate(config);

    if (!validation.ok) {
      this.dailySummaryTemplate = fallbackDailySummaryTemplate('invalid_config', validation.issues);
      return;
    }

    this.dailySummaryTemplate = {
      template: validation.template,
      source: 'database',
      version,
      issues: [],
      reason: null,
    };
  }

  async upsertEvents(events: readonly EditorialEvent[]): Promise<EditorialEvent[]> {
    const saved: EditorialEvent[] = [];

    for (const event of events) {
      const existing = this.events.get(event.identityKey);
      const id = event.id ?? existing?.id ?? `event-${++this.eventSequence}`;
      const stored = { ...event, id };

      this.events.set(event.identityKey, stored);
      saved.push(stored);
    }

    return saved;
  }

  async listEvents(input: { since: string; channelKey?: string }): Promise<EditorialEvent[]> {
    const sinceMs = Date.parse(input.since);

    return [...this.events.values()]
      .filter((event) => !input.channelKey || event.channelKey === input.channelKey)
      .filter((event) => Date.parse(event.occurredAt) >= sinceMs)
      .sort((left, right) => {
        const byTime = Date.parse(left.occurredAt) - Date.parse(right.occurredAt);
        return byTime !== 0 ? byTime : left.identityKey.localeCompare(right.identityKey);
      });
  }

  async getEventsByIds(ids: readonly string[]): Promise<EditorialEvent[]> {
    const wanted = new Set(ids);

    return [...this.events.values()].filter((event) => event.id && wanted.has(event.id));
  }

  async listRecentDrafts(input: { since: string; channelKey?: string }): Promise<EditorialDraft[]> {
    const sinceMs = Date.parse(input.since);

    return [...this.drafts.values()]
      .filter((draft) => !input.channelKey || draft.channelKey === input.channelKey)
      .filter((draft) => Date.parse(draft.createdAt) >= sinceMs)
      .sort((left, right) => {
        const byTime = Date.parse(right.createdAt) - Date.parse(left.createdAt);
        return byTime !== 0 ? byTime : left.id.localeCompare(right.id);
      });
  }

  async getDraft(id: string): Promise<EditorialDraft | null> {
    return this.drafts.get(id) ?? null;
  }

  async insertDraft(draft: EditorialDraft): Promise<EditorialDraft> {
    if (this.drafts.has(draft.id)) {
      throw new EditorialStorageError('Draft id already exists.');
    }

    const id = draft.id || `draft-${++this.draftSequence}`;
    const stored = { ...draft, id };

    this.drafts.set(id, stored);
    return stored;
  }

  async updateDraft(draft: EditorialDraft): Promise<EditorialDraft> {
    if (!this.drafts.has(draft.id)) {
      throw new EditorialStorageError('Draft not found.');
    }

    const stored = { ...draft };
    this.drafts.set(draft.id, stored);
    return stored;
  }

  async appendJournal(entries: readonly EditorialJournalEntry[]): Promise<void> {
    for (const entry of entries) this.journal.push({ ...entry, metadata: { ...entry.metadata } });
  }

  async listJournal(draftId?: string): Promise<EditorialJournalEntry[]> {
    return this.journal
      .filter((entry) => !draftId || entry.draftId === draftId)
      .map((entry) => ({ ...entry, metadata: { ...entry.metadata } }));
  }

  async listRecentJournal(limit: number): Promise<EditorialJournalEntry[]> {
    return [...this.journal]
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, Math.max(0, limit))
      .map((entry) => ({ ...entry, metadata: { ...entry.metadata } }));
  }

  async listManualCovered(channelKey?: string): Promise<ManualCoveredEvent[]> {
    return [...this.covered.values()].filter(
      (entry) => !channelKey || entry.channelKey === channelKey
    );
  }

  async upsertManualCovered(entry: ManualCoveredEvent): Promise<void> {
    this.covered.set(entry.identityKey, { ...entry });
  }

  async getSettings(): Promise<EditorialSettings> {
    return { ...this.settings };
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    if (key === 'editorial_enabled') {
      this.settings = { ...this.settings, editorialEnabled: settingEnabled(value) };
      return;
    }

    if (key === 'manual_day') {
      this.settings = { ...this.settings, manualDay: settingEnabled(value) };
    }
  }

  async getActiveDailySummaryTemplate(): Promise<DailySummaryTemplateResolution> {
    return {
      ...this.dailySummaryTemplate,
      template: JSON.parse(JSON.stringify(this.dailySummaryTemplate.template)),
      issues: [...this.dailySummaryTemplate.issues],
    };
  }

  async tryAcquireRunLock(input: {
    token: string;
    now: string;
    ttlSeconds: number;
  }): Promise<boolean> {
    if (this.runLock) {
      const startedMs = Date.parse(this.runLock.startedAt);
      const nowMs = Date.parse(input.now);

      if (Number.isFinite(startedMs) && Number.isFinite(nowMs)) {
        if (nowMs - startedMs < input.ttlSeconds * 1000) return false;
      } else {
        return false;
      }
    }

    this.runLock = { token: input.token, startedAt: input.now };
    return true;
  }

  async releaseRunLock(token: string): Promise<void> {
    if (this.runLock?.token === token) this.runLock = null;
  }

  async getRunLock(): Promise<EditorialRunLock | null> {
    return this.runLock ? { ...this.runLock } : null;
  }

  async getLastRun(): Promise<EditorialRunRecord | null> {
    return this.lastRun ? { ...this.lastRun, sources: { ...this.lastRun.sources } } : null;
  }

  async setLastRun(record: EditorialRunRecord): Promise<void> {
    this.lastRun = { ...record, sources: { ...record.sources } };
  }
}
