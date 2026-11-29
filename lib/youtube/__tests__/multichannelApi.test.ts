/** @jest-environment node */

import { listMyChannels } from '../api';

type Call = { url: string; init: RequestInit };

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function channel(id: string, title: string) {
  return {
    id,
    snippet: { title, customUrl: `@${title.toLowerCase()}` },
    statistics: { subscriberCount: '10', viewCount: '100', videoCount: '2' },
    contentDetails: { relatedPlaylists: { uploads: `UU_${id}` } },
  };
}

describe('listMyChannels', () => {
  it('returns every channel on one Google account across pages, including Brand Accounts', async () => {
    const calls: Call[] = [];
    const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init: init ?? {} });
      const parsed = new URL(url);

      if (!parsed.searchParams.get('pageToken')) {
        return jsonResponse({
          items: [channel('UC_art', 'Merkurov Art'), channel('UC_brand', 'UNFRAMED')],
          nextPageToken: 'page-2',
        });
      }

      return jsonResponse({ items: [channel('UC_heart', 'Heart and Angel')] });
    });

    const result = await listMyChannels(
      { accessToken: 'access-token' },
      { fetchImpl: fetchImpl as never }
    );

    expect(result.truncated).toBe(false);
    expect(result.channels.map((item) => item.channelId)).toEqual([
      'UC_art',
      'UC_brand',
      'UC_heart',
    ]);
    expect(calls[0].url).toContain('mine=true');
    expect(calls[1].url).toContain('pageToken=page-2');
    expect(JSON.stringify(result)).not.toContain('access-token');
  });

  it('reports a truncated discovery instead of silently dropping later pages', async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse({
        items: [channel('UC_page', 'Page')],
        nextPageToken: 'never-ending',
      })
    );

    const result = await listMyChannels(
      { accessToken: 'access-token' },
      { fetchImpl: fetchImpl as never, maxPages: 3 }
    );

    expect(result.truncated).toBe(true);
    expect(result.channels).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('returns an empty list when the grant exposes no channels', async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ items: [] }));

    const result = await listMyChannels(
      { accessToken: 'access-token' },
      { fetchImpl: fetchImpl as never }
    );

    expect(result).toEqual({ channels: [], truncated: false });
  });

  it('retries a transient upstream failure without losing the listing', async () => {
    let attempts = 0;
    const fetchImpl = jest.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(JSON.stringify({ error: { message: 'temporary' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return jsonResponse({ items: [channel('UC_art', 'Merkurov Art')] });
    });

    const result = await listMyChannels(
      { accessToken: 'access-token' },
      { fetchImpl: fetchImpl as never, retries: 1 }
    );

    expect(attempts).toBe(2);
    expect(result.channels.map((item) => item.channelId)).toEqual(['UC_art']);
    expect(JSON.stringify(result)).not.toContain('access-token');
  });

  it('refuses an unauthenticated channel listing', async () => {
    await expect(listMyChannels({ accessToken: null })).rejects.toMatchObject({
      code: 'needs_reauthorization',
    });
  });
});
