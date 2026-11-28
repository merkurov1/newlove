/**
 * Deterministic significance scoring, copied from the editorial policy in
 * docs/telegram/ecosystem/03-main-channel-editorial-design.md section 6.
 *
 * This is a pre-score. It is transparent and reproducible; no model call and no
 * randomness can change the result.
 */

import type { EditorialEvent, ManualCoveredEvent } from './types';

export const SIGNIFICANCE_THRESHOLD = 55;

export const SCORE_WEIGHTS = {
  projectMilestone: 30,
  neverPublished: 20,
  crossEcosystem: 15,
  verifiableFact: 15,
  ownActivity: 15,
  editorialFreshness: 10,
  duplicateRecent: -40,
  unverifiedSource: -30,
  promotional: -20,
  privateOrGroupOrigin: -100,
} as const;

export type ScoreSignal =
  | 'projectMilestone'
  | 'neverPublished'
  | 'crossEcosystem'
  | 'verifiableFact'
  | 'ownActivity'
  | 'editorialFreshness'
  | 'duplicateRecent'
  | 'unverifiedSource'
  | 'promotional'
  | 'privateOrGroupOrigin';

export type ScoreSignals = Record<ScoreSignal, boolean>;

export type ScoreContribution = {
  signal: ScoreSignal;
  points: number;
};

export type EditorialScore = {
  score: number;
  threshold: number;
  meetsThreshold: boolean;
  signals: ScoreSignals;
  contributions: ScoreContribution[];
};

const MILESTONE_KINDS = new Set(['project_milestone', 'release', 'visible_change', 'failure_fix']);

const NEW_KINDS = new Set(['flow_publication', 'journal_issue']);

export type ScoreContext = {
  now: string;
  recentSourceKeys: readonly string[];
  recentEventFingerprints?: readonly string[];
  recentTopicKeys: readonly string[];
  manualCoveredKeys?: readonly string[];
  manualCoveredFingerprints?: readonly string[];
};

function hasConcreteArtefact(payload: Record<string, unknown>): boolean {
  return ['url', 'sourceUrl', 'source_url', 'artifact', 'artefact', 'readerAction'].some(
    (key) => typeof payload[key] === 'string' && Boolean((payload[key] as string).trim())
  );
}

function flag(payload: Record<string, unknown>, key: string): boolean {
  return payload[key] === true;
}

export function isEventManuallyCovered(
  event: EditorialEvent,
  covered: readonly ManualCoveredEvent[]
): boolean {
  return covered.some(
    (entry) =>
      entry.identityKey === event.identityKey ||
      (entry.channelKey === event.channelKey &&
        entry.source === event.source &&
        entry.sourceId === event.sourceId)
  );
}

/**
 * Derives the policy signals from the event itself and the recent channel
 * history. A private/group-origin flag is a hard negative even though the
 * normalizer should already have rejected such an event.
 */
export function deriveScoreSignals(event: EditorialEvent, context: ScoreContext): ScoreSignals {
  const payload = event.payload;
  const privateOrigin =
    flag(payload, 'privateOrigin') ||
    flag(payload, 'groupOrigin') ||
    payload.origin === 'private' ||
    payload.origin === 'group';

  const duplicateRecent =
    context.recentSourceKeys.includes(event.identityKey) ||
    (context.recentEventFingerprints ?? []).includes(event.fingerprint);

  const topicRecentlyUsed = event.topicKey
    ? context.recentTopicKeys.includes(event.topicKey)
    : false;

  return {
    projectMilestone: flag(payload, 'milestone') || MILESTONE_KINDS.has(event.eventKind),
    neverPublished: flag(payload, 'neverPublished') || NEW_KINDS.has(event.eventKind),
    crossEcosystem: flag(payload, 'crossEcosystem') || event.eventKind === 'cross_ecosystem_change',
    verifiableFact: flag(payload, 'verifiableNumber') || hasConcreteArtefact(payload),
    ownActivity: flag(payload, 'own') || event.eventKind === 'personal_activity',
    editorialFreshness: !duplicateRecent && !topicRecentlyUsed,
    duplicateRecent,
    unverifiedSource: !event.verified || flag(payload, 'unverified'),
    promotional: flag(payload, 'promotional'),
    privateOrGroupOrigin: privateOrigin,
  };
}

export function scoreSignals(signals: ScoreSignals): EditorialScore {
  const contributions: ScoreContribution[] = [];

  for (const signal of Object.keys(SCORE_WEIGHTS) as ScoreSignal[]) {
    if (signals[signal]) {
      contributions.push({ signal, points: SCORE_WEIGHTS[signal] });
    }
  }

  const score = contributions.reduce((total, entry) => total + entry.points, 0);

  return {
    score,
    threshold: SIGNIFICANCE_THRESHOLD,
    meetsThreshold: score >= SIGNIFICANCE_THRESHOLD,
    signals,
    contributions,
  };
}

export function scoreEvent(event: EditorialEvent, context: ScoreContext): EditorialScore {
  return scoreSignals(deriveScoreSignals(event, context));
}
