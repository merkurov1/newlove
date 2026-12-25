import type { Metadata } from 'next';
import { Suspense } from 'react';
import MediaArchive from '@/components/media/MediaArchive';
import { archives } from '@/data/media';
import { getMediaRecords } from '@/lib/mediaRecords';

import { ROUTE_COPY, pageMetadata } from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';

export const revalidate = 300;
export const runtime = 'nodejs';

const copy = ROUTE_COPY['/media'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/media',
  keywords: [
    'Anton Merkurov',
    'Антон Меркуров',
    'media archive',
    'expert commentary',
    'interviews',
    'author columns',
    'internet censorship',
    'AI and technology',
    'art market',
    'Novaya Gazeta',
  ],
  languages: {
    'x-default': '/media',
    en: '/media',
  },
});

type MediaPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function toQueryString(params: Record<string, string | string[] | undefined>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      value.forEach((item) => search.append(key, item));
    } else if (typeof value === 'string') {
      search.set(key, value);
    }
  }

  return search.toString();
}

export default async function MediaPage({ searchParams }: MediaPageProps) {
  const [records, resolvedSearchParams] = await Promise.all([
    getMediaRecords(),
    searchParams,
  ]);

  return (
    <>
      <JsonLd
        data={collectionPageJsonLd({
          path: '/media',
          name: 'Media Archive — Anton Merkurov',
          description: copy.description,
          items: records.slice(0, 200).map((record) => ({
            name: record.title,
            url: `/media/record/${encodeURIComponent(record.slug)}`,
          })),
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Media Archive', path: '/media' },
        ])}
      />
      <div className="light-gallery min-h-screen bg-[#F5F2EB] text-[#1D1B18]">
        <Suspense
          fallback={
            <div className="mx-auto max-w-6xl px-6 py-24 font-mono text-[10px] uppercase tracking-[0.22em] text-[#6F6A60]">
              Media archive of Anton Merkurov: interviews, columns and citations across 25 years in international media.
            </div>
          }
        >
          <MediaArchive
            records={records}
            archives={archives}
            initialSearchParams={toQueryString(resolvedSearchParams)}
          />
        </Suspense>
      </div>
    </>
  );
}
