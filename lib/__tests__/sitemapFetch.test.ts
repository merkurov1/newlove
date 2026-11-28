import { fetchAllPages, SitemapSourceError } from '../sitemap/fetch';

describe('sitemap source pagination', () => {
  it('reads every page until a short page instead of a fixed limit', async () => {
    const all = Array.from({ length: 2500 }, (_, index) => ({ slug: `row-${index}` }));
    const calls: Array<[number, number]> = [];

    const result = await fetchAllPages('articles', async (from, to) => {
      calls.push([from, to]);
      return { data: all.slice(from, to + 1), error: null };
    });

    expect(result.rows).toHaveLength(2500);
    expect(result.pages).toBe(3);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('throws instead of silently returning a partial source on a page error', async () => {
    await expect(
      fetchAllPages('flowItems', async (from) =>
        from === 0
          ? { data: Array.from({ length: 1000 }, () => ({ slug: 'x' })), error: null }
          : { data: null, error: { message: 'timeout' } }
      )
    ).rejects.toBeInstanceOf(SitemapSourceError);
  });

  it('throws when the safety cap is reached rather than truncating', async () => {
    await expect(
      fetchAllPages(
        'tags',
        async () => ({ data: Array.from({ length: 10 }, () => ({ slug: 'x' })), error: null }),
        { pageSize: 10, maxPages: 2 }
      )
    ).rejects.toThrow('safety cap');
  });

  it('throws when the server reports more rows than a capped page returned', async () => {
    await expect(
      fetchAllPages('articles', async () => ({
        data: Array.from({ length: 500 }, () => ({ slug: 'x' })),
        error: null,
        count: 1200,
      }))
    ).rejects.toThrow('may be capped below the page size');
  });

  it('accepts a complete source when the reported count matches', async () => {
    const result = await fetchAllPages('articles', async (from, to) => ({
      data: Array.from({ length: 500 }, () => ({ slug: 'x' })).slice(0, Math.max(0, 500 - from)),
      error: null,
      count: 500,
    }));

    expect(result.rows).toHaveLength(500);
  });

  it('stops at the first short page', async () => {
    let calls = 0;
    const result = await fetchAllPages('lots', async (from, to) => {
      calls += 1;
      return { data: [{ id: `lot-${from}-${to}` }], error: null };
    });

    expect(result.rows).toHaveLength(1);
    expect(calls).toBe(1);
  });
});
