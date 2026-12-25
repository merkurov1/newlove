import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import HeartAndAngelNav from '@/components/heartandangel/HeartAndAngelNav';
import typography from '@/components/heartandangel/typography.module.css';
import { JsonLd } from '@/components/seo/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd, visualArtworkJsonLd } from '@/lib/structuredData';
import { getNextStrip, getStripBySlug } from '@/lib/heartandangel/strips';

export const revalidate = 3600;

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const strip = await getStripBySlug(slug);
  if (!strip) {
    return pageMetadata({
      title: 'Heart & Angel — Strips',
      description:
        'Comics from the Heart & Angel living mythology — the Angel, the Devil and the heart, panel by panel.',
      path: '/heartandangel/strips',
    });
  }
  return pageMetadata({
    title: `${strip.title} — Heart & Angel Strips`,
    description: `A Heart & Angel comic strip in ${strip.panels.length} panels, from the living digital mythology by Anton Merkurov.`,
    path: `/heartandangel/strips/${strip.slug}`,
    image: strip.panels[0]?.url,
    imageAlt: strip.title,
  });
}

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

export default async function StripPage({ params }: PageProps) {
  const { slug } = await params;
  const strip = await getStripBySlug(slug);
  if (!strip) notFound();

  const next = await getNextStrip(strip);
  const date = formatDate(strip.publishedAt);

  return (
    <div
      className={`${typography.sans} min-h-screen bg-[#FAF8F5] text-[#141210]`}
    >
      <JsonLd
        data={visualArtworkJsonLd({
          path: `/heartandangel/strips/${strip.slug}`,
          name: strip.title,
          description: `A Heart & Angel comic strip in ${strip.panels.length} panels.`,
          image: strip.panels[0]?.url ?? '',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: 'Strips', path: '/heartandangel/strips' },
          { name: strip.title, path: `/heartandangel/strips/${strip.slug}` },
        ])}
      />
      <div className="pt-20 sm:pt-24">
        <HeartAndAngelNav current="Strips" />
      </div>

      <main className="mx-auto max-w-[760px] px-6 pb-28 pt-14 md:pt-20">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#8A8176]">
          {[date, `${strip.panels.length} panels`].filter(Boolean).join(' · ')}
        </p>
        <h1
          className={`${typography.serif} mt-3 text-4xl font-light leading-tight tracking-wide md:text-6xl`}
        >
          {strip.title}
        </h1>

        <div className="mt-12 space-y-6">
          {strip.panels.map((panel, index) => (
            <figure key={`${panel.url}-${index}`}>
              <Image
                src={panel.url}
                alt={panel.alt ?? `${strip.title} — panel ${index + 1}`}
                width={1200}
                height={900}
                sizes="(max-width: 800px) 100vw, 760px"
                className="h-auto w-full bg-[#E7E1D7]"
                priority={index === 0}
              />
              <figcaption className="mt-2 text-right text-[11px] uppercase tracking-[0.18em] text-[#8A8176]">
                {index + 1} / {strip.panels.length}
              </figcaption>
            </figure>
          ))}
        </div>

        <div className="mt-16 border-t border-[#D9D2C7] pt-10 text-center">
          <Link
            href="/temple"
            className={`${typography.serif} text-3xl font-light italic transition hover:opacity-60`}
          >
            Leave a light →
          </Link>
          <p className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-[11px] uppercase tracking-[0.18em] text-[#5B544C]">
            <Link
              href="/heartandangel/strips"
              className="transition hover:text-[#141210]"
            >
              All strips
            </Link>
            {next && (
              <Link
                href={`/heartandangel/strips/${next.slug}`}
                className="transition hover:text-[#141210]"
              >
                Next strip →
              </Link>
            )}
            <Link
              href={strip.flowPath}
              className="transition hover:text-[#141210]"
            >
              In Flow ↗
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
