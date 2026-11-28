/** @jest-environment node */

import {
  SCORE_WEIGHTS,
  SIGNIFICANCE_THRESHOLD,
  deriveScoreSignals,
  isEventManuallyCovered,
  scoreEvent,
  scoreSignals,
  type ScoreSignals,
} from '../score';
import { PROJECT, TEMPLE, normalized, NOW } from '../testing/fixtures';
import type { ManualCoveredEvent } from '../types';

function signals(overrides: Partial<ScoreSignals> = {}): ScoreSignals {
  return {
    projectMilestone: false,
    neverPublished: false,
    crossEcosystem: false,
    verifiableFact: false,
    ownActivity: false,
    editorialFreshness: false,
    duplicateRecent: false,
    unverifiedSource: false,
    promotional: false,
    privateOrGroupOrigin: false,
    ...overrides,
  };
}

describe('deterministic significance score', () => {
  it('uses the policy weights exactly', () => {
    expect(SCORE_WEIGHTS).toEqual({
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
    });
    expect(SIGNIFICANCE_THRESHOLD).toBe(55);
  });

  it('includes the threshold boundary and rejects one point below', () => {
    expect(
      scoreSignals(
        signals({ projectMilestone: true, verifiableFact: true, editorialFreshness: true })
      )
    ).toMatchObject({ score: 55, meetsThreshold: true });

    expect(scoreSignals(signals({ projectMilestone: true, verifiableFact: true }))).toMatchObject({
      score: 45,
      meetsThreshold: false,
    });
  });

  it('applies the duplicate penalty', () => {
    const withoutDuplicate = scoreSignals(
      signals({
        projectMilestone: true,
        neverPublished: true,
        verifiableFact: true,
        editorialFreshness: true,
      })
    );
    const withDuplicate = scoreSignals(
      signals({
        projectMilestone: true,
        neverPublished: true,
        verifiableFact: true,
        editorialFreshness: true,
        duplicateRecent: true,
      })
    );

    expect(withoutDuplicate.score).toBe(75);
    expect(withDuplicate.score).toBe(35);
    expect(withoutDuplicate.meetsThreshold).toBe(true);
    expect(withDuplicate.meetsThreshold).toBe(false);
  });

  it('penalizes unverified, promotional and private-origin material', () => {
    expect(scoreSignals(signals({ unverifiedSource: true })).score).toBe(-30);
    expect(scoreSignals(signals({ promotional: true })).score).toBe(-20);
    expect(scoreSignals(signals({ privateOrGroupOrigin: true })).score).toBe(-100);
  });

  it('derives signals from an event payload without a model', () => {
    const event = normalized(PROJECT);
    const derived = deriveScoreSignals(event, {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });

    expect(derived.projectMilestone).toBe(true);
    expect(derived.neverPublished).toBe(true);
    expect(derived.verifiableFact).toBe(true);
    expect(derived.editorialFreshness).toBe(true);
    expect(derived.duplicateRecent).toBe(false);
  });

  it('marks a source key seen in the last 14 days as duplicate', () => {
    const event = normalized(PROJECT);
    const score = scoreEvent(event, {
      now: NOW,
      recentSourceKeys: [event.identityKey],
      recentTopicKeys: [],
    });

    expect(score.signals.duplicateRecent).toBe(true);
    expect(score.signals.editorialFreshness).toBe(false);
  });

  it('recognizes the owner already-covered control', () => {
    const event = normalized(TEMPLE);
    const covered: ManualCoveredEvent = {
      channelKey: 'main',
      source: 'temple',
      sourceId: event.sourceId,
      identityKey: event.identityKey,
      coveredBy: 42,
      reason: 'manual',
      coveredAt: NOW,
    };

    expect(isEventManuallyCovered(event, [covered])).toBe(true);
    expect(isEventManuallyCovered(normalized(PROJECT), [covered])).toBe(false);
  });
});
