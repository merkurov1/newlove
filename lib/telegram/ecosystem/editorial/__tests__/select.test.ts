/** @jest-environment node */

import {
  FLOW_ONE,
  FLOW_TWO,
  PROJECT,
  TEMPLE,
  TEMPLE_DAILY,
  allSourceEvents,
  normalized,
  NOW,
} from '../testing/fixtures';
import {
  mergeRelatedEvents,
  partitionCandidates,
  scoreClusters,
  selectFormats,
  type ScoredEventCluster,
} from '../select';
import type { ManualCoveredEvent, RecentDraft } from '../types';

function candidatesFor(): ScoredEventCluster[] {
  const events = allSourceEvents().map(normalized);
  const clusters = mergeRelatedEvents(events);
  const scored = scoreClusters(clusters, {
    now: NOW,
    recentSourceKeys: [],
    recentTopicKeys: [],
  });

  return partitionCandidates(scored, []).candidates;
}

function recentDraft(overrides: Partial<RecentDraft>): RecentDraft {
  return {
    id: 'draft-recent',
    format: 'daily_summary',
    status: 'draft',
    body: 'body',
    fingerprint: 'fingerprint',
    sourceKeys: [],
    topicKeys: [],
    createdAt: NOW,
    ...overrides,
  };
}

describe('deterministic selection and merge', () => {
  it('merges related events within six hours', () => {
    const left = normalized({
      ...FLOW_ONE,
      topicKey: 'related:flow',
      occurredAt: '2026-11-27T10:00:00.000Z',
    });
    const right = normalized({
      ...FLOW_TWO,
      topicKey: 'related:flow',
      occurredAt: '2026-11-27T15:59:00.000Z',
    });
    const clusters = mergeRelatedEvents([left, right]);

    expect(clusters).toHaveLength(1);
    expect(clusters[0].identityKeys).toEqual([left.identityKey, right.identityKey].sort());
  });

  it('does not merge related events beyond six hours', () => {
    const left = normalized({
      ...FLOW_ONE,
      topicKey: 'related:flow',
      occurredAt: '2026-11-27T10:00:00.000Z',
    });
    const right = normalized({
      ...FLOW_TWO,
      topicKey: 'related:flow',
      occurredAt: '2026-11-27T16:01:00.000Z',
    });

    expect(mergeRelatedEvents([left, right])).toHaveLength(2);
  });

  it('never merges unrelated events just because they are near in time', () => {
    const left = normalized(FLOW_ONE);
    const right = normalized(FLOW_TWO);

    expect(mergeRelatedEvents([left, right])).toHaveLength(2);
  });

  it('selects a highest-scoring primary deterministically', () => {
    const low = normalized({
      ...FLOW_ONE,
      occurredAt: '2026-11-27T10:00:00.000Z',
      topicKey: 'same',
    });
    const high = normalized({
      ...PROJECT,
      occurredAt: '2026-11-27T11:00:00.000Z',
      topicKey: 'same',
    });
    const scored = scoreClusters(mergeRelatedEvents([low, high]), {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });

    expect(scored).toHaveLength(1);
    expect(scored[0].primary.identityKey).toBe(high.identityKey);
    expect(scored[0].score.meetsThreshold).toBe(true);
  });

  it('allows five formats and never creates a standalone Temple draft', () => {
    const selection = selectFormats({
      now: NOW,
      candidates: candidatesFor(),
      recentDrafts: [],
    });

    expect(
      selection
        .filter((entry) => entry.eligible)
        .map((entry) => entry.format)
        .sort()
    ).toEqual(
      [
        'daily_summary',
        'flow_selection',
        'personal_activity',
        'pierrot_note',
        'project_update',
      ].sort()
    );
    expect(selection.find((entry) => entry.format === 'temple_report')).toMatchObject({
      eligible: false,
      reason: 'integrated_into_daily_summary',
    });
  });

  it('applies daily, project, weekly and consecutive-day cadence', () => {
    const selection = selectFormats({
      now: NOW,
      candidates: candidatesFor(),
      recentDrafts: [
        recentDraft({
          id: 'daily',
          format: 'daily_summary',
          createdAt: '2026-11-27T12:00:00.000Z',
        }),
        recentDraft({
          id: 'project',
          format: 'project_update',
          body: 'Обновление Flow',
          sourceKeys: [normalized(PROJECT).identityKey],
          topicKeys: ['project:flow'],
          createdAt: '2026-11-27T12:00:00.000Z',
        }),
        recentDraft({
          id: 'temple',
          format: 'temple_report',
          createdAt: '2026-11-25T12:00:00.000Z',
        }),
        recentDraft({
          id: 'note',
          format: 'pierrot_note',
          createdAt: '2026-11-26T12:00:00.000Z',
        }),
      ],
    });
    const reasons = Object.fromEntries(selection.map((entry) => [entry.format, entry.reason]));

    expect(reasons.daily_summary).toBe('cadence_already_drafted_today');
    expect(reasons.project_update).toBe('project_cadence_48h');
    expect(reasons.temple_report).toBe('integrated_into_daily_summary');
    expect(reasons.pierrot_note).toBe('consecutive_day_blocked');
  });

  it('always includes the current-day Temple block in the Daily Summary', () => {
    const events = [FLOW_ONE, TEMPLE_DAILY].map(normalized);
    const scored = scoreClusters(mergeRelatedEvents(events), {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });
    const selection = selectFormats({
      now: NOW,
      candidates: partitionCandidates(scored, []).candidates,
      recentDrafts: [],
    });
    const daily = selection.find((entry) => entry.format === 'daily_summary');

    expect(daily).toMatchObject({ eligible: true });
    expect(daily?.eventKeys).toContain(normalized(TEMPLE_DAILY).identityKey);
  });

  it('avoids repeating the same headline topic the next day', () => {
    const selection = selectFormats({
      now: NOW,
      candidates: candidatesFor(),
      recentDrafts: [
        recentDraft({
          id: 'yesterday-daily',
          format: 'daily_summary',
          topicKeys: ['project:flow'],
          createdAt: '2026-11-26T18:00:00.000Z',
        }),
      ],
    });
    const daily = selection.find((entry) => entry.format === 'daily_summary');

    expect(daily).toMatchObject({ eligible: true });
    expect(daily?.headlineKey).not.toBe(normalized(PROJECT).identityKey);
  });

  it('never carries a previous day Temple event into today’s Daily Summary', () => {
    const previousDay = normalized({
      ...TEMPLE_DAILY,
      sourceId: 'temple-day:2026-11-26',
      occurredAt: '2026-11-27T00:30:00.000Z',
      payload: {
        ...TEMPLE_DAILY.payload,
        day: '2026-11-26',
        windowStart: '2026-11-26T00:00:00.000Z',
        windowEnd: '2026-11-27T00:00:00.000Z',
      },
    });
    const scored = scoreClusters(mergeRelatedEvents([normalized(FLOW_ONE), previousDay]), {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });
    const selection = selectFormats({
      now: NOW,
      candidates: partitionCandidates(scored, []).candidates,
      recentDrafts: [],
    });
    const daily = selection.find((entry) => entry.format === 'daily_summary');

    expect(daily).toMatchObject({ eligible: true });
    expect(daily?.eventKeys).not.toContain(previousDay.identityKey);
  });

  it('skips flow selection with fewer than two eligible items', () => {
    const events = [normalized(FLOW_ONE), normalized(TEMPLE), normalized(PROJECT)];
    const scored = scoreClusters(mergeRelatedEvents(events), {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });
    const selection = selectFormats({
      now: NOW,
      candidates: partitionCandidates(scored, []).candidates,
      recentDrafts: [],
    });

    expect(selection.find((entry) => entry.format === 'flow_selection')).toMatchObject({
      eligible: false,
      reason: 'fewer_than_two_eligible_items',
    });
  });

  it('excludes manually covered events from candidates', () => {
    const event = normalized(TEMPLE);
    const covered: ManualCoveredEvent = {
      channelKey: 'main',
      source: event.source,
      sourceId: event.sourceId,
      identityKey: event.identityKey,
      coveredBy: 42,
      reason: 'manual',
      coveredAt: NOW,
    };
    const scored = scoreClusters(mergeRelatedEvents([event]), {
      now: NOW,
      recentSourceKeys: [],
      recentTopicKeys: [],
    });
    const partition = partitionCandidates(scored, [covered]);

    expect(partition.candidates).toHaveLength(0);
    expect(partition.covered).toHaveLength(1);
  });
});
