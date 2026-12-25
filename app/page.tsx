import type { Metadata } from 'next';
import { HomeIntro } from '@/components/home/HomeIntro';
import HomeFlow from '@/components/home/HomeFlow';
import HomeArtEngine from '@/components/home/HomeArtEngine';
import { HomeShowcase } from '@/components/home/HomeShowcase';
import HomeIndex from '@/components/home/HomeIndex';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { profilePageJsonLd } from '@/lib/structuredData';
import { loadFlowItemsPage } from '@/lib/flow/items-cash';
import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

const copy = ROUTE_COPY['/'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/',
  languages: {
    'x-default': '/',
    en: '/',
  },
});

export const revalidate = 300;

async function getHomeFlowItems(): Promise<Record<string, unknown>[]> {
  try {
    const result = await loadFlowItemsPage(5, 0);
    return result.items;
  } catch (error) {
    console.error('[home] Flow unavailable:', error);
    return [];
  }
}

export default async function Home() {
  const flowItems = await getHomeFlowItems();

  return (
    <>
      <JsonLd
        data={profilePageJsonLd({
          path: '/',
          name: 'Anton Merkurov — official website and archive',
          description: copy.description,
        })}
      />
      <div className="light-gallery min-h-screen w-full overflow-x-hidden bg-[#F5F2EB] px-5 pb-16 pt-32 font-sans text-[#1D1B18] antialiased selection:bg-[#1D1B18] selection:text-[#F5F2EB] sm:px-12 sm:pt-44 sm:pb-24">
        <div className="pointer-events-none fixed inset-0 z-10 opacity-[0.025] mix-blend-overlay" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' fill='white'/%3E%3C/svg%3E")` }} />
        <div className="relative z-20 mx-auto max-w-6xl">
          <section aria-labelledby="home-heading" className="flex min-h-[min(760px,calc(100vh-7rem))] flex-col items-center justify-center text-center">
            <p className="mb-6 max-w-lg px-2 font-serif text-xl italic tracking-wide text-[#6F6A60] sm:mb-10">Structure is the antidote to chaos.</p>
            <h1 id="home-heading" className="mb-8 text-balance px-1 font-serif text-3xl font-normal leading-[1.15] tracking-tight text-[#1D1B18] sm:text-6xl sm:leading-[0.98] md:text-7xl lg:text-8xl">
              Context Architecture <br className="hidden sm:inline" />
              <span className="font-serif italic text-[#847E73]">&amp; Cultural Capital</span>
            </h1>
            <p className="max-w-[780px] font-serif text-2xl leading-tight text-[#1D1B18] sm:text-3xl lg:text-[34px]">
              Anton Merkurov is an artist and{' '}
              <Link href="/art-engine" className="underline decoration-[#1D1B18]/30 underline-offset-4 hover:decoration-[#1D1B18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]">art dealer</Link>, creator of{' '}
              <Link href="/heartandangel" className="underline decoration-[#1D1B18]/30 underline-offset-4 hover:decoration-[#1D1B18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]">Heart &amp; Angel</Link>, a living digital mythology.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <PierrotSectionLink href="/advising" sectionId="advising" className="inline-flex min-h-11 items-center gap-3 rounded-full bg-[#1D1B18] px-7 py-3.5 font-serif text-base italic tracking-wide text-[#F5F2EB] transition-colors hover:bg-[#6F6A60] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18] sm:px-8">
                Work with me <ArrowUpRight size={17} aria-hidden="true" />
              </PierrotSectionLink>
              <PierrotSectionLink href="/lobby" sectionId="lobby" className="inline-flex min-h-11 items-center gap-3 rounded-full border border-[#1D1B18]/15 bg-white/55 px-7 py-3.5 font-serif text-base italic tracking-wide text-[#1D1B18] backdrop-blur-md transition-colors hover:bg-[#1D1B18] hover:text-[#F5F2EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18] sm:px-8">
                Enter The Lobby <ArrowUpRight size={17} aria-hidden="true" />
              </PierrotSectionLink>
              <Link href="/temple" className="inline-flex min-h-11 items-center gap-3 rounded-full border border-[#1D1B18]/15 bg-white/55 px-7 py-3.5 font-serif text-base italic tracking-wide text-[#1D1B18] backdrop-blur-md transition-colors hover:bg-[#1D1B18] hover:text-[#F5F2EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18] sm:px-8">
                Enter the Temple <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </section>

          <HomeShowcase />

          <div className="grid min-w-0 grid-cols-1 gap-14 lg:grid-cols-[7fr_5fr] lg:gap-14">
            <HomeFlow items={flowItems} />
            <HomeArtEngine />
          </div>
          <HomeIndex />
        </div>
      </div>
      <HomeIntro />
    </>
  );
}
