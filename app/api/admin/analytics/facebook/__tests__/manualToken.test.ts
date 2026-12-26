/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NextRequest } from 'next/server';

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(async () => ({ id: 'owner-1', role: 'ADMIN' })),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/meta/facebookConnection', () => ({
  saveFacebookPageConnection: jest.fn(async () => undefined),
}));

const { POST } = require('../manual-token/route') as {
  POST: (request: NextRequest) => Promise<Response>;
};
const connection = require('@/lib/meta/facebookConnection') as {
  saveFacebookPageConnection: jest.Mock;
};
const serverAuth = require('@/lib/serverAuth') as {
  requireAdminFromRequest: jest.Mock;
};

const PAGE_ID = '102399058341936';
const TOKEN = 'EAA-manual-page-token-for-tests-0123456789';
const originalFetch = global.fetch;

function request(pageId: string, token: string): NextRequest {
  const form = new FormData();
  form.set('page_id', pageId);
  form.set('access_token', token);
  return new NextRequest('https://www.merkurov.love/api/admin/analytics/facebook/manual-token', {
    method: 'POST',
    body: form,
  });
}

function graphFetch(meId: string) {
  return jest.fn(async (url: string) => {
    if (url.includes('/me?')) {
      return new Response(JSON.stringify({ id: meId, name: 'Page' }), { status: 200 });
    }
    return new Response(
      JSON.stringify({ id: PAGE_ID, name: 'Ретроградный Меркуров', link: 'https://fb.example' }),
      { status: 200 }
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'owner-1', role: 'ADMIN' });
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe('manual Facebook Page token', () => {
  it('verifies and stores a Page token, redirecting without the token', async () => {
    global.fetch = graphFetch(PAGE_ID) as unknown as typeof fetch;

    const response = await POST(request(PAGE_ID, TOKEN));

    expect(response.headers.get('location')).toContain('facebook=connected');
    expect(response.headers.get('location')).not.toContain(TOKEN);
    expect(connection.saveFacebookPageConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pageId: PAGE_ID,
        accessToken: TOKEN,
        connectedVia: 'manual_page_token',
      })
    );
  });

  it('rejects a user token whose /me is not the Page', async () => {
    global.fetch = graphFetch('100005606042836') as unknown as typeof fetch;

    const response = await POST(request(PAGE_ID, TOKEN));

    expect(response.headers.get('location')).toContain('reason=manual_token_not_page');
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();
  });

  it('rejects malformed input without calling Graph', async () => {
    const fetcher = jest.fn();
    global.fetch = fetcher as unknown as typeof fetch;

    const response = await POST(request('not-a-page', 'short'));

    expect(response.headers.get('location')).toContain('reason=manual_token_invalid');
    expect(fetcher).not.toHaveBeenCalled();
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();
  });
});
