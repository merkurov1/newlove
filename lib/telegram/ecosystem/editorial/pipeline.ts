/**
 * Stage 2 review pipeline.
 *
 * Normalize -> dedupe -> merge -> score -> format gate -> compose -> validate.
 * The result is review-only. There is no publication journal, outbox, Telegram
 * channel send or cron entry in this module; approval happens later in
 * `review.ts` and still only records an approval.
 */

import { ComposeError, composeDraft } from './compose';
import type { DailySummaryTemplate } from './dailySummaryTemplate';
import { normalizeEvents } from './events';
import { mergeRelatedEvents, partitionCandidates, scoreClusters, selectFormats } from './select';
import { isTempleDailyEvent, templeEventDay } from './templeDaily';
import {
  DEFAULT_EDITORIAL_SETTINGS,
  EDITORIAL_CHANNEL_KEY,
  EDITORIAL_FORMATS,
  draftConsumesSource,
  type EditorialBlockedDraft,
  type EditorialDraft,
  type EditorialEvent,
  type EditorialEventInput,
  type EditorialJournalEntry,
  type EditorialPipelineResult,
  type EditorialSelectionSkip,
  type EditorialSettings,
  type EditorialValidationSummary,
  type ManualCoveredEvent,
  type RecentDraft,
} from './types';
import { validateDraft } from './verify';

export type EditorialPipelineInput = {
  channelKey?: string;
  events: readonly EditorialEventInput[];
  now: string;
  recentDrafts?: readonly RecentDraft[];
  manualCovered?: readonly ManualCoveredEvent[];
  settings?: EditorialSettings;
  /** Active DB template for the Daily Summary. Formatters keep their built-in template. */
  dailySummaryTemplate?: DailySummaryTemplate;
  createDraftId: () => string;
};

function settingsFor(input: EditorialPipelineInput): EditorialSettings {
  return input.settings ?? DEFAULT_EDITORIAL_SETTINGS;
}

function eventMap(events: readonly EditorialEvent[]): Map<string, EditorialEvent> {
  return new Map(events.map((event) => [event.identityKey, event]));
}

function eventsForKeys(
  keys: readonly string[],
  map: Map<string, EditorialEvent>
): EditorialEvent[] {
  const seen = new Set<string>();
  const selected: EditorialEvent[] = [];

  for (const key of keys) {
    if (seen.has(key)) continue;

    const event = map.get(key);

    if (event) {
      seen.add(key);
      selected.push(event);
    }
  }

  return selected;
}

/**
 * The format gate names the editorial headline explicitly. Put it first even if
 * a legacy or future gate returns its keys in a different order; Daily Summary
 * composition treats `events[0]` as the issue headline.
 */
function eventsForSelection(
  format: { eventKeys: readonly string[]; headlineKey: string | null },
  map: Map<string, EditorialEvent>
): EditorialEvent[] {
  const keys = format.headlineKey
    ? [format.headlineKey, ...format.eventKeys.filter((key) => key !== format.headlineKey)]
    : format.eventKeys;

  return eventsForKeys(keys, map);
}

function emptyResult(input: {
  skipped: EditorialSelectionSkip[];
  duplicateEvents: EditorialPipelineResult['duplicateEvents'];
  rejectedEvents: EditorialPipelineResult['rejectedEvents'];
}): EditorialPipelineResult {
  return {
    drafts: [],
    blocked: [],
    skipped: input.skipped,
    duplicateEvents: input.duplicateEvents,
    rejectedEvents: input.rejectedEvents,
    publicSend: false,
    published: false,
  };
}

function disabledSkips(reason: string): EditorialSelectionSkip[] {
  return EDITORIAL_FORMATS.map((format) => ({
    format,
    action: 'format_skipped',
    reason,
    eventKeys: [],
  }));
}

/**
 * Picks the verified Temple event that describes the current UTC day. Events
 * the owner marked as already covered are excluded: an explicit owner decision
 * must not leak into a new draft as context. If several snapshots exist, the
 * latest occurredAt wins deterministic ties by identity key.
 */
function selectCurrentDayTemple(
  events: readonly EditorialEvent[],
  now: string,
  manualCovered: readonly ManualCoveredEvent[]
): EditorialEvent | null {
  const nowMs = Date.parse(now);

  if (!Number.isFinite(nowMs)) return null;

  const dayKey = new Date(nowMs).toISOString().slice(0, 10);
  const covered = new Set(manualCovered.map((entry) => entry.identityKey));

  return (
    events
      .filter(
        (event) =>
          event.verified &&
          isTempleDailyEvent(event) &&
          templeEventDay(event) === dayKey &&
          !covered.has(event.identityKey)
      )
      .sort((left, right) => {
        const byTime = Date.parse(right.occurredAt) - Date.parse(left.occurredAt);
        return byTime !== 0 ? byTime : left.identityKey.localeCompare(right.identityKey);
      })[0] ?? null
  );
}

function buildDraft(input: {
  id: string;
  channelKey: string;
  format: EditorialDraft['format'];
  body: string;
  sourceKeys: string[];
  sourceEventIds: string[];
  topicKeys: string[];
  validation: EditorialValidationSummary;
  now: string;
}): EditorialDraft {
  return {
    id: input.id,
    channelKey: input.channelKey,
    format: input.format,
    status: 'draft',
    body: input.body,
    bodyHash: input.validation.bodyHash,
    fingerprint: input.validation.fingerprint,
    sourceKeys: input.sourceKeys,
    sourceEventIds: input.sourceEventIds,
    topicKeys: input.topicKeys,
    mode: 'review',
    reason: null,
    approvedBy: null,
    approvedAt: null,
    delayedUntil: null,
    reviewChatId: null,
    reviewMessageId: null,
    validation: input.validation,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/**
 * Runs the whole Stage 2 generation path without touching storage, Telegram or
 * the network. Callers decide whether to persist and DM the result.
 */
export function runEditorialPipeline(input: EditorialPipelineInput): EditorialPipelineResult {
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const settings = settingsFor(input);
  const normalized = normalizeEvents(input.events);
  const recentDrafts = input.recentDrafts ?? [];
  const manualCovered = input.manualCovered ?? [];

  if (!settings.editorialEnabled) {
    return emptyResult({
      skipped: disabledSkips('editorial_disabled'),
      duplicateEvents: normalized.duplicates,
      rejectedEvents: normalized.rejected,
    });
  }

  if (settings.manualDay) {
    return emptyResult({
      skipped: disabledSkips('manual_day'),
      duplicateEvents: normalized.duplicates,
      rejectedEvents: normalized.rejected,
    });
  }

  const channelEvents = normalized.events.filter((event) => event.channelKey === channelKey);
  // Only drafts that still represent an editorial commitment reserve their
  // sources. Skipped, rejected and cancelled drafts are terminal decisions that
  // the material was not used, so they must not block a fresh composition.
  const sourceConsumingDrafts = recentDrafts.filter((draft) => draftConsumesSource(draft));
  const recentSourceKeys = [...new Set(sourceConsumingDrafts.flatMap((draft) => draft.sourceKeys))];
  const recentSourceKeySet = new Set(recentSourceKeys);
  const usedEvents = channelEvents.filter((event) => recentSourceKeySet.has(event.identityKey));
  const freshEvents = channelEvents.filter((event) => !recentSourceKeySet.has(event.identityKey));
  const clusters = mergeRelatedEvents(freshEvents);
  const scored = scoreClusters(clusters, {
    now: input.now,
    recentSourceKeys,
    recentTopicKeys: [],
    manualCoveredKeys: manualCovered.map((entry) => entry.identityKey),
  });
  const partition = partitionCandidates(scored, manualCovered);
  const currentDayTemple = selectCurrentDayTemple(channelEvents, input.now, manualCovered);
  const selection = selectFormats({
    now: input.now,
    candidates: partition.candidates,
    recentDrafts,
    currentDayTemple,
  });

  const skipped: EditorialSelectionSkip[] = [];
  const blocked: EditorialBlockedDraft[] = [];
  const drafts: EditorialDraft[] = [];
  const map = eventMap(channelEvents);

  for (const event of usedEvents) {
    // The current-day Temple block is intentionally reused as compact context
    // even when another draft already consumed the same daily metrics event.
    // Reporting it as a duplicate headline would contradict the draft that
    // includes the verified block.
    if (event.identityKey === currentDayTemple?.identityKey) continue;

    skipped.push({
      format: null,
      action: 'duplicate_event',
      reason: 'source_event_used_within_14_days',
      eventKeys: [event.identityKey],
    });
  }

  for (const cluster of partition.covered) {
    skipped.push({
      format: null,
      action: 'owner_already_covered',
      reason: 'manual_covered',
      eventKeys: cluster.identityKeys,
    });
  }

  for (const format of selection) {
    if (!format.eligible) {
      skipped.push({
        format: format.format,
        action: 'format_skipped',
        reason: format.reason,
        eventKeys: format.eventKeys,
      });
      continue;
    }

    const selectedEvents = eventsForSelection(format, map);

    if (selectedEvents.length === 0) {
      blocked.push({
        format: format.format,
        reason: 'compose_failed',
        eventKeys: format.eventKeys,
        body: null,
        violations: [
          {
            code: 'source_event_missing',
            message: 'Selected events are absent from the normalized batch.',
          },
        ],
      });
      continue;
    }

    try {
      const composed = composeDraft({
        format: format.format,
        channelKey,
        events: selectedEvents,
        now: input.now,
        ...(input.dailySummaryTemplate ? { dailySummaryTemplate: input.dailySummaryTemplate } : {}),
      });
      const draftId = input.createDraftId();
      const validation = validateDraft({
        id: draftId,
        channelKey,
        format: format.format,
        body: composed.body,
        sourceKeys: composed.sourceKeys,
        events: channelEvents,
        recentDrafts,
        manualCovered,
        now: input.now,
      });

      if (!validation.ok) {
        blocked.push({
          format: format.format,
          reason: 'validation_failed',
          eventKeys: composed.sourceKeys,
          body: composed.body,
          violations: validation.violations,
        });
        continue;
      }

      drafts.push(
        buildDraft({
          id: draftId,
          channelKey,
          format: format.format,
          body: composed.body,
          sourceKeys: composed.sourceKeys,
          sourceEventIds: composed.sourceEventIds,
          topicKeys: [
            ...new Set(
              selectedEvents
                .map((event) => event.topicKey)
                .filter((topic): topic is string => typeof topic === 'string' && Boolean(topic))
            ),
          ],
          validation,
          now: input.now,
        })
      );
    } catch (error) {
      if (error instanceof ComposeError) {
        blocked.push({
          format: format.format,
          reason: 'compose_failed',
          eventKeys: format.eventKeys,
          body: null,
          violations: [{ code: error.code, message: error.message }],
        });
        continue;
      }

      throw error;
    }
  }

  // A repeated pipeline call must not return the same body twice, even if two
  // format gates selected identical facts.
  const seenFingerprints = new Set<string>();
  const uniqueDrafts = drafts.filter((draft) => {
    if (seenFingerprints.has(draft.fingerprint)) return false;

    seenFingerprints.add(draft.fingerprint);
    return true;
  });

  return {
    drafts: uniqueDrafts,
    blocked,
    skipped,
    duplicateEvents: normalized.duplicates,
    rejectedEvents: normalized.rejected,
    publicSend: false,
    published: false,
  };
}

/**
 * Converts pipeline outcomes into append-only journal records. Every outcome is
 * represented, including format skips, duplicate source events, blocked invalid
 * drafts and owner-covered events.
 */
export function journalPipelineOutcomes(input: {
  result: EditorialPipelineResult;
  channelKey?: string;
  now: string;
}): EditorialJournalEntry[] {
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const entries: EditorialJournalEntry[] = [];

  for (const draft of input.result.drafts) {
    entries.push({
      draftId: draft.id,
      eventIds: draft.sourceEventIds,
      channelKey,
      action: 'draft_created',
      status: 'draft',
      actor: 'system',
      actorTelegramId: null,
      reason: null,
      bodyHash: draft.bodyHash,
      metadata: {
        format: draft.format,
        fingerprint: draft.fingerprint,
        source_keys: draft.sourceKeys,
        topic_keys: draft.topicKeys,
      },
      createdAt: input.now,
    });
  }

  for (const blocked of input.result.blocked) {
    entries.push({
      draftId: null,
      eventIds: [],
      channelKey,
      action: 'validation_blocked',
      status: 'blocked',
      actor: 'system',
      actorTelegramId: null,
      reason: blocked.reason,
      bodyHash: null,
      metadata: {
        format: blocked.format,
        source_keys: blocked.eventKeys,
        violations: blocked.violations,
      },
      createdAt: input.now,
    });
  }

  for (const skip of input.result.skipped) {
    entries.push({
      draftId: null,
      eventIds: [],
      channelKey,
      action: skip.action,
      status: skip.action === 'owner_already_covered' ? 'covered' : 'skipped',
      actor: 'system',
      actorTelegramId: null,
      reason: skip.reason,
      bodyHash: null,
      metadata: {
        format: skip.format,
        source_keys: skip.eventKeys,
      },
      createdAt: input.now,
    });
  }

  for (const duplicate of input.result.duplicateEvents) {
    entries.push({
      draftId: null,
      eventIds: [],
      channelKey,
      action: 'duplicate_event',
      status: 'skipped',
      actor: 'system',
      actorTelegramId: null,
      reason: 'duplicate_source_identity',
      bodyHash: null,
      metadata: { source: duplicate.source, source_id: duplicate.sourceId },
      createdAt: input.now,
    });
  }

  for (const rejected of input.result.rejectedEvents) {
    entries.push({
      draftId: null,
      eventIds: [],
      channelKey,
      action: 'validation_blocked',
      status: 'blocked',
      actor: 'system',
      actorTelegramId: null,
      reason: rejected.code,
      bodyHash: null,
      metadata: { message: rejected.message },
      createdAt: input.now,
    });
  }

  return entries;
}
