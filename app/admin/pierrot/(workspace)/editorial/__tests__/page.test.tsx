/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

jest.mock('@/lib/serverAuth', () => ({
  requireAdmin: jest.fn(async () => ({ id: 'owner-1', role: 'ADMIN' })),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/access.server', () => ({
  isEditorialOwner: jest.fn(() => true),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => ({
  createEditorialStore: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/dashboard.server', () => ({
  loadEditorialDashboardSnapshot: jest.fn(),
  unavailableEditorialSnapshot: jest.fn(() => ({
    generatedAt: '2026-11-29T10:00:00.000Z',
    storage: 'unavailable',
    settings: { editorialEnabled: false, manualDay: false },
    lastRun: null,
    lastRefresh: null,
    activeRun: null,
    drafts: [],
    journal: [],
    sources: [],
    formats: [],
  })),
}));

const { default: TelegramEditorialPage } = require('../page') as {
  default: (props: {
    searchParams?: Promise<Record<string, string>> | Record<string, string>;
  }) => Promise<unknown>;
};

const serverAuth = require('@/lib/serverAuth') as { requireAdmin: jest.Mock };
const access = require('@/lib/telegram/ecosystem/editorial/access.server') as {
  isEditorialOwner: jest.Mock;
};
const dashboard = require('@/lib/telegram/ecosystem/editorial/dashboard.server') as {
  loadEditorialDashboardSnapshot: jest.Mock;
};
const navigation = require('next/navigation') as { redirect: jest.Mock };

const DRAFT = {
  id: '11111111-1111-4111-8111-111111111111',
  channelKey: 'main',
  format: 'daily_summary',
  status: 'draft',
  body: 'Пьеро · сводка дня\n\nТекст.\n\n— Пьеро',
  bodyHash: 'hash',
  fingerprint: 'fingerprint',
  sourceKeys: ['main:flow:1'],
  sourceEventIds: [],
  topicKeys: [],
  mode: 'review',
  reason: null,
  approvedBy: null,
  approvedAt: null,
  delayedUntil: null,
  reviewChatId: null,
  reviewMessageId: null,
  validation: {
    ok: true,
    checkedAt: '',
    fingerprint: 'fingerprint',
    bodyHash: 'hash',
    violations: [],
  },
  createdAt: '2026-11-29T09:00:00.000Z',
  updatedAt: '2026-11-29T09:00:00.000Z',
};

const SNAPSHOT = {
  generatedAt: '2026-11-29T10:00:00.000Z',
  storage: 'available' as const,
  settings: { editorialEnabled: true, manualDay: false },
  lastRun: {
    id: 'run-1',
    status: 'completed' as const,
    startedAt: '2026-11-29T09:00:00.000Z',
    finishedAt: '2026-11-29T09:01:00.000Z',
    actorTelegramId: 42,
    sources: { flow: true, journal: false, temple: true },
    draftCount: 1,
    blockedCount: 0,
    skippedCount: 2,
    delivered: 0,
    failures: 0,
    error: null,
    mode: 'review' as const,
    publicSend: false as const,
    published: false as const,
  },
  lastRefresh: {
    id: 'refresh-1',
    status: 'completed' as const,
    startedAt: '2026-11-29T09:00:00.000Z',
    finishedAt: '2026-11-29T09:00:10.000Z',
    actorTelegramId: 42,
    sources: {
      flow: {
        key: 'flow' as const,
        status: 'success' as const,
        eventCount: 2,
        fetchedAt: '2026-11-29T09:00:10.000Z',
        lastSuccessAt: '2026-11-29T09:00:10.000Z',
        error: null,
      },
      journal: {
        key: 'journal' as const,
        status: 'empty' as const,
        eventCount: 0,
        fetchedAt: '2026-11-29T09:00:10.000Z',
        lastSuccessAt: '2026-11-29T09:00:10.000Z',
        error: null,
      },
      temple: {
        key: 'temple' as const,
        status: 'success' as const,
        eventCount: 1,
        fetchedAt: '2026-11-29T09:00:10.000Z',
        lastSuccessAt: '2026-11-29T09:00:10.000Z',
        error: null,
      },
    },
    eventCount: 3,
    storedEventCount: 3,
    error: null,
    mode: 'review' as const,
    publicSend: false as const,
    published: false as const,
  },
  activeRun: null,
  drafts: [DRAFT],
  journal: [
    {
      draftId: DRAFT.id,
      eventIds: [],
      channelKey: 'main',
      action: 'draft_created',
      status: 'draft',
      actor: 'system',
      actorTelegramId: null,
      reason: null,
      bodyHash: 'hash',
      metadata: {},
      createdAt: '2026-11-29T09:00:00.000Z',
    },
  ],
  sources: [
    {
      key: 'flow',
      eventCount: 2,
      lastEventAt: '2026-11-29T08:00:00.000Z',
      status: 'success' as const,
      lastFetchAt: '2026-11-29T09:00:10.000Z',
      lastSuccessAt: '2026-11-29T09:00:10.000Z',
      error: null,
    },
    {
      key: 'journal',
      eventCount: 0,
      lastEventAt: null,
      status: 'empty' as const,
      lastFetchAt: '2026-11-29T09:00:10.000Z',
      lastSuccessAt: '2026-11-29T09:00:10.000Z',
      error: null,
    },
    {
      key: 'temple',
      eventCount: 1,
      lastEventAt: '2026-11-28T00:00:00.000Z',
      status: 'success' as const,
      lastFetchAt: '2026-11-29T09:00:10.000Z',
      lastSuccessAt: '2026-11-29T09:00:10.000Z',
      error: null,
    },
  ],
  formats: [
    {
      format: 'daily_summary',
      state: 'ready' as const,
      reason: null,
      violations: [],
    },
    {
      format: 'flow_selection',
      state: 'skipped' as const,
      reason: 'fewer_than_two_eligible_items',
      violations: [],
    },
  ],
};

async function renderPage(searchParams: Record<string, string> = {}) {
  return renderToStaticMarkup(
    (await TelegramEditorialPage({ searchParams: Promise.resolve(searchParams) })) as never
  );
}

describe('Telegram Editorial owner page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdmin.mockResolvedValue({ id: 'owner-1', role: 'ADMIN' });
    access.isEditorialOwner.mockReturnValue(true);
    dashboard.loadEditorialDashboardSnapshot.mockResolvedValue(SNAPSHOT);
  });

  it('renders persisted settings, sources, format reasons and drafts', async () => {
    const html = await renderPage();

    expect(html).toContain('Редакционная комната.');
    expect(html).toContain('Цикл включён');
    expect(html).toContain('Сводка дня');
    expect(html).toContain('меньше двух подходящих публикаций Flow');
    expect(html).toContain('Пьеро · сводка дня');
    expect(html).toContain('Одобрить');
    expect(html).toContain('Создать черновик');
    expect(html).toContain('Обновить статус');
    expect(html).toContain('ручная публикация');
  });

  it('renders the useful empty state when there are no drafts', async () => {
    dashboard.loadEditorialDashboardSnapshot.mockResolvedValueOnce({
      ...SNAPSHOT,
      drafts: [],
      journal: [],
      lastRun: null,
    });

    const html = await renderPage();

    expect(html).toContain('Черновиков пока нет.');
    expect(html).toContain('Генераций ещё не было.');
    expect(html).toContain('Записей аудита пока нет.');
  });

  it('renders the English copy for ?lang=en', async () => {
    const html = await renderPage({ lang: 'en' });

    expect(html).toContain('The editorial room.');
    expect(html).toContain('Cycle enabled');
    expect(html).toContain('Create draft');
  });

  it('redirects a non-owner admin to 403 before reading editorial storage', async () => {
    access.isEditorialOwner.mockReturnValueOnce(false);

    await expect(renderPage()).rejects.toThrow('NEXT_REDIRECT');

    expect(navigation.redirect).toHaveBeenCalledWith('/403');
    expect(dashboard.loadEditorialDashboardSnapshot).not.toHaveBeenCalled();
  });

  it('renders a storage warning instead of fake values when storage fails', async () => {
    dashboard.loadEditorialDashboardSnapshot.mockRejectedValueOnce(new Error('missing table'));

    const html = await renderPage();

    expect(html).toContain('Хранилище редакционных данных недоступно');
    expect(html).not.toContain('Пьеро · сводка дня');
  });
});
