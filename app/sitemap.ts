import type { MetadataRoute } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getMediaRecords } from '@/lib/mediaRecords';
import {
  buildSitemapEntries,
  type SitemapSources,
} from '@/lib/sitemap/entries';
import { fetchAllPages, type SitemapPageResult } from '@/lib/sitemap/fetch';

export const revalidate = 3600;

// RSS/JSON feeds are discovery documents, not indexable pages. They are
// advertised through <link rel="alternate"> metadata and deliberately kept
// out of the sitemap.

type SourceName = keyof SitemapSources;

async function loadSource<T>(
  source: SourceName,
  fetchPage: (from: number, to: number) => PromiseLike<SitemapPageResult<T>>
): Promise<T[]> {
  try {
    const { rows, pages } = await fetchAllPages(source, fetchPage);

    // Logged on every build/regeneration so a growing source and its page
    // count are observable instead of being hidden behind a fixed `.limit()`.
    console.info(`[sitemap] ${source}: ${rows.length} rows from ${pages} page(s)`);
    return rows;
  } catch (error) {
    // Omit the whole source rather than publish a partial source. The error is
    // explicit in the server log, so a degraded sitemap is never silent.
    console.error(`[sitemap] source=${source} status=failed; URLs omitted:`, error);
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sources: SitemapSources = {};

  try {
    const supabase = await createClient({ useServiceRole: true });

    const [articles, flowItems, letters, tags, lots] = await Promise.all([
      loadSource('articles', (from, to) =>
        supabase
          .from('articles')
          .select('slug,updatedAt,publishedAt', { count: 'exact' })
          .eq('published', true)
          .not('slug', 'is', null)
          .order('slug', { ascending: true })
          .range(from, to)
      ),
      loadSource('flowItems', (from, to) =>
        supabase
          .from('items')
          .select('slug,updated_at,published_at,status,visibility', { count: 'exact' })
          .eq('status', 'published')
          .eq('visibility', 'public')
          .not('slug', 'is', null)
          .order('published_at', { ascending: false, nullsFirst: false })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      loadSource('letters', (from, to) =>
        supabase
          .from('letters')
          .select('slug,publishedAt,updatedAt,createdAt,kind,status,published,lang', { count: 'exact' })
          .eq('published', true)
          .not('slug', 'is', null)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      loadSource('tags', (from, to) =>
        supabase
          .from('Tag')
          .select('slug', { count: 'exact' })
          .not('slug', 'is', null)
          .order('slug', { ascending: true })
          .range(from, to)
      ),
      loadSource('lots', (from, to) =>
        supabase
          .from('lots')
          .select('id,created_at,status', { count: 'exact' })
          .eq('status', 'published')
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);

    sources.articles = articles;
    sources.flowItems = flowItems;
    sources.letters = letters;
    sources.tags = tags;
    sources.lots = lots;

    try {
      sources.media = await getMediaRecords();
      console.info(`[sitemap] media: ${sources.media.length} rows`);
    } catch (error) {
      console.error('[sitemap] source=media status=failed; URLs omitted:', error);
      sources.media = [];
    }
  } catch (error) {
    // A sitemap must still be served if Supabase is unavailable. Static
    // routes remain valid; dynamic routes are omitted rather than guessed.
    console.error('[sitemap] dynamic routes unavailable:', error);
  }

  return buildSitemapEntries(sources);
}
