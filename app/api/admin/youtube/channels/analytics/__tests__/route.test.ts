/** @jest-environment node */

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/youtube/channelAnalytics', () => ({
  getProjectChannelAnalytics: jest.fn(),
}));

jest.mock('@/lib/youtube/channels', () => ({
  isYouTubeProjectSlug: (value: unknown) =>
    ['art-engine', 'unframed', 'pierrot', 'heart-and-angel'].includes(String(value)),
}));

const { GET } = require('../route') as {
  GET: (request: Request) => Promise<Response>;
};
const serverAuth = require('@/lib/serverAuth') as {
  requireAdminFromRequest: jest.Mock;
};
const channelAnalytics = require('@/lib/youtube/channelAnalytics') as {
  getProjectChannelAnalytics: jest.Mock;
};
const { YouTubeError } = require('@/lib/youtube/types') as {
  YouTubeError: new (input: Record<string, unknown>) => Error;
};

function request(query = 'project=unframed&start=2026-10-31&end=2026-11-27&fresh=1') {
  return new Request(`https://www.merkurov.love/api/admin/youtube/channels/analytics?${query}`);
}

beforeEach(() => {
  jest.clearAllMocks();
  serverAuth.requireAdminFromRequest.mockResolvedValue({
    id: 'owner-1',
    email: 'owner@example.com',
    role: 'ADMIN',
  });
});

describe('project channel analytics route', () => {
  it('returns group diagnostics without tokens or response cookies', async () => {
    channelAnalytics.getProjectChannelAnalytics.mockResolvedValueOnce({
      bound: true,
      projectSlug: 'unframed',
      channel: { id: 'UC_unframed' },
      connection: { googleAccountEmail: 'owner@example.com', status: 'connected' },
      metrics: [],
      impressions: [],
      topVideos: [],
      series: [],
      diagnostics: [
        {
          group: 'channel_totals',
          label: 'Канальные итоги',
          status: 'error',
          metrics: ['views'],
          httpStatus: 403,
          googleReason: 'permissionDenied',
          googleMessage: 'The caller does not have permission',
          stage: 'analytics.reports',
          rowCount: null,
          columnHeaders: [],
          responseHeaders: { 'content-type': 'application/json' },
          message: 'HTTP 403',
        },
      ],
      limitations: [],
    });

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.report.diagnostics[0]).toMatchObject({
      group: 'channel_totals',
      httpStatus: 403,
      googleReason: 'permissionDenied',
    });
    expect(JSON.stringify(body)).not.toMatch(/access_token|refresh_token|token_ciphertext|Bearer/i);
  });

  it('returns safe error diagnostics with an explicit HTTP status', async () => {
    channelAnalytics.getProjectChannelAnalytics.mockRejectedValueOnce(
      new YouTubeError({
        code: 'resource_not_found',
        message: 'Привязка проекта к YouTube-каналу повреждена или устарела.',
        stage: 'binding',
        details: {
          stage: 'binding',
          googleReason: 'binding_mismatch',
          httpStatus: null,
          responseHeaders: {},
        },
      })
    );

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toMatchObject({
      error: 'resource_not_found',
      diagnostics: {
        stage: 'binding',
        googleReason: 'binding_mismatch',
      },
    });
    expect(JSON.stringify(body)).not.toMatch(/access_token|refresh_token|Bearer/i);
  });
});
