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
  type EditorialPublication,
  type EditorialPublicationClaim,
  type EditorialRefreshRecord,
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
  private readonly publications = new Map<string, EditorialPublication>();
  private settings: EditorialSettings = { ...DEFAULT_EDITORIAL_SETTINGS };
  private runLock: EditorialRunLock | null = null;
  private lastRun: EditorialRunRecord | null = null;
  private lastRefresh: EditorialRefreshRecord | null = null;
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
    if (!this.lastRun) return null;

    return {
      ...this.lastRun,
      ...(this.lastRun.sources ? { sources: { ...this.lastRun.sources } } : {}),
    };
  }

  async setLastRun(record: EditorialRunRecord): Promise<void> {
    this.lastRun = {
      ...record,
      ...(record.sources ? { sources: { ...record.sources } } : {}),
    };
  }

  async getLastRefresh(): Promise<EditorialRefreshRecord | null> {
    return this.lastRefresh ? cloneRefreshRecord(this.lastRefresh) : null;
  }

  async setLastRefresh(record: EditorialRefreshRecord): Promise<void> {
    this.lastRefresh = cloneRefreshRecord(record);
  }

  async markDraftPreviewed(input: {
    draftId: string;
    previewHash: string;
    previewParts: string[];
    previewedAt: string;
    reviewChatId?: number | null;
    reviewMessageId?: number | null;
    now: string;
  }): Promise<EditorialDraft> {
    const draft = this.drafts.get(input.draftId);

    if (!draft) throw new EditorialStorageError('Draft not found.');

    const stored: EditorialDraft = {
      ...draft,
      previewHash: input.previewHash,
      previewParts: [...input.previewParts],
      previewedAt: input.previewedAt,
      ...(input.reviewChatId !== undefined ? { reviewChatId: input.reviewChatId } : {}),
      ...(input.reviewMessageId !== undefined ? { reviewMessageId: input.reviewMessageId } : {}),
      updatedAt: input.now,
    };

    this.drafts.set(stored.id, stored);
    return { ...stored };
  }

  async markDraftPublished(draftId: string, now: string): Promise<EditorialDraft> {
    const draft = this.drafts.get(draftId);

    if (!draft) throw new EditorialStorageError('Draft not found.');

    const stored: EditorialDraft = { ...draft, publishedAt: now, updatedAt: now };
    this.drafts.set(draftId, stored);
    return { ...stored };
  }

  async getPublication(draftId: string): Promise<EditorialPublication | null> {
    const publication = this.publications.get(draftId);
    return publication ? clonePublication(publication) : null;
  }

  async listPublications(draftIds: readonly string[]): Promise<EditorialPublication[]> {
    const wanted = new Set(draftIds);

    return [...this.publications.values()]
      .filter((publication) => wanted.has(publication.draftId))
      .map(clonePublication);
  }

  async claimPublication(input: {
    draftId: string;
    channelKey: string;
    channelTarget: string;
    contentHash: string;
    previewHash: string;
    requestedBy: number | null;
    now: string;
    leaseTtlSeconds?: number;
  }): Promise<EditorialPublicationClaim> {
    const existing = this.publications.get(input.draftId);

    if (existing) {
      if (existing.status === 'sent') {
        return { status: 'already_sent', publication: clonePublication(existing) };
      }

      const leaseMs = Math.max(30, input.leaseTtlSeconds ?? 120) * 1000;
      const updatedMs = Date.parse(existing.updatedAt);
      const nowMs = Date.parse(input.now);
      const stale = Number.isFinite(updatedMs) && Number.isFinite(nowMs)
        ? nowMs - updatedMs >= leaseMs
        : false;

      if (existing.status === 'sending' && !stale) {
        return { status: 'in_progress', publication: clonePublication(existing) };
      }

      const retried: EditorialPublication = {
        ...existing,
        channelKey: input.channelKey,
        channelTarget: input.channelTarget,
        contentHash: input.contentHash,
        previewHash: input.previewHash,
        status: 'sending',
        attempts: existing.attempts + 1,
        requestedBy: input.requestedBy,
        telegramChatId: null,
        telegramMessageId: null,
        telegramMessageIds: [],
        error: null,
        updatedAt: input.now,
        sentAt: null,
      };

      this.publications.set(input.draftId, retried);
      return { status: 'claimed', publication: clonePublication(retried) };
    }

    const publication: EditorialPublication = {
      draftId: input.draftId,
      channelKey: input.channelKey,
      status: 'sending',
      contentHash: input.contentHash,
      previewHash: input.previewHash,
      channelTarget: input.channelTarget,
      telegramChatId: null,
      telegramMessageId: null,
      telegramMessageIds: [],
      attempts: 1,
      requestedBy: input.requestedBy,
      error: null,
      createdAt: input.now,
      updatedAt: input.now,
      sentAt: null,
    };

    this.publications.set(input.draftId, publication);
    return { status: 'claimed', publication: clonePublication(publication) };
  }

  async markPublicationSent(input: {
    draftId: string;
    telegramChatId: number | null;
    telegramMessageId: number;
    telegramMessageIds: number[];
    now: string;
  }): Promise<EditorialPublication> {
    const publication = this.publications.get(input.draftId);

    if (!publication) throw new EditorialStorageError('Publication not found.');
    if (!Number.isSafeInteger(input.telegramMessageId) || input.telegramMessageId <= 0) {
      throw new EditorialStorageError('A positive Telegram message id is required.');
    }

    if (publication.status === 'sent') return clonePublication(publication);

    const sent: EditorialPublication = {
      ...publication,
      status: 'sent',
      telegramChatId: input.telegramChatId,
      telegramMessageId: input.telegramMessageId,
      telegramMessageIds: [...input.telegramMessageIds],
      error: null,
      updatedAt: input.now,
      sentAt: input.now,
    };

    this.publications.set(input.draftId, sent);
    return clonePublication(sent);
  }

  async markPublicationFailed(input: {
    draftId: string;
    error: string;
    telegramChatId?: number | null;
    telegramMessageIds?: number[];
    now: string;
  }): Promise<EditorialPublication> {
    const publication = this.publications.get(input.draftId);

    if (!publication) throw new EditorialStorageError('Publication not found.');
    if (publication.status === 'sent') return clonePublication(publication);

    const failed: EditorialPublication = {
      ...publication,
      status: 'failed',
      error: input.error.slice(0, 500),
      telegramChatId: input.telegramChatId ?? publication.telegramChatId,
      telegramMessageIds: input.telegramMessageIds ?? publication.telegramMessageIds,
      updatedAt: input.now,
    };

    this.publications.set(input.draftId, failed);
    return clonePublication(failed);
  }
}

function clonePublication(publication: EditorialPublication): EditorialPublication {
  return {
    ...publication,
    telegramMessageIds: [...publication.telegramMessageIds],
  };
}

function cloneRefreshRecord(record: EditorialRefreshRecord): EditorialRefreshRecord {
  return {
    ...record,
    sources: {
      flow: { ...record.sources.flow },
      journal: { ...record.sources.journal },
      temple: { ...record.sources.temple },
    },
  };
}
