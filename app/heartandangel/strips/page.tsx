import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import HeartAndAngelNav from '@/components/heartandangel/HeartAndAngelNav';
import typography from '@/components/heartandangel/typography.module.css';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/structuredData';
import { getStripsPage } from '@/lib/heartandangel/strips';

export const revalidate = 3600;

const copy = ROUTE_COPY['/heartandangel/strips'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/heartandangel/strips',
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

export default async function StripsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const page = Number.parseInt(pageParam ?? '1', 10);
  const { strips, total, pageCount } = await getStripsPage(
    Number.isFinite(page) ? page : 1
  );
  const currentPage = Number.isFinite(page) && page >= 1 ? page : 1;

  return (
    <div
      className={`${typography.sans} min-h-screen bg-[#FAF8F5] text-[#141210]`}
    >
      <PageEvent
        name="project_view"
        params={{ project: 'heart_angel', section: 'strips' }}
      />
      <JsonLd
        data={collectionPageJsonLd({
          path: '/heartandangel/strips',
          name: 'Heart & Angel — Strips',
          description: copy.description,
          items: strips.map((strip) => ({
            name: strip.title,
            url: `/heartandangel/strips/${strip.slug}`,
          })),
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: 'Strips', path: '/heartandangel/strips' },
        ])}
      />
      <div className="pt-20 sm:pt-24">
        <HeartAndAngelNav current="Strips" />
      </div>

      <main className="mx-auto max-w-[1200px] px-6 pb-28 pt-14 md:pt-20">
        <h1
          className={`${typography.serif} text-5xl font-light tracking-wide md:text-7xl`}
        >
          Strips
        </h1>
        <p
          className={`${typography.serif} mt-5 max-w-xl text-lg font-light leading-[1.5] text-[#5B544C] md:text-xl`}
        >
          Comics from the living mythology — the Angel, the Devil and the
          heart, panel by panel.
        </p>

        {strips.length === 0 ? (
          <p
            className={`${typography.serif} mt-20 max-w-md text-xl font-light italic text-[#5B544C]`}
          >
            The first strip is on its way. Until then, the Temple is open.
          </p>
        ) : (
          <ul className="mt-14 grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {strips.map((strip) => {
              const date = formatDate(strip.publishedAt);
              return (
                <li key={strip.id}>
                  <Link
                    href={`/heartandangel/strips/${strip.slug}`}
                    className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141210]"
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden bg-[#E7E1D7]">
                      <Image
                        src={strip.panels[0].url}
                        alt={strip.panels[0].alt ?? strip.title}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
                        className="object-cover transition duration-500 group-hover:scale-[1.02]"
                      />
                    </span>
                    <span
                      className={`${typography.serif} mt-4 block text-xl font-light leading-snug`}
                    >
                      {strip.title}
                    </span>
                    <span className="mt-1.5 block text-[11px] uppercase tracking-[0.18em] text-[#8A8176]">
                      {[date, `${strip.panels.length} panels`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {pageCount > 1 && (
          <nav
            aria-label="Strips pages"
            className="mt-20 flex items-center justify-between border-t border-[#D9D2C7] pt-6 text-[11px] uppercase tracking-[0.18em]"
          >
            {currentPage > 1 ? (
              <Link
                href={`/heartandangel/strips?page=${currentPage - 1}`}
                className="text-[#5B544C] transition hover:text-[#141210]"
              >
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-[#8A8176]">
              {currentPage} / {pageCount} · {total} strips
            </span>
            {currentPage < pageCount ? (
              <Link
                href={`/heartandangel/strips?page=${currentPage + 1}`}
                className="text-[#5B544C] transition hover:text-[#141210]"
              >
                Older →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}

        <p className="mt-24 border-t border-[#D9D2C7] pt-8 text-center">
          <Link
            href="/temple"
            className={`${typography.serif} text-2xl font-light italic transition hover:opacity-60`}
          >
            Leave a light in the Temple →
          </Link>
        </p>
      </main>
    </div>
  );
}
