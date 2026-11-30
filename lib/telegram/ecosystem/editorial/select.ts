/**
 * Deterministic selection and format eligibility.
 *
 * Order of operations follows the editorial policy:
 *   1. drop events already used or manually covered;
 *   2. merge related events inside a 6-hour window;
 *   3. score each cluster with the fixed weights;
 *   4. apply a format's data-sufficiency gate and cadence.
 *
 * No function here writes, sends or publishes anything.
 */

import {
  SIGNIFICANCE_THRESHOLD,
  isEventManuallyCovered,
  scoreEvent,
  type EditorialScore,
  type ScoreContext,
} from './score';
import { isTempleDailyEvent, templeEventDay } from './templeDaily';
import {
  EDITORIAL_FORMATS,
  draftConsumesSource,
  type EditorialEvent,
  type EditorialFormat,
  type ManualCoveredEvent,
  type RecentDraft,
} from './types';

export const MERGE_WINDOW_MS = 6 * 60 * 60 * 1000;

export type EditorialEventCluster = {
  key: string;
  topicKey: string | null;
  primary: EditorialEvent;
  events: EditorialEvent[];
  firstOccurredAt: string;
  lastOccurredAt: string;
  identityKeys: string[];
  sourceEventIds: string[];
};

export type ScoredEventCluster = EditorialEventCluster & {
  score: EditorialScore;
};

function eventSort(left: EditorialEvent, right: EditorialEvent): number {
  const byTime = Date.parse(left.occurredAt) - Date.parse(right.occurredAt);
  return byTime !== 0 ? byTime : left.identityKey.localeCompare(right.identityKey);
}

/**
 * Events merge only when they declare the same `topicKey` / `mergeKey`.
 * Unrelated events are never grouped merely because they are near in time.
 */
export function mergeRelatedEvents(
  events: readonly EditorialEvent[],
  windowMs: number = MERGE_WINDOW_MS
): EditorialEventCluster[] {
  const groups = new Map<string, EditorialEvent[]>();

  for (const event of events) {
    const mergeKey = event.topicKey ? `topic:${event.topicKey}` : `identity:${event.identityKey}`;
    const group = groups.get(mergeKey);

    if (group) group.push(event);
    else groups.set(mergeKey, [event]);
  }

  const clusters: EditorialEventCluster[] = [];

  for (const [key, group] of groups) {
    const sorted = [...group].sort(eventSort);
    let current: EditorialEvent[] = [];

    const flush = () => {
      if (current.length === 0) return;

      const first = current[0];
      const last = current[current.length - 1];

      clusters.push({
        key,
        topicKey: first.topicKey,
        primary: first,
        events: current,
        firstOccurredAt: first.occurredAt,
        lastOccurredAt: last.occurredAt,
        identityKeys: [...new Set(current.map((event) => event.identityKey))].sort(),
        sourceEventIds: current
          .map((event) => event.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      });
      current = [];
    };

    for (const event of sorted) {
      if (current.length === 0) {
        current = [event];
        continue;
      }

      const firstMs = Date.parse(current[0].occurredAt);
      const eventMs = Date.parse(event.occurredAt);

      if (eventMs - firstMs <= windowMs) {
        current.push(event);
      } else {
        flush();
        current = [event];
      }
    }

    flush();
  }

  return clusters.sort((left, right) => {
    const byTime = Date.parse(left.firstOccurredAt) - Date.parse(right.firstOccurredAt);
    return byTime !== 0 ? byTime : left.key.localeCompare(right.key);
  });
}

/**
 * Scores a cluster by its strongest event. The cluster's primary event is the
 * highest-scoring one, with a deterministic tie-break.
 */
export function scoreClusters(
  clusters: readonly EditorialEventCluster[],
  context: ScoreContext
): ScoredEventCluster[] {
  return clusters.map((cluster) => {
    const scored = cluster.events
      .map((event) => ({ event, score: scoreEvent(event, context) }))
      .sort((left, right) => {
        if (right.score.score !== left.score.score) return right.score.score - left.score.score;

        const byTime = Date.parse(left.event.occurredAt) - Date.parse(right.event.occurredAt);
        return byTime !== 0
          ? byTime
          : left.event.identityKey.localeCompare(right.event.identityKey);
      });

    const best = scored[0];

    return {
      ...cluster,
      primary: best.event,
      score: best.score,
    };
  });
}

export type SelectionPartition = {
  candidates: ScoredEventCluster[];
  covered: ScoredEventCluster[];
  belowThreshold: ScoredEventCluster[];
};

export function partitionCandidates(
  clusters: readonly ScoredEventCluster[],
  covered: readonly ManualCoveredEvent[],
  threshold: number = SIGNIFICANCE_THRESHOLD
): SelectionPartition {
  const candidates: ScoredEventCluster[] = [];
  const coveredClusters: ScoredEventCluster[] = [];
  const belowThreshold: ScoredEventCluster[] = [];

  for (const cluster of clusters) {
    if (cluster.events.some((event) => isEventManuallyCovered(event, covered))) {
      coveredClusters.push(cluster);
      continue;
    }

    if (cluster.score.score < threshold) {
      belowThreshold.push(cluster);
      continue;
    }

    candidates.push(cluster);
  }

  candidates.sort((left, right) => {
    if (right.score.score !== left.score.score) return right.score.score - left.score.score;

    const byTime = Date.parse(right.primary.occurredAt) - Date.parse(left.primary.occurredAt);
    return byTime !== 0
      ? byTime
      : left.primary.identityKey.localeCompare(right.primary.identityKey);
  });

  return { candidates, covered: coveredClusters, belowThreshold };
}

export function clusterEventKeys(cluster: ScoredEventCluster): string[] {
  return cluster.identityKeys;
}

/**
 * Selection-order keys for a cluster: the editorial primary first, then the
 * related events in their deterministic cluster order. The Daily Summary
 * composer treats `events[0]` as the issue headline, so the chosen primary must
 * never be replaced by an alphabetically earlier related event.
 */
export function clusterEventKeysInSelectionOrder(cluster: ScoredEventCluster): string[] {
  return [
    ...new Set([
      cluster.primary.identityKey,
      ...cluster.events.map((event) => event.identityKey),
    ]),
  ];
}

function withinHours(iso: string, now: string, hours: number): boolean {
  const value = Date.parse(iso);
  const nowMs = Date.parse(now);

  if (!Number.isFinite(value) || !Number.isFinite(nowMs)) return false;

  const age = nowMs - value;

  return age >= 0 && age <= hours * 60 * 60 * 1000;
}

function utcDayKey(iso: string): string | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

function dayDistance(left: string, right: string): number | null {
  const leftMs = Date.parse(`${left}T00:00:00.000Z`);
  const rightMs = Date.parse(`${right}T00:00:00.000Z`);

  if (!Number.isFinite(leftMs) || !Number.isFinite(rightMs)) return null;

  return Math.round(Math.abs(leftMs - rightMs) / (24 * 60 * 60 * 1000));
}

function activeDraft(draft: RecentDraft, now: string): boolean {
  if (!draftConsumesSource(draft)) return false;

  if (draft.status === 'delayed' && draft.delayedUntil) {
    return Date.parse(draft.delayedUntil) > Date.parse(now);
  }

  return true;
}

function recentFormatDrafts(
  recentDrafts: readonly RecentDraft[],
  format: EditorialFormat,
  now: string,
  hours: number
): RecentDraft[] {
  return recentDrafts.filter(
    (draft) =>
      draft.format === format && activeDraft(draft, now) && withinHours(draft.createdAt, now, hours)
  );
}

function hasConcreteFact(event: EditorialEvent): boolean {
  const payload = event.payload;

  return (
    typeof payload.url === 'string' ||
    typeof payload.sourceUrl === 'string' ||
    typeof payload.source_url === 'string' ||
    typeof payload.artifact === 'string' ||
    typeof payload.artefact === 'string' ||
    payload.verifiableNumber === true
  );
}

function isMilestone(event: EditorialEvent): boolean {
  return (
    payloadFlag(event, 'milestone') ||
    ['project_milestone', 'release', 'visible_change', 'failure_fix'].includes(event.eventKind)
  );
}

function isOwnActivity(event: EditorialEvent): boolean {
  return (
    payloadFlag(event, 'own') ||
    event.eventKind === 'personal_activity' ||
    event.source === 'journal'
  );
}

function isStandalonePersonalActivity(event: EditorialEvent): boolean {
  return isOwnActivity(event) && payloadFlag(event, 'standalone');
}

function isPierrotTrigger(event: EditorialEvent): boolean {
  return payloadFlag(event, 'pierrotNoteTrigger') || event.eventKind === 'pierrot_trigger';
}

function payloadFlag(event: EditorialEvent, key: string): boolean {
  return event.payload[key] === true;
}

function flowItemCandidate(cluster: ScoredEventCluster): boolean {
  return (
    cluster.primary.source === 'flow' &&
    cluster.primary.eventKind === 'flow_publication' &&
    cluster.primary.verified &&
    typeof cluster.primary.payload.url === 'string'
  );
}

function isCurrentDayTemple(cluster: ScoredEventCluster, now: string): boolean {
  const nowMs = Date.parse(now);

  if (!Number.isFinite(nowMs)) return false;

  const dayKey = new Date(nowMs).toISOString().slice(0, 10);

  return cluster.events.some(
    (event) => isTempleDailyEvent(event) && templeEventDay(event) === dayKey
  );
}

export type FormatEligibility = {
  format: EditorialFormat;
  eligible: boolean;
  reason: string;
  eventKeys: string[];
  headlineKey: string | null;
  secondaryKeys: string[];
  windowStart: string | null;
  windowEnd: string | null;
};

export type FormatSelectionContext = {
  now: string;
  candidates: readonly ScoredEventCluster[];
  recentDrafts: readonly RecentDraft[];
  /**
   * Verified current-UTC-day Temple event used as a compact block by formats
   * that need it (Daily Summary and Flow Selection). It is supplied separately
   * from the scored candidates because it may already have been consumed by
   * another draft in the same window, while the daily metrics line is still
   * valid context rather than a duplicate headline.
   */
  currentDayTemple?: EditorialEvent | null;
};

function ineligible(
  format: EditorialFormat,
  reason: string,
  eventKeys: string[] = []
): FormatEligibility {
  return {
    format,
    eligible: false,
    reason,
    eventKeys,
    headlineKey: null,
    secondaryKeys: [],
    windowStart: null,
    windowEnd: null,
  };
}

function eligible(
  format: EditorialFormat,
  headline: ScoredEventCluster,
  secondary: readonly ScoredEventCluster[],
  reason: string,
  window?: { start: string; end: string } | null,
  extraKeys: readonly string[] = []
): FormatEligibility {
  const keys = [headline, ...secondary].flatMap(clusterEventKeysInSelectionOrder);
  const allKeys = [...new Set([...keys, ...extraKeys])];

  return {
    format,
    eligible: true,
    reason,
    eventKeys: allKeys,
    headlineKey: headline.primary.identityKey,
    secondaryKeys: [
      ...new Set([...secondary.flatMap(clusterEventKeysInSelectionOrder), ...extraKeys]),
    ],
    windowStart: window?.start ?? null,
    windowEnd: window?.end ?? null,
  };
}

function selectDailySummary(context: FormatSelectionContext): FormatEligibility {
  const recent = recentFormatDrafts(context.recentDrafts, 'daily_summary', context.now, 24);

  if (recent.length > 0) return ineligible('daily_summary', 'cadence_already_drafted_today');

  const dayCandidates = context.candidates.filter((cluster) => {
    if (!withinHours(cluster.primary.occurredAt, context.now, 24)) return false;

    const isTempleDaily = cluster.events.some(isTempleDailyEvent);

    // A previous day's Temple metrics must never become today's headline or
    // block. Only the current UTC day is allowed.
    return !isTempleDaily || isCurrentDayTemple(cluster, context.now);
  });
  const verified = dayCandidates.filter((cluster) =>
    cluster.events.some((event) => event.verified)
  );

  if (dayCandidates.length === 0) return ineligible('daily_summary', 'no_significant_event');
  if (verified.length === 0) return ineligible('daily_summary', 'no_verified_source');

  const recentDailyTopics = new Set(
    context.recentDrafts
      .filter(
        (draft) =>
          draft.format === 'daily_summary' &&
          activeDraft(draft, context.now) &&
          withinHours(draft.createdAt, context.now, 48)
      )
      .flatMap((draft) => draft.topicKeys)
  );
  const fresh = verified.filter(
    (cluster) => !cluster.primary.topicKey || !recentDailyTopics.has(cluster.primary.topicKey)
  );

  if (fresh.length === 0) return ineligible('daily_summary', 'topic_repeated_without_new_fact');

  const [headline, ...rest] = fresh;
  const secondary = rest.slice(0, 3);
  const dailyTemple = fresh.find((cluster) => isCurrentDayTemple(cluster, context.now));

  // The Daily Summary always carries the short current-day Temple block when
  // the verified source returned one. It is a block, not an extra draft.
  // Reuse the auxiliary event when a previous draft already consumed today's
  // Temple source, so the block does not disappear from a later summary.
  const auxiliaryTemple =
    !dailyTemple &&
    context.currentDayTemple &&
    context.currentDayTemple.identityKey !== headline.primary.identityKey
      ? context.currentDayTemple.identityKey
      : null;

  if (dailyTemple) {
    if (
      dailyTemple.primary.identityKey !== headline.primary.identityKey &&
      !secondary.some((cluster) => cluster.primary.identityKey === dailyTemple.primary.identityKey)
    ) {
      if (secondary.length < 3) secondary.push(dailyTemple);
      else secondary[secondary.length - 1] = dailyTemple;
    }
  }

  return eligible(
    'daily_summary',
    headline,
    secondary,
    'significant_event',
    {
      start: new Date(Date.parse(context.now) - 24 * 60 * 60 * 1000).toISOString(),
      end: context.now,
    },
    auxiliaryTemple ? [auxiliaryTemple] : []
  );
}

function selectProjectUpdate(context: FormatSelectionContext): FormatEligibility {
  const milestone = context.candidates.find(
    (cluster) =>
      cluster.primary.verified && isMilestone(cluster.primary) && hasConcreteFact(cluster.primary)
  );

  if (!milestone) return ineligible('project_update', 'no_project_milestone');

  const projectName =
    typeof milestone.primary.payload.project === 'string'
      ? milestone.primary.payload.project
      : null;
  const recentSameProject = context.recentDrafts.filter((draft) => {
    if (!activeDraft(draft, context.now)) return false;
    if (draft.format !== 'project_update') return false;
    if (!withinHours(draft.createdAt, context.now, 48)) return false;

    const sameSource = draft.sourceKeys.some((key) => milestone.identityKeys.includes(key));
    const projectInBody = projectName ? draft.body.includes(projectName) : false;

    return sameSource || projectInBody;
  });

  if (recentSameProject.length > 0) return ineligible('project_update', 'project_cadence_48h');

  return eligible('project_update', milestone, [], 'named_project_change', null);
}

function selectFlowSelection(context: FormatSelectionContext): FormatEligibility {
  const recent = recentFormatDrafts(context.recentDrafts, 'flow_selection', context.now, 24);

  if (recent.length > 0) return ineligible('flow_selection', 'cadence_already_drafted_today');

  const items = context.candidates.filter(flowItemCandidate).slice(0, 4);

  if (items.length < 2) return ineligible('flow_selection', 'fewer_than_two_eligible_items');

  // The compact current-day Temple line is context, not a fifth Flow item. It
  // is attached even when another draft already used the same daily event,
  // because the block reports today's verified metrics and carries no private
  // content. A manually covered event is filtered by the pipeline before it
  // reaches this selector.
  const templeKey = context.currentDayTemple?.identityKey;

  return eligible(
    'flow_selection',
    items[0],
    items.slice(1),
    'two_or_more_eligible_items',
    null,
    templeKey ? [templeKey] : []
  );
}

function selectTempleReport(): FormatEligibility {
  // Temple metrics live inside the Daily Summary as a short current-day block.
  // No standalone Temple draft, post or weekly report is created. The format
  // key stays in the domain for compatibility with already-stored drafts.
  return ineligible('temple_report', 'integrated_into_daily_summary');
}

function selectPersonalActivity(context: FormatSelectionContext): FormatEligibility {
  const recent = recentFormatDrafts(context.recentDrafts, 'personal_activity', context.now, 24);

  if (recent.length > 0) return ineligible('personal_activity', 'cadence_already_drafted_today');

  const activity = context.candidates.find(
    (cluster) => cluster.primary.verified && isStandalonePersonalActivity(cluster.primary)
  );

  if (!activity) return ineligible('personal_activity', 'no_verified_standalone_activity');

  return eligible('personal_activity', activity, [], 'verified_own_activity', null);
}

function selectPierrotNote(context: FormatSelectionContext): FormatEligibility {
  const recent = context.recentDrafts.filter(
    (draft) =>
      draft.format === 'pierrot_note' &&
      activeDraft(draft, context.now) &&
      withinHours(draft.createdAt, context.now, 7 * 24)
  );

  if (recent.length >= 3) return ineligible('pierrot_note', 'weekly_cap_reached');

  const today = utcDayKey(context.now);

  if (today) {
    for (const draft of recent) {
      const draftDay = utcDayKey(draft.createdAt);
      if (!draftDay) continue;

      const distance = dayDistance(today, draftDay);

      if (distance !== null && distance <= 1) {
        return ineligible('pierrot_note', 'consecutive_day_blocked');
      }
    }
  }

  const trigger = context.candidates.find(
    (cluster) => cluster.primary.verified && isPierrotTrigger(cluster.primary)
  );

  if (!trigger) return ineligible('pierrot_note', 'no_real_trigger');

  return eligible('pierrot_note', trigger, [], 'real_trigger', null);
}

/** Fixed order; the same input always yields the same eligibility list. */
export function selectFormats(context: FormatSelectionContext): FormatEligibility[] {
  const selectors: Record<EditorialFormat, (input: FormatSelectionContext) => FormatEligibility> = {
    daily_summary: selectDailySummary,
    project_update: selectProjectUpdate,
    flow_selection: selectFlowSelection,
    temple_report: selectTempleReport,
    personal_activity: selectPersonalActivity,
    pierrot_note: selectPierrotNote,
  };

  return EDITORIAL_FORMATS.map((format) => selectors[format](context));
}
