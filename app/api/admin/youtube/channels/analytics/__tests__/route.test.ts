/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/youtube/channels', () => ({
  isYouTubeProjectSlug: (value: unknown) =>
    ['art-engine', 'unframed', 'pierrot', 'heart-and-angel'].includes(String(value)),
}));

jest.mock('@/lib/youtube/channelAnalytics', () => ({
  getProjectChannelAnalytics: jest.fn(),
}));

const { GET } = require('../route') as { GET: (request: Request) => Promise<Response> };
const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const analytics = require('@/lib/youtube/channelAnalytics') as {
  getProjectChannelAnalytics: jest.Mock;
};
const { YouTubeError } = require('@/lib/youtube/types') as {
  YouTubeError: typeof import('@/lib/youtube/types').YouTubeError;
};

function analyticsRequest(query = 'project=unframed&start=2026-10-31&end=2026-11-27') {
  return new Request(`https://www.merkurov.love/api/admin/youtube/channels/analytics?${query}`);
}

beforeEach(() => {
  jest.clearAllMocks();
  serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'owner-1', role: 'ADMIN' });
});

describe('GET /api/admin/youtube/channels/analytics', () => {
  it('rejects visitors', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await GET(analyticsRequest());

    expect(response.status).toBe(401);
  });

  it('rejects an unknown project before any upstream call', async () => {
    const response = await GET(analyticsRequest('project=unknown'));

    expect(response.status).toBe(400);
    expect(analytics.getProjectChannelAnalytics).not.toHaveBeenCalled();
  });

  it('returns the bound report with no-store headers', async () => {
    analytics.getProjectChannelAnalytics.mockResolvedValueOnce({
      bound: true,
      projectSlug: 'unframed',
      metrics: [],
    });

    const response = await GET(analyticsRequest());
    const payload = (await response.json()) as { ok?: boolean; report?: unknown };

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(payload.ok).toBe(true);
    expect(payload.report).toEqual(expect.objectContaining({ bound: true }));
  });

  it('exposes only safe upstream diagnostics when analytics throws', async () => {
    analytics.getProjectChannelAnalytics.mockRejectedValueOnce(
      new YouTubeError({
        code: 'insufficient_permissions',
        message: 'missing permission',
        status: 403,
        stage: 'analytics.reports',
        details: {
          httpStatus: 403,
          stage: 'analytics.reports',
          googleReason: 'forbidden',
          googleMessage: 'The request cannot be completed because the channel is not owned.',
          responseHeaders: { 'content-type': 'application/json' },
          rowCount: 0,
          columnHeaders: ['views'],
        },
      })
    );

    const response = await GET(analyticsRequest());
    const payload = (await response.json()) as {
      error?: string;
      diagnostics?: Record<string, unknown>;
    };
    const serialized = JSON.stringify(payload);

    expect(response.status).toBe(502);
    expect(payload.error).toBe('insufficient_permissions');
    expect(payload.diagnostics).toEqual(
      expect.objectContaining({
        httpStatus: 403,
        googleReason: 'forbidden',
        stage: 'analytics.reports',
        rowCount: 0,
      })
    );
    expect(serialized).not.toMatch(/access_token|refresh_token|Bearer\s/);
  });
});
