/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { InMemoryEditorialRepository } from '../memoryStore';
import { loadEditorialDashboardSnapshot } from '../dashboard.server';
import { normalizeEvents } from '../events';
import { generateEditorialDrafts, persistEditorialGeneration } from '../service.server';
import { allSourceEvents, NOW } from '../testing/fixtures';
import type { EditorialRunRecord, EditorialSettings } from '../types';

const ENABLED: EditorialSettings = { editorialEnabled: true, manualDay: false };

function ids() {
  let sequence = 0;

  return () => `2222222${String(sequence++).padStart(4, '0')}-2222-4222-8222-222222222222`;
}

async function seededRepository(settings: EditorialSettings = ENABLED) {
  const repository = new InMemoryEditorialRepository(settings);
  await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);
  const generated = await generateEditorialDrafts(repository, { now: NOW, createDraftId: ids() });

  return { repository, generated };
}

describe('editorial dashboard snapshot', () => {
  it('is read-only and shows persisted drafts, sources and format states', async () => {
    const { repository, generated } = await seededRepository();
    const stored = await persistEditorialGeneration(repository, generated);

    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(snapshot.storage).toBe('available');
    expect(snapshot.settings).toEqual(ENABLED);
    expect(snapshot.drafts).toHaveLength(stored.length);
    expect(snapshot.drafts.map((draft) => draft.id).sort()).toEqual(
      stored.map((draft) => draft.id).sort()
    );
    expect(snapshot.sources.find((source) => source.key === 'flow')).toMatchObject({
      eventCount: 2,
    });
    expect(snapshot.sources.find((source) => source.key === 'temple')).toMatchObject({
      eventCount: 1,
    });
    expect(snapshot.formats).toHaveLength(6);
    expect(snapshot.formats.find((format) => format.format === 'daily_summary')).toMatchObject({
      state: 'skipped',
      reason: 'cadence_already_drafted_today',
    });
    expect(snapshot.lastRun).toBeNull();
    expect(snapshot.activeRun).toBeNull();
  });

  it('marks eligible formats ready and keeps Temple inside the Daily Summary', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(
      snapshot.formats
        .filter((format) => format.format !== 'temple_report')
        .every((format) => format.state === 'ready')
    ).toBe(true);
    expect(snapshot.formats.find((format) => format.format === 'temple_report')).toMatchObject({
      state: 'skipped',
      reason: 'integrated_into_daily_summary',
    });
    expect(snapshot.drafts).toHaveLength(0);
  });

  it('does not create drafts or journal entries while rendering the snapshot', async () => {
    const { repository, generated } = await seededRepository();
    await persistEditorialGeneration(repository, generated);

    const before = await repository.listRecentDrafts({ since: '2020-01-01T00:00:00.000Z' });
    const beforeJournal = await repository.listJournal();

    await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(await repository.listRecentDrafts({ since: '2020-01-01T00:00:00.000Z' })).toHaveLength(
      before.length
    );
    expect(await repository.listJournal()).toHaveLength(beforeJournal.length);
  });

  it('explains every skipped format when the cycle is disabled', async () => {
    const { repository } = await seededRepository({ editorialEnabled: false, manualDay: false });

    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(snapshot.formats).toHaveLength(6);
    expect(
      snapshot.formats.every(
        (format) => format.state === 'skipped' && format.reason === 'editorial_disabled'
      )
    ).toBe(true);
  });

  it('shows manual day as the skip reason', async () => {
    const { repository } = await seededRepository({ editorialEnabled: true, manualDay: true });

    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(
      snapshot.formats.every(
        (format) => format.state === 'skipped' && format.reason === 'manual_day'
      )
    ).toBe(true);
  });

  it('surfaces the active run lock and the last run record', async () => {
    const { repository } = await seededRepository();
    await repository.tryAcquireRunLock({
      token: 'run-token',
      now: NOW,
      ttlSeconds: 300,
    });

    const record: EditorialRunRecord = {
      id: 'run-token',
      status: 'completed',
      startedAt: NOW,
      finishedAt: NOW,
      actorTelegramId: 42,
      draftCount: 2,
      blockedCount: 0,
      skippedCount: 4,
      delivered: 0,
      failures: 0,
      error: null,
      mode: 'review',
      publicSend: false,
      published: false,
    };
    await repository.setLastRun(record);
    await repository.setLastRefresh({
      id: 'refresh-token',
      status: 'partial',
      startedAt: NOW,
      finishedAt: NOW,
      actorTelegramId: 42,
      sources: {
        flow: {
          key: 'flow',
          status: 'success',
          eventCount: 2,
          fetchedAt: NOW,
          lastSuccessAt: NOW,
          error: null,
        },
        journal: {
          key: 'journal',
          status: 'empty',
          eventCount: 0,
          fetchedAt: NOW,
          lastSuccessAt: NOW,
          error: null,
        },
        temple: {
          key: 'temple',
          status: 'error',
          eventCount: 0,
          fetchedAt: NOW,
          lastSuccessAt: null,
          error: 'Temple request failed: timeout',
        },
      },
      eventCount: 2,
      storedEventCount: 2,
      error: 'Source refresh partial: temple',
      mode: 'review',
      publicSend: false,
      published: false,
    });

    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: NOW });

    expect(snapshot.activeRun).toEqual({ token: 'run-token', startedAt: NOW });
    expect(snapshot.lastRun).toMatchObject({ status: 'completed', draftCount: 2 });
    expect(snapshot.lastRefresh).toMatchObject({ status: 'partial' });
    expect(snapshot.sources.find((source) => source.key === 'flow')).toMatchObject({
      status: 'success',
      lastSuccessAt: NOW,
    });
    expect(snapshot.sources.find((source) => source.key === 'journal')).toMatchObject({
      status: 'empty',
    });
    expect(snapshot.sources.find((source) => source.key === 'temple')).toMatchObject({
      status: 'error',
      error: 'Temple request failed: timeout',
    });
  });

  it('ignores an expired run lock so a crashed run cannot disable the owner forever', async () => {
    const { repository } = await seededRepository();
    await repository.tryAcquireRunLock({ token: 'stale-token', now: NOW, ttlSeconds: 300 });

    const later = new Date(Date.parse(NOW) + 6 * 60 * 1000).toISOString();
    const snapshot = await loadEditorialDashboardSnapshot(repository, { now: later });

    expect(snapshot.activeRun).toBeNull();
  });
});
