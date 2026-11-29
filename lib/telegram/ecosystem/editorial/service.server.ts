/**
 * Server orchestration for Stage 2. It wires the pure pipeline and review
 * functions to the repository, but it has no Telegram channel send and no
 * publication path. Owner DM delivery is performed by the route with an
 * injected sender and the server-configured owner id.
 */

import { randomUUID } from 'crypto';

import { assertServerOnly } from '@/lib/serverOnly';
import type { DailySummaryTemplate } from './dailySummaryTemplate';
import { hashFingerprint } from './fingerprint';
import { journalPipelineOutcomes, runEditorialPipeline } from './pipeline';
import type { EditorialRepository } from './repository';
import { applyEditorialReview, markEventManuallyCovered, type ReviewAction } from './review';
import {
  EDITORIAL_CHANNEL_KEY,
  type EditorialDraft,
  type EditorialJournalEntry,
  type EditorialPipelineResult,
  type EditorialSettings,
  type ManualCoveredEvent,
  type RecentDraft,
} from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/service.server');

const DRAFT_HISTORY_DAYS = 14;
const EVENT_HISTORY_DAYS = 14;

function daysAgo(now: string, days: number): string {
  return new Date(Date.parse(now) - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Returns the draft with hashes derived from the exact stored body. A restored
 * or manually repaired body can leave an older body_hash in storage; the body
 * is authoritative and the hash must be recomputed, never invented.
 */
export function canonicalizeDraftHashes(draft: EditorialDraft): EditorialDraft {
  const canonical = hashFingerprint(draft.body);

  if (draft.bodyHash === canonical && draft.fingerprint === canonical) return draft;

  return { ...draft, bodyHash: canonical, fingerprint: canonical };
}

export function toRecentDraft(draft: EditorialDraft): RecentDraft {
  const canonical = canonicalizeDraftHashes(draft);

  return {
    id: canonical.id,
    format: canonical.format,
    status: canonical.status,
    body: canonical.body,
    fingerprint: canonical.fingerprint,
    sourceKeys: canonical.sourceKeys,
    topicKeys: canonical.topicKeys,
    createdAt: canonical.createdAt,
    delayedUntil: canonical.delayedUntil,
  };
}

export type EditorialContext = {
  events: Awaited<ReturnType<EditorialRepository['listEvents']>>;
  recentDrafts: RecentDraft[];
  manualCovered: ManualCoveredEvent[];
  settings: EditorialSettings;
  dailySummaryTemplate: DailySummaryTemplate;
};

export async function loadEditorialContext(
  repository: EditorialRepository,
  input: { now: string; channelKey?: string }
): Promise<EditorialContext> {
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const since = daysAgo(input.now, Math.max(DRAFT_HISTORY_DAYS, EVENT_HISTORY_DAYS));

  const [events, drafts, manualCovered, settings, dailySummaryTemplate] = await Promise.all([
    repository.listEvents({ since, channelKey }),
    repository.listRecentDrafts({ since, channelKey }),
    repository.listManualCovered(channelKey),
    repository.getSettings(),
    repository.getActiveDailySummaryTemplate(),
  ]);

  return {
    events,
    recentDrafts: drafts.map(toRecentDraft),
    manualCovered,
    settings,
    dailySummaryTemplate: dailySummaryTemplate.template,
  };
}

export type GeneratedEditorialResult = {
  pipeline: EditorialPipelineResult;
  journal: EditorialJournalEntry[];
};

export async function generateEditorialDrafts(
  repository: EditorialRepository,
  input: { now?: string; channelKey?: string; createDraftId?: () => string }
): Promise<GeneratedEditorialResult> {
  const now = input.now ?? new Date().toISOString();
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const context = await loadEditorialContext(repository, { now, channelKey });
  const pipeline = runEditorialPipeline({
    channelKey,
    events: context.events,
    now,
    recentDrafts: context.recentDrafts,
    manualCovered: context.manualCovered,
    settings: context.settings,
    dailySummaryTemplate: context.dailySummaryTemplate,
    createDraftId: input.createDraftId ?? randomUUID,
  });

  return {
    pipeline,
    journal: journalPipelineOutcomes({ result: pipeline, channelKey, now }),
  };
}

export async function persistEditorialGeneration(
  repository: EditorialRepository,
  generated: GeneratedEditorialResult
): Promise<EditorialDraft[]> {
  const stored: EditorialDraft[] = [];

  for (const draft of generated.pipeline.drafts) {
    stored.push(await repository.insertDraft(draft));
  }

  await repository.appendJournal(generated.journal);

  return stored;
}

export type DraftReviewOutcome = {
  ok: boolean;
  code: string | null;
  draft: EditorialDraft | null;
  journal: EditorialJournalEntry | null;
  published: false;
  publicSend: false;
};

export async function reviewStoredDraft(
  repository: EditorialRepository,
  input: {
    draftId: string;
    action: ReviewAction;
    ownerId: unknown;
    actorUserId: unknown;
    now?: string;
    editedBody?: string;
    reason?: string;
    delayedUntil?: string;
    expectedBodyHash?: string;
  }
): Promise<DraftReviewOutcome | null> {
  const storedDraft = await repository.getDraft(input.draftId);

  if (!storedDraft) return null;

  const draft = storedDraft;
  const now = input.now ?? new Date().toISOString();
  const context = await loadEditorialContext(repository, {
    now,
    channelKey: draft.channelKey,
  });
  // A delayed or older draft may reference an event outside the recent-event
  // window. Load the draft's own source events so approval still validates
  // against provenance instead of failing with "source missing".
  const sourceEvents = await repository.getEventsByIds(draft.sourceEventIds);
  const eventsByKey = new Map(
    [...context.events, ...sourceEvents].map((event) => [event.identityKey, event])
  );
  const result = applyEditorialReview({
    draft,
    action: input.action,
    ownerId: input.ownerId,
    actorUserId: input.actorUserId,
    now,
    events: [...eventsByKey.values()],
    recentDrafts: context.recentDrafts,
    manualCovered: context.manualCovered,
    editedBody: input.editedBody,
    reason: input.reason,
    delayedUntil: input.delayedUntil,
    expectedBodyHash: input.expectedBodyHash,
  });

  if (result.journal) await repository.appendJournal([result.journal]);

  // A blocked approval/edit has a journal entry and may update the validation
  // summary, but the body is never saved when validation fails.
  if (result.ok || result.code === 'validation_failed') {
    await repository.updateDraft(result.draft);
  }

  return {
    ok: result.ok,
    code: result.ok ? null : result.code,
    draft: result.draft,
    journal: result.journal,
    published: false,
    publicSend: false,
  };
}

export async function markStoredEventCovered(
  repository: EditorialRepository,
  input: {
    eventId: string;
    ownerId: unknown;
    actorUserId: unknown;
    now?: string;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  code: string | null;
  covered: ManualCoveredEvent | null;
  journal: EditorialJournalEntry | null;
}> {
  const events = await repository.getEventsByIds([input.eventId]);
  const event = events[0];

  if (!event) return { ok: false, code: 'event_not_found', covered: null, journal: null };

  const result = markEventManuallyCovered({
    event,
    ownerId: input.ownerId,
    actorUserId: input.actorUserId,
    now: input.now ?? new Date().toISOString(),
    reason: input.reason,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, covered: null, journal: null };
  }

  await repository.upsertManualCovered(result.covered);
  await repository.appendJournal([result.journal]);

  return { ok: true, code: null, covered: result.covered, journal: result.journal };
}

export async function updateEditorialSetting(
  repository: EditorialRepository,
  key: 'editorial_enabled' | 'manual_day',
  value: boolean
): Promise<void> {
  await repository.setSetting(key, value);
}

export async function attachReviewMessage(
  repository: EditorialRepository,
  draft: EditorialDraft,
  input: { chatId: number; messageId: number; now?: string }
): Promise<EditorialDraft> {
  return repository.updateDraft({
    ...draft,
    reviewChatId: input.chatId,
    reviewMessageId: input.messageId,
    updatedAt: input.now ?? new Date().toISOString(),
  });
}
