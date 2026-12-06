import type { Metadata } from 'next';
import FlowFeedClient from './FlowFeedClient';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { loadFlowItemsPage } from '@/lib/flow/items-cash';

export const revalidate = 3600;

const copy = ROUTE_COPY['/flow'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/flow',
  languages: {
    'x-default': '/flow',
    en: '/flow',
  },
  rssPath: '/flow/rss',
  jsonFeedPath: '/flow/feed.json',
});

/**
 * The feed is interactive, but its first page must exist before hydration.
 * The server reads the same cached loader as /api/flow/items and passes the
 * rows into the client component, so the initial HTML contains real titles,
 * excerpts, dates and links instead of a loading shell. Pagination, editing,
 * Telegram behaviour and the infinite scroll stay in the client component.
 */
export default async function FlowPage() {
  let initialItems: Record<string, unknown>[] = [];
  let initialHasMore = false;
  let initialTotal = 0;

  try {
    const result = await loadFlowItemsPage(10, 0);
    initialItems = result.items;
    initialHasMore = result.hasMore;
    initialTotal = result.total;
  } catch (error) {
    // The client still retries through /api/flow/items after mount. A database
    // outage must not turn the public index into a 500 page.
    console.error('[flow] initial server feed unavailable:', error);
  }

  return (
    <>
      <JsonLd
        data={collectionPageJsonLd({
          path: '/flow',
          name: 'Flow — notes, signals and artifacts',
          description:
            'A stream of notes, links, images, video and signals selected by Anton Merkurov.',
          items: initialItems
            .map((item) => {
              const slug = typeof item.slug === 'string' ? item.slug.trim() : '';
              const title = typeof item.title === 'string' ? item.title.trim() : '';
              return slug && title ? { name: title, url: `/flow/${encodeURIComponent(slug)}` } : null;
            })
            .filter((item): item is { name: string; url: string } => Boolean(item)),
          inLanguage: 'en',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Flow', path: '/flow' },
        ])}
      />
      <FlowFeedClient
        initialItems={initialItems as Parameters<typeof FlowFeedClient>[0]['initialItems']}
        initialHasMore={initialHasMore}
        initialTotal={initialTotal}
      />
    </>
  );
}
