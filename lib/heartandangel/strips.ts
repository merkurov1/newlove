import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { normalizeFlowItem } from '@/lib/flow/content';
import { FLOW_ITEMS_CACHE_TAG } from '@/lib/flow/items-cash';
import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/heartandangel/strips');

/**
 * Heart & Angel Strips: comics published in Flow and classified
 * metadata.project='heart-and-angel' + metadata.format='strip'.
 * One Flow record is one strip; its panels are metadata.images in order.
 * Filtering happens in the database before count/order/range so pagination
 * totals are exact.
 */

export type Strip = {
  id: string;
  slug: string;
  title: string;
  publishedAt: string | null;
  panels: { url: string; alt: string | null }[];
  flowPath: string;
};

export type StripsPage = {
  strips: Strip[];
  total: number;
  page: number;
  pageCount: number;
};

export const STRIPS_PAGE_SIZE = 12;

function getSupabaseAdmin() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

const STRIP_COLUMNS =
  'id,title,slug,lang,type,status,visibility,body_md,published_at,created_at,updated_at,source_url,metadata';

function toStrip(row: Record<string, unknown>): Strip | null {
  const content = normalizeFlowItem(row);
  if (!content.slug || content.images.length === 0) return null;
  return {
    id: String(row.id),
    slug: content.slug,
    title: content.title,
    publishedAt: content.publishedAt,
    panels: content.images.map((image) => ({
      url: image.url,
      alt: image.alt,
    })),
    flowPath: `/flow/${content.slug}`,
  };
}

const readStripsPage = unstable_cache(
  async (page: number): Promise<StripsPage> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) return { strips: [], total: 0, page, pageCount: 1 };

    const offset = (page - 1) * STRIPS_PAGE_SIZE;
    const { data, error, count } = await supabase
      .from('items')
      .select(STRIP_COLUMNS, { count: 'exact' })
      .eq('status', 'published')
      .eq('visibility', 'public')
      .eq('metadata->>project', 'heart-and-angel')
      .eq('metadata->>format', 'strip')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + STRIPS_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to load strips: ${error.message}`);
    }

    const strips = ((data ?? []) as unknown as Record<string, unknown>[])
      .map(toStrip)
      .filter((strip): strip is Strip => Boolean(strip));
    const total = count ?? strips.length;

    return {
      strips,
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / STRIPS_PAGE_SIZE)),
    };
  },
  ['heart-and-angel-strips'],
  { tags: [FLOW_ITEMS_CACHE_TAG], revalidate: 3600 }
);

export async function getStripsPage(page: number): Promise<StripsPage> {
  const safePage =
    Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  try {
    return await readStripsPage(safePage);
  } catch (error) {
    console.error('[strips] load error:', error);
    return { strips: [], total: 0, page: safePage, pageCount: 1 };
  }
}

const readStripBySlug = unstable_cache(
  async (slug: string): Promise<Strip | null> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('items')
      .select(STRIP_COLUMNS)
      .eq('slug', slug)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .eq('metadata->>project', 'heart-and-angel')
      .eq('metadata->>format', 'strip')
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to load strip: ${error.message}`);
    }
    return data
      ? toStrip(data as unknown as Record<string, unknown>)
      : null;
  },
  ['heart-and-angel-strip'],
  { tags: [FLOW_ITEMS_CACHE_TAG], revalidate: 3600 }
);

export async function getStripBySlug(slug: string): Promise<Strip | null> {
  try {
    return await readStripBySlug(slug);
  } catch (error) {
    console.error('[strips] load error:', error);
    return null;
  }
}

/** The strip published before this one (for the reader's quiet next link). */
export async function getNextStrip(
  current: Strip
): Promise<Strip | null> {
  const { strips } = await getStripsPage(1);
  const index = strips.findIndex((strip) => strip.slug === current.slug);
  if (index >= 0 && index + 1 < strips.length) return strips[index + 1];
  return null;
}

export async function getLatestStrip(): Promise<Strip | null> {
  const { strips } = await getStripsPage(1);
  return strips[0] ?? null;
}
