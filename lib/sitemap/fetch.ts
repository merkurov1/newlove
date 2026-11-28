export type SitemapPageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
  count?: number | null;
};

export class SitemapSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SitemapSourceError';
  }
}

type FetchPage<T> = (from: number, to: number) => PromiseLike<SitemapPageResult<T>>;

/**
 * Reads every row from a paged source instead of accepting a fixed `.limit()`.
 *
 * PostgREST caps a response at its configured max rows (1,000 by default), so a
 * `.limit(2000)` query can silently return only the first page. This helper
 * keeps requesting pages until a short page arrives, and throws instead of
 * returning a partial list when a page fails or the safety cap is reached.
 */
export async function fetchAllPages<T>(
  source: string,
  fetchPage: FetchPage<T>,
  options: { pageSize?: number; maxPages?: number } = {}
): Promise<{ rows: T[]; pages: number; pageSize: number }> {
  const pageSize = Math.max(1, Math.min(options.pageSize ?? 1000, 1000));
  const maxPages = Math.max(1, Math.min(options.maxPages ?? 100, 10_000));
  const rows: T[] = [];
  let expectedTotal: number | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const result = await fetchPage(from, from + pageSize - 1);

    if (result.error) {
      throw new SitemapSourceError(
        `${source}: page ${page + 1} failed (${result.error.message})`
      );
    }

    if (typeof result.count === 'number' && Number.isFinite(result.count)) {
      expectedTotal = result.count;
    }

    const batch = Array.isArray(result.data) ? result.data : [];
    rows.push(...batch);

    if (batch.length < pageSize) {
      if (expectedTotal !== null && rows.length !== expectedTotal) {
        throw new SitemapSourceError(
          `${source}: received ${rows.length} of ${expectedTotal} rows; the source may be capped below the page size`
        );
      }

      return { rows, pages: page + 1, pageSize };
    }
  }

  throw new SitemapSourceError(
    `${source}: exceeded the ${maxPages * pageSize}-row safety cap; refusing to publish a silently truncated sitemap`
  );
}
