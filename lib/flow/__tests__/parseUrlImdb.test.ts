/** @jest-environment node */

import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { parseUrl } from '../parseUrl';

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function suggestion(body: Record<string, unknown>): Response {
  return jsonResponse({ d: [body], q: body.id, v: 1 });
}

const originalFetch = global.fetch;
const originalOmdbKey = process.env.OMDB_API_KEY;

afterEach(() => {
  global.fetch = originalFetch;

  if (originalOmdbKey === undefined) {
    delete process.env.OMDB_API_KEY;
  } else {
    process.env.OMDB_API_KEY = originalOmdbKey;
  }
});

describe('parseUrl IMDb provider', () => {
  it('builds a reliable movie card from structured IMDb data', async () => {
    global.fetch = jest.fn(async () =>
      suggestion({
        id: 'tt0133093',
        l: 'The Matrix',
        q: 'feature',
        qid: 'movie',
        y: 1999,
        i: {
          imageUrl:
            'https://m.media-amazon.com/images/M/MV5BN2NmN2VhMTQtMDNiOS00NDlhLTliMjgtODE2ZTY0ODQyNDRhXkEyXkFqcGc@._V1_.jpg',
          width: 2100,
          height: 3156,
        },
      })
    ) as typeof fetch;

    const result = await parseUrl('https://www.imdb.com/title/tt0133093/?ref_=nv_sr_srsg_0');

    expect(result.provider).toBe('imdb');
    expect(result.url).toBe('https://www.imdb.com/title/tt0133093/');
    expect(result.canonical_url).toBe('https://www.imdb.com/title/tt0133093/');
    expect(result.site_name).toBe('IMDb');
    expect(result.title).toBe('The Matrix');
    expect(result.imdb).toMatchObject({
      id: 'tt0133093',
      title: 'The Matrix',
      year: 1999,
      type: 'movie',
      typeLabel: 'Film',
      rating: null,
      description: null,
    });
    expect(result.image).toContain('m.media-amazon.com');
  });

  it('recognises a television series and its year range', async () => {
    global.fetch = jest.fn(async () =>
      suggestion({
        id: 'tt0903747',
        l: 'Breaking Bad',
        q: 'TV series',
        qid: 'tvSeries',
        y: 2008,
        yr: '2008-2013',
        i: {
          imageUrl:
            'https://m.media-amazon.com/images/M/MV5BMzU5ZGYzNmQtMTdhYy00OGRiLTg0NmQtYjVjNzliZTg1ZGE4XkEyXkFqcGc@._V1_.jpg',
        },
      })
    ) as typeof fetch;

    const result = await parseUrl('https://m.imdb.com/title/tt0903747/');

    expect(result.provider).toBe('imdb');
    expect(result.imdb).toMatchObject({
      id: 'tt0903747',
      title: 'Breaking Bad',
      year: 2008,
      endYear: 2013,
      type: 'tvSeries',
      typeLabel: 'TV Series',
    });
  });

  it('adds rating and a short description only when the optional provider returns them', async () => {
    process.env.OMDB_API_KEY = 'test-key';

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('suggestion')) {
        return suggestion({
          id: 'tt0111161',
          l: 'The Shawshank Redemption',
          q: 'feature',
          qid: 'movie',
          y: 1994,
          i: { imageUrl: 'https://m.media-amazon.com/images/poster.jpg' },
        });
      }

      return jsonResponse({
        Response: 'True',
        Title: 'The Shawshank Redemption',
        Year: '1994',
        Type: 'movie',
        imdbRating: '9.3',
        Plot: 'Two imprisoned men bond over a number of years.',
        Poster: 'https://m.media-amazon.com/images/poster-hires.jpg',
      });
    }) as typeof fetch;

    const result = await parseUrl('https://www.imdb.com/title/tt0111161/');

    expect(result.imdb?.rating).toBe(9.3);
    expect(result.imdb?.description).toBe(
      'Two imprisoned men bond over a number of years.'
    );
    expect(result.imdb?.poster).toBe(
      'https://m.media-amazon.com/images/poster.jpg'
    );
  });

  it('falls back to a generic IMDb link when the provider fails', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('provider unavailable');
    }) as typeof fetch;

    const result = await parseUrl('https://www.imdb.com/title/tt7654321/');

    expect(result.provider).toBe('imdb');
    expect(result.domain).toBe('imdb.com');
    expect(result.site_name).toBe('IMDb');
    expect(result.title).toBe('IMDb');
    expect(result.imdb).toBeUndefined();
  });
});
