/** @jest-environment node */

jest.mock('../channels', () => ({
  resolveProjectChannel: jest.fn(),
  loadChannelAccessToken: jest.fn(),
}));

jest.mock('../api', () => ({
  fetchChannelResource: jest.fn(),
  fetchVideoResources: jest.fn(),
  listMyChannels: jest.fn(),
  runAnalyticsReport: jest.fn(),
}));

import {
  clearChannelAnalyticsCache,
  getProjectChannelAnalytics,
  mapTopVideos,
} from '../channelAnalytics';
import { YouTubeError } from '../types';

const channelsModule = require('../channels') as {
  resolveProjectChannel: jest.Mock;
  loadChannelAccessToken: jest.Mock;
};
const apiModule = require('../api') as {
  fetchChannelResource: jest.Mock;
  fetchVideoResources: jest.Mock;
  listMyChannels: jest.Mock;
  runAnalyticsReport: jest.Mock;
};

const store = {} as never;

function setup() {
  channelsModule.resolveProjectChannel.mockImplementation(
    async (_store: unknown, _ownerId: string, projectSlug: string) => ({
      binding: {
        id: 'binding-1',
        projectSlug,
        channelRecordId: 'channel-record-1',
        channelId: 'UC_art',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_art',
        title: 'Merkurov Art',
        handle: '@merkurov-art',
        uploadsPlaylistId: 'UU_art',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 10,
        viewCount: 100,
        videoCount: 2,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'Merckurov@gmail.com',
        googleAccountName: 'Merkurov',
        status: 'connected',
        scopes: [],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    })
  );
  channelsModule.loadChannelAccessToken.mockResolvedValue({
    accessToken: 'access-token',
    channel: {
      id: 'channel-record-1',
      connectionId: 'connection-1',
      channelId: 'UC_art',
      title: 'Merkurov Art',
      handle: '@merkurov-art',
      uploadsPlaylistId: 'UU_art',
      thumbnailUrl: null,
      status: 'active',
      hiddenSubscriberCount: false,
      subscriberCount: 10,
      viewCount: 100,
      videoCount: 2,
      lastSyncedAt: null,
    },
    connection: {
      id: 'connection-1',
      googleAccountId: 'google-1',
      googleAccountEmail: 'Merckurov@gmail.com',
      googleAccountName: 'Merkurov',
      status: 'connected',
      scopes: [],
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastCheckedAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      hasRefreshToken: true,
    },
  });
  apiModule.listMyChannels.mockResolvedValue({
    channels: [
      {
        channelId: 'UC_art',
        title: 'Merkurov Art',
        handle: '@merkurov-art',
        uploadsPlaylistId: 'UU_art',
        thumbnailUrl: null,
        hiddenSubscriberCount: false,
        subscriberCount: 10,
        viewCount: 100,
        videoCount: 2,
      },
      {
        channelId: 'UC_unframed',
        title: 'UNFRAMED TV',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
      },
    ],
    truncated: false,
  });
  apiModule.fetchChannelResource.mockResolvedValue({
    id: 'UC_art',
    title: 'Merkurov Art',
    handle: '@merkurov-art',
    uploadsPlaylistId: 'UU_art',
    subscribers: 10,
    views: 100,
    videoCount: 2,
    hiddenSubscriberCount: false,
  });
  apiModule.fetchVideoResources.mockResolvedValue([
    {
      id: 'video_1',
      title: 'One video',
      publishedAt: null,
      durationSeconds: 60,
      views: 1,
      likes: 0,
      comments: 0,
      isShort: true,
    },
  ]);

  apiModule.runAnalyticsReport.mockImplementation(
    async (_auth: unknown, query: { metrics: string[]; dimensions?: string[] }) => {
      if (query.metrics.includes('videoThumbnailImpressions')) {
        throw new Error('unsupported metric');
      }
      if (query.dimensions?.includes('video')) {
        return {
          headers: [
            'video',
            'views',
            'estimatedMinutesWatched',
            'averageViewDuration',
            'likes',
            'comments',
          ],
          rows: [
            {
              date: null,
              dimensions: { video: 'video_1' },
              metrics: {
                views: 50,
                estimatedMinutesWatched: 12,
                averageViewDuration: 30,
                likes: 3,
                comments: 1,
              },
            },
          ],
          totals: { views: 50 },
        };
      }
      if (query.dimensions?.includes('day')) {
        return {
          headers: ['day', 'views', 'estimatedMinutesWatched'],
          rows: [
            {
              date: '2026-11-01',
              dimensions: { day: '2026-11-01' },
              metrics: { views: 20, estimatedMinutesWatched: 4 },
            },
          ],
          totals: { views: 20 },
        };
      }
      return {
        headers: [
          'views',
          'estimatedMinutesWatched',
          'averageViewDuration',
          'averageViewPercentage',
          'subscribersGained',
          'subscribersLost',
          'likes',
          'comments',
          'shares',
        ],
        rows: [],
        totals: {
          views: 120,
          estimatedMinutesWatched: 30,
          averageViewDuration: 42,
          averageViewPercentage: 55,
          subscribersGained: 4,
          subscribersLost: 1,
          likes: 9,
          comments: 2,
          shares: 1,
        },
      };
    }
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  clearChannelAnalyticsCache();
  setup();
});

describe('project channel analytics', () => {
  it('returns real metrics, top videos and an explicit unavailable state for impressions', async () => {
    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'art-engine',
      start: '2026-11-01',
      end: '2026-11-30',
      now: new Date('2026-12-01T00:00:00.000Z'),
    });

    expect(report.bound).toBe(true);
    if (!report.bound) throw new Error('expected bound report');

    expect(report.channel.id).toBe('UC_art');
    expect(report.metrics.find((item) => item.key === 'views')).toMatchObject({
      value: 120,
      available: true,
    });
    expect(report.impressions.every((item) => item.value === null)).toBe(true);
    expect(report.impressions.every((item) => Boolean(item.unavailableReason))).toBe(true);
    expect(report.topVideos[0]).toMatchObject({
      videoId: 'video_1',
      title: 'One video',
      views: 50,
    });
    expect(report.series).toEqual([{ date: '2026-11-01', views: 20, watchMinutes: 4 }]);
    expect(report.limitations.join(' ')).toContain('не подменены нулями');
    expect(JSON.stringify(report)).not.toContain('access-token');
  });

  it('serves a repeated period from cache and bypasses it with fresh=true', async () => {
    await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'art-engine',
      start: '2026-11-01',
      end: '2026-11-30',
    });
    const callsAfterFirst = apiModule.runAnalyticsReport.mock.calls.length;

    const cached = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'art-engine',
      start: '2026-11-01',
      end: '2026-11-30',
    });

    expect(cached.bound).toBe(true);
    if (cached.bound) expect(cached.cached).toBe(true);
    expect(apiModule.runAnalyticsReport).toHaveBeenCalledTimes(callsAfterFirst);

    await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'art-engine',
      start: '2026-11-01',
      end: '2026-11-30',
      fresh: true,
    });

    expect(apiModule.runAnalyticsReport.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it('never reuses a cached report after the project is rebound to another channel', async () => {
    const first = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-11-01',
      end: '2026-11-30',
    });
    expect(first.bound).toBe(true);
    if (first.bound) expect(first.channel.id).toBe('UC_art');

    const callsAfterFirst = apiModule.runAnalyticsReport.mock.calls.length;
    const original = channelsModule.resolveProjectChannel.getMockImplementation();

    channelsModule.resolveProjectChannel.mockResolvedValue({
      binding: {
        id: 'binding-2',
        projectSlug: 'unframed',
        channelRecordId: 'channel-record-2',
        channelId: 'UC_unframed',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-2',
        connectionId: 'connection-2',
        channelId: 'UC_unframed',
        title: 'UNFRAMED',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-2',
        googleAccountId: 'google-2',
        googleAccountEmail: 'unframed@example.com',
        googleAccountName: 'UNFRAMED',
        status: 'connected',
        scopes: [],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });
    channelsModule.loadChannelAccessToken.mockResolvedValueOnce({
      accessToken: 'access-token-b',
      channel: {
        id: 'channel-record-2',
        connectionId: 'connection-2',
        channelId: 'UC_unframed',
        title: 'UNFRAMED',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-2',
        googleAccountId: 'google-2',
        googleAccountEmail: 'unframed@example.com',
        googleAccountName: 'UNFRAMED',
        status: 'connected',
        scopes: [],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });

    const rebound = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-11-01',
      end: '2026-11-30',
    });

    expect(rebound.bound).toBe(true);
    if (rebound.bound) {
      expect(rebound.channel.id).toBe('UC_unframed');
      expect(rebound.cached).toBe(false);
    }
    expect(apiModule.runAnalyticsReport.mock.calls.length).toBeGreaterThan(callsAfterFirst);

    if (original) channelsModule.resolveProjectChannel.mockImplementation(original);
  });

  it('returns an unbound state instead of inventing data for an unbound project', async () => {
    channelsModule.resolveProjectChannel.mockResolvedValueOnce(null);

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-11-01',
      end: '2026-11-30',
    });

    expect(report).toMatchObject({ bound: false, projectSlug: 'unframed' });
    expect(apiModule.runAnalyticsReport).not.toHaveBeenCalled();
  });

  it('maps null metric values without turning them into zeros', () => {
    const rows = mapTopVideos([
      {
        date: null,
        dimensions: { video: 'video_2' },
        metrics: { views: null, estimatedMinutesWatched: null },
      },
    ]);

    expect(rows[0]).toMatchObject({
      videoId: 'video_2',
      views: null,
      watchMinutes: null,
      title: null,
    });
  });

  it('keeps an empty 200 response as unavailable and a real zero as 0', async () => {
    apiModule.runAnalyticsReport.mockImplementation(
      async (_auth: unknown, query: { metrics: string[]; dimensions?: string[] }) => {
        if (query.dimensions?.includes('video') || query.dimensions?.includes('day')) {
          return {
            headers: query.dimensions?.includes('day') ? ['day', 'views'] : ['video', 'views'],
            rows: [],
            totals: {},
            diagnostics: {
              httpStatus: 200,
              stage: 'analytics.reports',
              responseHeaders: { 'content-type': 'application/json' },
              rowCount: 0,
              columnHeaders: query.dimensions?.includes('day')
                ? ['day', 'views']
                : ['video', 'views'],
            },
          };
        }

        if (query.metrics.includes('videoThumbnailImpressions')) {
          return {
            headers: query.metrics,
            rows: [],
            totals: Object.fromEntries(query.metrics.map((metric) => [metric, null])),
            diagnostics: {
              httpStatus: 200,
              stage: 'analytics.reports',
              responseHeaders: {},
              rowCount: 0,
              columnHeaders: query.metrics,
            },
          };
        }

        return {
          headers: query.metrics,
          rows: [],
          totals: Object.fromEntries(query.metrics.map((metric) => [metric, null])),
          diagnostics: {
            httpStatus: 200,
            stage: 'analytics.reports',
            responseHeaders: {},
            rowCount: 0,
            columnHeaders: query.metrics,
          },
        };
      }
    );

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
      now: new Date('2026-11-29T00:00:00.000Z'),
    });

    expect(report.bound).toBe(true);
    if (!report.bound) return;

    expect(report.metrics.every((item) => item.value === null)).toBe(true);
    expect(report.metrics.every((item) => item.available === false)).toBe(true);
    expect(report.metrics.every((item) => Boolean(item.unavailableReason))).toBe(true);
    expect(report.diagnostics.find((item) => item.group === 'channel_totals')?.status).toBe(
      'empty'
    );
    expect(report.diagnostics.find((item) => item.group === 'daily_series')?.rowCount).toBe(0);
    expect(report.limitations.join(' ')).toContain('это не ноль');

    apiModule.runAnalyticsReport.mockImplementation(
      async (_auth: unknown, query: { metrics: string[] }) => {
        if (query.metrics.includes('videoThumbnailImpressions')) {
          throw new YouTubeError({
            code: 'invalid_request',
            message: 'YouTube rejected the report parameters.',
            status: 400,
            stage: 'analytics.reports',
          });
        }

        return {
          headers: query.metrics,
          rows: [],
          totals: Object.fromEntries(query.metrics.map((metric) => [metric, 0])),
          diagnostics: {
            httpStatus: 200,
            stage: 'analytics.reports',
            responseHeaders: {},
            rowCount: 1,
            columnHeaders: query.metrics,
          },
        };
      }
    );

    const zeroReport = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
      fresh: true,
    });

    expect(zeroReport.bound).toBe(true);
    if (!zeroReport.bound) return;
    expect(zeroReport.metrics.find((item) => item.key === 'views')).toMatchObject({
      value: 0,
      available: true,
    });
    expect(zeroReport.metrics.find((item) => item.key === 'likes')).toMatchObject({
      value: 0,
      available: true,
    });
  });

  it('reports a missing yt-analytics.readonly scope with the real 403 reason and never a zero', async () => {
    channelsModule.resolveProjectChannel.mockResolvedValueOnce({
      binding: {
        id: 'binding-1',
        projectSlug: 'unframed',
        channelRecordId: 'channel-record-1',
        channelId: 'UC_unframed',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: [
          'https://www.googleapis.com/auth/youtube.readonly',
          'https://www.googleapis.com/auth/youtube.force-ssl',
        ],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });
    channelsModule.loadChannelAccessToken.mockResolvedValueOnce({
      accessToken: 'secret-access-token',
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: [
          'https://www.googleapis.com/auth/youtube.readonly',
          'https://www.googleapis.com/auth/youtube.force-ssl',
        ],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });
    apiModule.runAnalyticsReport.mockRejectedValue(
      new YouTubeError({
        code: 'insufficient_permissions',
        message:
          'The Google account does not grant the required YouTube read-only access to this channel.',
        status: 403,
        stage: 'analytics.reports',
        requiredScopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
        details: {
          httpStatus: 403,
          stage: 'analytics.reports',
          googleReason: 'permissionDenied',
          googleMessage: 'The caller does not have permission',
          responseHeaders: {
            'content-type': 'application/json',
            'x-goog-request-id': 'request-403',
          },
        },
      })
    );

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
    });

    expect(report.bound).toBe(true);
    if (!report.bound) return;

    const views = report.metrics.find((item) => item.key === 'views');
    expect(views?.value).toBeNull();
    expect(views?.available).toBe(false);
    expect(views?.unavailableReason).toContain('HTTP 403');
    expect(views?.unavailableReason).toContain('permissionDenied');
    expect(views?.unavailableReason).toContain('yt-analytics.readonly');
    expect(report.limitations.join(' ')).toContain('yt-analytics.readonly');
    expect(report.diagnostics[0]).toMatchObject({
      group: 'channel_totals',
      status: 'error',
      httpStatus: 403,
      googleReason: 'permissionDenied',
    });
    expect(JSON.stringify(report)).not.toContain('secret-access-token');
  });

  it('refuses a stale binding instead of querying a different channel', async () => {
    channelsModule.resolveProjectChannel.mockResolvedValueOnce({
      binding: {
        id: 'binding-1',
        projectSlug: 'unframed',
        channelRecordId: 'channel-record-1',
        channelId: 'UC_other',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: [],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });

    await expect(
      getProjectChannelAnalytics({
        store,
        ownerId: 'owner-1',
        projectSlug: 'unframed',
        start: '2026-10-31',
        end: '2026-11-27',
      })
    ).rejects.toMatchObject({ code: 'resource_not_found', stage: 'binding' });
    expect(apiModule.runAnalyticsReport).not.toHaveBeenCalled();
  });

  it('splits a 400 invalid-metric report and keeps the compatible metrics', async () => {
    apiModule.runAnalyticsReport.mockImplementation(
      async (_auth: unknown, query: { metrics: string[]; dimensions?: string[] }) => {
        if (query.metrics.includes('shares')) {
          throw new YouTubeError({
            code: 'invalid_request',
            message: 'YouTube rejected the report parameters.',
            status: 400,
            stage: 'analytics.reports',
            details: {
              httpStatus: 400,
              stage: 'analytics.reports',
              googleReason: 'invalidMetric',
              googleMessage: 'The query is not supported.',
              responseHeaders: {},
            },
          });
        }

        if (query.dimensions?.includes('video') || query.dimensions?.includes('day')) {
          return {
            headers: query.dimensions,
            rows: [],
            totals: {},
          };
        }

        return {
          headers: query.metrics,
          rows: [],
          totals: Object.fromEntries(query.metrics.map((metric) => [metric, 5])),
        };
      }
    );

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
    });

    expect(report.bound).toBe(true);
    if (!report.bound) return;

    expect(report.metrics.find((item) => item.key === 'views')).toMatchObject({
      value: 5,
      available: true,
    });
    expect(report.metrics.find((item) => item.key === 'likes')).toMatchObject({
      value: 5,
      available: true,
    });
    expect(report.metrics.find((item) => item.key === 'shares')).toMatchObject({
      value: null,
      available: false,
    });
    expect(report.metrics.find((item) => item.key === 'shares')?.unavailableReason).toContain(
      'HTTP 400'
    );
    expect(apiModule.runAnalyticsReport.mock.calls.length).toBeGreaterThan(1);
  });

  it('diagnoses totals, impressions, top-video and daily-series independently', async () => {
    apiModule.runAnalyticsReport.mockImplementation(
      async (_auth: unknown, query: { metrics: string[]; dimensions?: string[] }) => {
        if (query.metrics.includes('videoThumbnailImpressions')) {
          throw new YouTubeError({
            code: 'invalid_request',
            message: 'YouTube rejected the report parameters.',
            status: 400,
            stage: 'analytics.reports',
            details: {
              httpStatus: 400,
              stage: 'analytics.reports',
              googleReason: 'invalidMetric',
              googleMessage: 'The query is not supported.',
              responseHeaders: {},
            },
          });
        }

        if (query.dimensions?.includes('video')) {
          throw new YouTubeError({
            code: 'upstream_error',
            message: 'YouTube returned a temporary server error.',
            status: 500,
            stage: 'analytics.reports',
          });
        }

        if (query.dimensions?.includes('day')) {
          return { headers: ['day', 'views'], rows: [], totals: {} };
        }

        return {
          headers: query.metrics,
          rows: [],
          totals: Object.fromEntries(query.metrics.map((metric) => [metric, 7])),
        };
      }
    );

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
    });

    expect(report.bound).toBe(true);
    if (!report.bound) return;

    expect(report.metrics.find((item) => item.key === 'views')?.value).toBe(7);

    const thumbnailImpressions = report.impressions.find(
      (item) => item.key === 'videoThumbnailImpressions'
    );
    expect(thumbnailImpressions).toMatchObject({ value: null, available: false });
    expect(thumbnailImpressions?.unavailableReason).toContain('HTTP 400');
    expect(thumbnailImpressions?.unavailableReason).toContain('invalidMetric');
    // The compatible CTR metric survives the split; only the rejected metric is null.
    expect(
      report.impressions.find((item) => item.key === 'videoThumbnailImpressionsClickRate')
    ).toMatchObject({ value: 7, available: true });
    expect(report.topVideos).toEqual([]);
    expect(report.series).toEqual([]);

    const byGroup = new Map(report.diagnostics.map((item) => [item.group, item]));
    expect(byGroup.get('channel_totals')).toMatchObject({ status: 'ok', httpStatus: 200 });
    expect(
      report.diagnostics.some(
        (item) =>
          item.group === 'impressions' &&
          item.status === 'error' &&
          item.httpStatus === 400 &&
          item.googleReason === 'invalidMetric'
      )
    ).toBe(true);
    expect(byGroup.get('top_videos')).toMatchObject({ status: 'error', httpStatus: 500 });
    expect(byGroup.get('daily_series')).toMatchObject({ status: 'empty', rowCount: 0 });
  });

  it('splits an incompatible impressions group and keeps the supported metric', async () => {
    apiModule.runAnalyticsReport.mockImplementation(
      async (_auth: unknown, query: { metrics: string[]; dimensions?: string[] }) => {
        if (query.metrics.includes('videoThumbnailImpressionsClickRate')) {
          throw new YouTubeError({
            code: 'invalid_request',
            message: 'YouTube rejected the report parameters.',
            status: 400,
            stage: 'analytics.reports',
            details: {
              httpStatus: 400,
              stage: 'analytics.reports',
              googleReason: 'invalidMetric',
              googleMessage: 'The query is not supported.',
              responseHeaders: {},
            },
          });
        }

        if (query.metrics.includes('videoThumbnailImpressions')) {
          return {
            headers: ['videoThumbnailImpressions'],
            rows: [],
            totals: { videoThumbnailImpressions: 1234 },
          };
        }

        if (query.dimensions?.includes('video') || query.dimensions?.includes('day')) {
          return { headers: query.dimensions, rows: [], totals: {} };
        }

        return {
          headers: query.metrics,
          rows: [],
          totals: Object.fromEntries(query.metrics.map((metric) => [metric, 5])),
        };
      }
    );

    const report = await getProjectChannelAnalytics({
      store,
      ownerId: 'owner-1',
      projectSlug: 'unframed',
      start: '2026-10-31',
      end: '2026-11-27',
    });

    expect(report.bound).toBe(true);
    if (!report.bound) return;

    expect(report.metrics.find((item) => item.key === 'views')).toMatchObject({
      value: 5,
      available: true,
    });
    expect(
      report.impressions.find((item) => item.key === 'videoThumbnailImpressions')
    ).toMatchObject({
      value: 1234,
      available: true,
    });
    expect(
      report.impressions.find((item) => item.key === 'videoThumbnailImpressionsClickRate')
    ).toMatchObject({
      value: null,
      available: false,
    });
    expect(
      report.impressions.find((item) => item.key === 'videoThumbnailImpressionsClickRate')
        ?.unavailableReason
    ).toContain('HTTP 400');

    const impressionDiagnostics = report.diagnostics.filter((item) => item.group === 'impressions');
    expect(impressionDiagnostics.some((item) => item.status === 'ok')).toBe(true);
    expect(impressionDiagnostics.some((item) => item.status === 'error')).toBe(true);
  });

  it('fails closed when the active token does not own the bound channel', async () => {
    channelsModule.resolveProjectChannel.mockResolvedValueOnce({
      binding: {
        id: 'binding-1',
        projectSlug: 'unframed',
        channelRecordId: 'channel-record-1',
        channelId: 'UC_unframed',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED TV',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });
    channelsModule.loadChannelAccessToken.mockResolvedValueOnce({
      accessToken: 'access-token',
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED TV',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });
    apiModule.listMyChannels.mockResolvedValueOnce({
      channels: [
        {
          channelId: 'UC_other',
          title: 'Another channel',
          handle: '@another',
          uploadsPlaylistId: 'UU_other',
          thumbnailUrl: null,
          hiddenSubscriberCount: false,
          subscriberCount: 1,
          viewCount: 1,
          videoCount: 1,
        },
      ],
      truncated: false,
    });

    await expect(
      getProjectChannelAnalytics({
        store,
        ownerId: 'owner-1',
        projectSlug: 'unframed',
        start: '2026-10-31',
        end: '2026-11-27',
      })
    ).rejects.toMatchObject({
      code: 'resource_not_found',
      stage: 'binding',
      details: {
        stage: 'binding',
        googleReason: 'account_channel_mismatch',
      },
    });
    expect(apiModule.runAnalyticsReport).not.toHaveBeenCalled();
  });

  it('rejects a binding whose stored channel_id is empty or points to another channel', async () => {
    channelsModule.resolveProjectChannel.mockResolvedValueOnce({
      binding: {
        id: 'binding-1',
        projectSlug: 'unframed',
        channelRecordId: 'channel-record-1',
        channelId: '',
        isActive: true,
        updatedAt: null,
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        title: 'UNFRAMED TV',
        handle: '@unframed-tv',
        uploadsPlaylistId: 'UU_unframed',
        thumbnailUrl: null,
        status: 'active',
        hiddenSubscriberCount: false,
        subscriberCount: 1,
        viewCount: 2,
        videoCount: 3,
        lastSyncedAt: null,
      },
      connection: {
        id: 'connection-1',
        googleAccountId: 'google-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: [],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastCheckedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    });

    await expect(
      getProjectChannelAnalytics({
        store,
        ownerId: 'owner-1',
        projectSlug: 'unframed',
        start: '2026-10-31',
        end: '2026-11-27',
      })
    ).rejects.toMatchObject({
      code: 'resource_not_found',
      stage: 'binding',
      details: { googleReason: 'binding_mismatch' },
    });
    expect(apiModule.runAnalyticsReport).not.toHaveBeenCalled();
  });
});
