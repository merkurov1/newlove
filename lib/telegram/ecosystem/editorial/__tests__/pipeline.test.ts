/** @jest-environment node */

import {
  FLOW_ONE,
  FLOW_TWO,
  NOW,
  PROJECT,
  TEMPLE,
  TEMPLE_DAILY,
  allSourceEvents,
  normalized,
} from '../testing/fixtures';
import { InMemoryEditorialRepository } from '../memoryStore';
import { normalizeEvents } from '../events';
import { journalPipelineOutcomes, runEditorialPipeline } from '../pipeline';
import {
  persistEditorialGeneration,
  generateEditorialDrafts,
  markStoredEventCovered,
  reviewStoredDraft,
} from '../service.server';
import { hashFingerprint } from '../fingerprint';
import type { EditorialPipelineResult, EditorialSettings, RecentDraft } from '../types';

const ENABLED: EditorialSettings = { editorialEnabled: true, manualDay: false };

function ids() {
  let sequence = 0;

  return () => `1111111${String(sequence++).padStart(4, '0')}-1111-4111-8111-111111111111`;
}

describe('review-only editorial pipeline', () => {
  it('generates the five editorial drafts and no separate Temple draft', () => {
    const result = runEditorialPipeline({
      events: allSourceEvents(),
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(result.publicSend).toBe(false);
    expect(result.published).toBe(false);
    expect(result.drafts.map((draft) => draft.format).sort()).toEqual(
      [
        'daily_summary',
        'flow_selection',
        'personal_activity',
        'pierrot_note',
        'project_update',
      ].sort()
    );
    expect(result.drafts.some((draft) => draft.format === 'temple_report')).toBe(false);
    expect(result.drafts.every((draft) => draft.mode === 'review')).toBe(true);
    expect(result.drafts.every((draft) => draft.status === 'draft')).toBe(true);
  });

  it('puts verified current-day Temple metrics into the Daily Summary only', () => {
    const result = runEditorialPipeline({
      events: [FLOW_ONE, TEMPLE_DAILY],
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });
    const daily = result.drafts.find((draft) => draft.format === 'daily_summary');

    expect(daily?.body).toContain('Сегодня в Храме');
    expect(daily?.body).toContain('За сегодня:');
    expect(daily?.body).toContain('Всего за всё время:');
    expect(result.drafts.some((draft) => draft.format === 'temple_report')).toBe(false);
    expect(
      result.skipped.some(
        (entry) =>
          entry.format === 'temple_report' && entry.reason === 'integrated_into_daily_summary'
      )
    ).toBe(true);
  });

  it('deduplicates repeated source events before composition', () => {
    const result = runEditorialPipeline({
      events: [FLOW_ONE, FLOW_ONE, FLOW_TWO, PROJECT, TEMPLE],
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(result.duplicateEvents).toHaveLength(1);
    expect(result.duplicateEvents[0]).toMatchObject({ source: 'flow', sourceId: 'item-flow-1' });
    expect(result.drafts.filter((draft) => draft.format === 'flow_selection')).toHaveLength(1);
  });

  it('hard-excludes a source event used in the last 14 days', () => {
    const used = normalized(FLOW_ONE);
    const result = runEditorialPipeline({
      events: [FLOW_ONE, FLOW_TWO],
      now: NOW,
      recentDrafts: [
        {
          id: 'recent-note',
          format: 'pierrot_note',
          status: 'approved',
          body: 'recent',
          fingerprint: 'recent',
          sourceKeys: [used.identityKey],
          topicKeys: [],
          createdAt: '2026-11-26T12:00:00.000Z',
        },
      ],
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(
      result.skipped.some(
        (skip) =>
          skip.action === 'duplicate_event' &&
          skip.reason === 'source_event_used_within_14_days' &&
          skip.eventKeys.includes(used.identityKey)
      )
    ).toBe(true);
    expect(result.drafts.some((draft) => draft.sourceKeys.includes(used.identityKey))).toBe(false);
  });

  it('blocks invalid drafts instead of returning them for review', () => {
    const external: typeof FLOW_ONE = {
      ...FLOW_ONE,
      payload: { ...FLOW_ONE.payload, url: 'https://example.com/external-news' },
    };
    const result = runEditorialPipeline({
      events: [external, FLOW_TWO],
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(result.drafts).toHaveLength(0);
    expect(result.blocked.length).toBeGreaterThan(0);
    expect(result.blocked.some((entry) => entry.format === 'flow_selection')).toBe(true);
    expect(
      result.blocked.flatMap((entry) => entry.violations).map((violation) => violation.code)
    ).toContain('url_not_allowed');
  });

  it('excludes owner-covered events and journals the covered outcome', () => {
    const coveredEvent = normalized(TEMPLE_DAILY);
    const result = runEditorialPipeline({
      events: allSourceEvents(),
      now: NOW,
      settings: ENABLED,
      manualCovered: [
        {
          channelKey: 'main',
          source: coveredEvent.source,
          sourceId: coveredEvent.sourceId,
          identityKey: coveredEvent.identityKey,
          coveredBy: 42,
          reason: 'manual post',
          coveredAt: NOW,
        },
      ],
      createDraftId: ids(),
    });

    expect(result.drafts.every((draft) => draft.format !== 'temple_report')).toBe(true);
    expect(
      result.skipped.some(
        (skip) =>
          skip.action === 'owner_already_covered' &&
          skip.eventKeys.includes(coveredEvent.identityKey)
      )
    ).toBe(true);

    const journal = journalPipelineOutcomes({ result, now: NOW });
    expect(journal.some((entry) => entry.action === 'owner_already_covered')).toBe(true);
  });

  it('rejects a repeated body inside the 14-day window', () => {
    const baseline = runEditorialPipeline({
      events: allSourceEvents(),
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });
    const daily = baseline.drafts.find((draft) => draft.format === 'daily_summary');
    if (!daily) throw new Error('baseline daily summary missing');

    const recent: RecentDraft = {
      id: 'recent-skipped',
      format: 'daily_summary',
      status: 'skipped',
      body: daily.body,
      fingerprint: hashFingerprint(daily.body),
      // Keep source keys empty so this test isolates the text-fingerprint rule
      // from the source-event duplicate penalty.
      sourceKeys: [],
      topicKeys: [],
      createdAt: '2026-11-26T20:00:00.000Z',
    };
    const result = runEditorialPipeline({
      events: allSourceEvents(),
      now: NOW,
      recentDrafts: [recent],
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(result.drafts.every((draft) => draft.format !== 'daily_summary')).toBe(true);
    expect(
      result.blocked
        .filter((entry) => entry.format === 'daily_summary')
        .flatMap((entry) => entry.violations)
        .map((violation) => violation.code)
    ).toContain('duplicate_recent');
  });

  it('stops generation when disabled or in manual_day', () => {
    for (const settings of [
      { editorialEnabled: false, manualDay: false },
      { editorialEnabled: true, manualDay: true },
    ]) {
      const result = runEditorialPipeline({
        events: allSourceEvents(),
        now: NOW,
        settings,
        createDraftId: ids(),
      });

      expect(result.drafts).toHaveLength(0);
      expect(result.publicSend).toBe(false);
      expect(result.skipped).toHaveLength(6);
      expect(result.skipped[0].action).toBe('format_skipped');
    }
  });

  it('journals every outcome class, including blocked, skipped and duplicates', () => {
    const draft = runEditorialPipeline({
      events: [FLOW_ONE],
      now: NOW,
      settings: { editorialEnabled: true, manualDay: true },
      createDraftId: ids(),
    });
    const synthetic: EditorialPipelineResult = {
      drafts: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          channelKey: 'main',
          format: 'flow_selection',
          status: 'draft',
          body: 'body',
          bodyHash: 'hash',
          fingerprint: 'fingerprint',
          sourceKeys: [],
          sourceEventIds: [],
          topicKeys: [],
          mode: 'review',
          reason: null,
          approvedBy: null,
          approvedAt: null,
          delayedUntil: null,
          reviewChatId: null,
          reviewMessageId: null,
          validation: { ok: true, checkedAt: NOW, fingerprint: 'f', bodyHash: 'h', violations: [] },
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      blocked: [
        {
          format: 'daily_summary',
          reason: 'validation_failed',
          eventKeys: [],
          body: null,
          violations: [{ code: 'too_short', message: 'short' }],
        },
      ],
      skipped: [
        ...draft.skipped.slice(0, 1),
        {
          format: null,
          action: 'owner_already_covered',
          reason: 'manual_covered',
          eventKeys: ['main:flow:x'],
        },
      ],
      duplicateEvents: [{ identityKey: 'main:flow:1', source: 'flow', sourceId: '1' }],
      rejectedEvents: [{ code: 'private_content_rejected', message: 'rejected' }],
      publicSend: false,
      published: false,
    };
    const journal = journalPipelineOutcomes({ result: synthetic, now: NOW });
    const actions = new Set(journal.map((entry) => entry.action));

    expect(actions).toEqual(
      new Set([
        'draft_created',
        'validation_blocked',
        'format_skipped',
        'owner_already_covered',
        'duplicate_event',
      ])
    );
    expect(journal.every((entry) => entry.createdAt === NOW)).toBe(true);
  });

  it('persists drafts and the journal, then review actions remain non-publishing', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    const normalizedEvents = normalizeEvents(allSourceEvents()).events;

    await repository.upsertEvents(normalizedEvents);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const stored = await persistEditorialGeneration(repository, generated);
    const journal = await repository.listJournal();

    expect(stored).toHaveLength(5);
    expect(journal.filter((entry) => entry.action === 'draft_created')).toHaveLength(5);

    const target = stored.find((draft) => draft.format === 'daily_summary');
    if (!target) throw new Error('daily summary missing');

    const approved = await reviewStoredDraft(repository, {
      draftId: target.id,
      action: 'approve',
      ownerId: 42,
      actorUserId: 42,
      now: NOW,
    });

    expect(approved).toMatchObject({ ok: true, published: false, publicSend: false });
    expect((await repository.getDraft(target.id))?.status).toBe('approved');
    expect(
      (await repository.listJournal(target.id)).some((entry) => entry.action === 'approve')
    ).toBe(true);

    const skipped = await reviewStoredDraft(repository, {
      draftId: target.id,
      action: 'skip',
      ownerId: 42,
      actorUserId: 42,
      now: NOW,
      reason: 'skip after approval',
    });

    expect(skipped).toMatchObject({ ok: true, published: false, publicSend: false });
    expect((await repository.getDraft(target.id))?.status).toBe('skipped');
  });

  it('persists the owner covered control and excludes the event next run', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    const saved = await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);
    const temple = saved.find((event) => event.source === 'temple');
    if (!temple?.id) throw new Error('temple event missing');

    const covered = await markStoredEventCovered(repository, {
      eventId: temple.id,
      ownerId: 42,
      actorUserId: 42,
      now: NOW,
      reason: 'posted manually',
    });

    expect(covered).toMatchObject({ ok: true, covered: { identityKey: temple.identityKey } });
    expect(
      (await repository.listJournal()).some((entry) => entry.action === 'manual_covered')
    ).toBe(true);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });

    expect(generated.pipeline.drafts.some((draft) => draft.format === 'temple_report')).toBe(false);
    expect(generated.pipeline.skipped.some((skip) => skip.action === 'owner_already_covered')).toBe(
      true
    );
  });

  it('rejects non-owner actions at the stored boundary', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const [draft] = await persistEditorialGeneration(repository, generated);

    const result = await reviewStoredDraft(repository, {
      draftId: draft.id,
      action: 'approve',
      ownerId: 42,
      actorUserId: 999,
      now: NOW,
    });

    expect(result).toMatchObject({ ok: false, code: 'not_owner', published: false });
    expect((await repository.getDraft(draft.id))?.status).toBe('draft');
  });

  it('uses a source-grounded project event and not a generic theme', () => {
    const result = runEditorialPipeline({
      events: [
        {
          ...PROJECT,
          eventKind: 'owner_note',
          payload: { ...PROJECT.payload, milestone: false },
        },
      ],
      now: NOW,
      settings: ENABLED,
      createDraftId: ids(),
    });

    expect(result.drafts.some((draft) => draft.format === 'project_update')).toBe(false);
  });
});
