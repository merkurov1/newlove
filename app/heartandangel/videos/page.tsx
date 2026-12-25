import type { Metadata } from 'next';
import Link from 'next/link';
import HeartAndAngelNav from '@/components/heartandangel/HeartAndAngelNav';
import VideoCatalogue from '@/components/heartandangel/VideoCatalogue';
import typography from '@/components/heartandangel/typography.module.css';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';
import { formatDuration, getVideosPage } from '@/lib/heartandangel/videos';

export const revalidate = 1800;

const copy = ROUTE_COPY['/heartandangel/videos'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/heartandangel/videos',
});

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default async function VideosPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const result = await getVideosPage(page ?? null);

  return (
    <div
      className={`${typography.sans} min-h-screen bg-[#FAF8F5] text-[#141210]`}
    >
      <PageEvent
        name="project_view"
        params={{ project: 'heart_angel', section: 'videos' }}
      />
      <JsonLd
        data={collectionPageJsonLd({
          path: '/heartandangel/videos',
          name: 'Heart & Angel — Videos',
          description: copy.description,
          items: result.ok
            ? result.videos.map((video) => ({
                name: video.title,
                url: video.url,
              }))
            : [],
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: 'Videos', path: '/heartandangel/videos' },
        ])}
      />
      <div className="pt-20 sm:pt-24">
        <HeartAndAngelNav current="Videos" />
      </div>

      <main className="mx-auto max-w-[1200px] px-6 pb-28 pt-14 md:pt-20">
        <h1
          className={`${typography.serif} text-5xl font-light tracking-wide md:text-7xl`}
        >
          Videos
        </h1>
        <p
          className={`${typography.serif} mt-5 max-w-xl text-lg font-light leading-[1.5] text-[#5B544C] md:text-xl`}
        >
          The Angel and the Devil in motion — films from the Heart &amp;
          Angel channel.
        </p>

        {!result.ok || result.videos.length === 0 ? (
          <p
            className={`${typography.serif} mt-20 max-w-md text-xl font-light italic text-[#5B544C]`}
          >
            The films are resting for a moment. The Temple, meanwhile, is
            open.
          </p>
        ) : (
          <>
            <VideoCatalogue
              videos={result.videos.map((video) => ({
                ...video,
                durationLabel: formatDuration(video.durationSeconds),
                dateLabel: formatDate(video.publishedAt),
              }))}
            />
            {result.nextPageToken && (
              <nav
                aria-label="Videos pages"
                className="mt-20 border-t border-[#D9D2C7] pt-6 text-right text-[11px] uppercase tracking-[0.18em]"
              >
                <Link
                  href={`/heartandangel/videos?page=${encodeURIComponent(result.nextPageToken)}`}
                  className="text-[#5B544C] transition hover:text-[#141210]"
                >
                  Older videos →
                </Link>
              </nav>
            )}
          </>
        )}

        <p className="mt-24 border-t border-[#D9D2C7] pt-8 text-center text-[11px] uppercase tracking-[0.18em] text-[#5B544C]">
          <Link href="/temple" className="transition hover:text-[#141210]">
            Leave a light in the Temple →
          </Link>
          <span aria-hidden="true" className="mx-4 text-[#D9D2C7]">
            |
          </span>
          <Link
            href="/heartandangel/card"
            className="transition hover:text-[#141210]"
          >
            Send a postcard →
          </Link>
        </p>
      </main>
    </div>
  );
}
