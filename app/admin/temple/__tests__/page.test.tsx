/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

const mockRequireAdmin = jest.fn();
const mockGetClient = jest.fn(() => ({ service: true }));
const mockLoadSnapshot = jest.fn();

jest.mock('@/lib/serverAuth', () => ({
  requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
  getServerSupabaseClient: (...args: unknown[]) => mockGetClient(...args),
}));

jest.mock('@/lib/temple/audience.server', () => ({
  loadTempleAudienceSnapshot: (...args: unknown[]) => mockLoadSnapshot(...args),
}));

const { default: TempleAudiencePage } = require('../page') as {
  default: (props: { searchParams?: Promise<Record<string, string>> }) => Promise<unknown>;
};

const EMPTY_BREAKDOWN = {
  visitors: 0,
  sessions: 0,
  pageViews: 0,
  ritualStarts: 0,
  ritualCompletions: 0,
};

function snapshot() {
  return {
    report: {
      since: '2026-11-23T00:00:00.000Z',
      until: '2026-11-30T00:00:00.000Z',
      windowDays: 7,
      uniqueVisitors: 5,
      sessions: 7,
      pageViews: 11,
      ritualStarts: 2,
      ritualCompletions: 1,
      tributeCompletions: 3,
      conversionRate: 0.5,
      returningVisitors: 1,
      d1ReturningVisitors: 1,
      d7ReturningVisitors: 0,
      byChannel: {
        web: { ...EMPTY_BREAKDOWN, visitors: 3, sessions: 4, pageViews: 6 },
        telegram: {
          ...EMPTY_BREAKDOWN,
          visitors: 2,
          sessions: 3,
          pageViews: 5,
          ritualCompletions: 1,
        },
      },
      bySource: {},
      byRitual: {
        MEDITATION: { starts: 1, completions: 1 },
        TRIBUTE: { starts: 0, completions: 3 },
      },
      trends: {
        daily: {
          available: true,
          granularity: 'day',
          reliableSince: '2026-11-24T00:00:00.000Z',
          points: [
            {
              key: '2026-11-24',
              since: '2026-11-24T00:00:00.000Z',
              until: '2026-11-25T00:00:00.000Z',
              activeVisitors: 2,
              newVisitors: 1,
              sessions: 2,
              pageViews: 3,
              ritualStarts: 1,
              ritualCompletions: 0,
              byChannel: {
                web: { ...EMPTY_BREAKDOWN, sessions: 1 },
                telegram: { ...EMPTY_BREAKDOWN, sessions: 1 },
              },
            },
          ],
        },
        monthly: {
          available: true,
          granularity: 'month',
          reliableSince: '2026-11-24T00:00:00.000Z',
          points: [],
        },
      },
      ritualDefinitions: {
        MEDITATION: 'Calm definition',
        TRIBUTE: 'Tribute definition',
      },
      reliableSince: '2026-11-24T00:00:00.000Z',
      methodology: 'method',
    },
    telegram: {
      available: true,
      totalProfiles: 13,
      active: { day: 2, week: 4, month: 9 },
      newProfiles: {
        available: false,
        sourceField: null,
        reliableSince: null,
        coveredProfiles: 0,
        daily: [],
        monthly: [],
        reason: 'No first-seen timestamp.',
      },
      baseline: {
        totalProfiles: 13,
        telegramEntryRecords: 287,
        capturedOn: '2026-11-30',
        note: 'Audit baseline evidence.',
      },
      methodology: 'telegram method',
    },
    sources: {
      analyticsEvents: true,
      telegramProfiles: true,
      tributeLedger: true,
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireAdmin.mockResolvedValue({ id: 'owner', role: 'ADMIN' });
  mockLoadSnapshot.mockResolvedValue(snapshot());
});

describe('owner-only Temple audience page', () => {
  it('requires an admin before loading private sources', async () => {
    const element = await TempleAudiencePage({ searchParams: Promise.resolve({ days: '7' }) });

    expect(mockRequireAdmin).toHaveBeenCalledTimes(1);
    expect(mockLoadSnapshot).toHaveBeenCalledWith(expect.anything(), { windowDays: 7 });
    expect(element).toBeTruthy();
  });

  it('renders totals, surface split, Tribute and historical gaps', async () => {
    const html = renderToStaticMarkup(
      (await TempleAudiencePage({ searchParams: Promise.resolve({ days: '7' }) })) as never
    );

    expect(html).toContain('Всего профилей Telegram');
    expect(html).toContain('13');
    expect(html).toContain('Активные 7 дней');
    expect(html).toContain('Telegram Mini App');
    expect(html).toContain('Tribute');
    expect(html).toContain('287');
    expect(html).not.toContain('telegram_id');
    expect(html).not.toContain('100200300');
  });

  it('degrades to a clear message when every source is unavailable', async () => {
    mockLoadSnapshot.mockRejectedValueOnce(new Error('database unavailable'));

    const html = renderToStaticMarkup(
      (await TempleAudiencePage({ searchParams: Promise.resolve({}) })) as never
    );

    expect(html).toContain('Аудитория недоступна');
    expect(html).toContain('не влияет на вход в Temple');
  });
});
