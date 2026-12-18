import Link from 'next/link';
import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';

export default function HomeArtEngine() {
  return (
    <section aria-labelledby="home-art-heading" className="bg-[#1D1B18] px-6 py-8 text-[#F5F2EB] sm:px-8 sm:py-10">
      <h2 id="home-art-heading" className="font-serif text-5xl leading-[0.9] tracking-tight">
        Art<br /><span className="italic opacity-[0.58]">Engine</span>
      </h2>
      <p className="mt-10 max-w-md font-serif text-xl leading-relaxed text-[#F5F2EB]/90">
        An AI tool for art dealers. It takes an auction lot and gathers everything the auction house published about it into one clean record.
      </p>
      <p className="mt-6 max-w-md font-mono text-[10px] uppercase leading-relaxed tracking-[0.16em] text-[#F5F2EB]/65">
        Private for now. Selection, a personal choice of art, lives here too.
      </p>
      <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 font-mono text-[10px] uppercase tracking-[0.16em]">
        <Link href="/art-engine" className="min-h-11 py-3 underline underline-offset-4 decoration-[#F5F2EB]/40 hover:decoration-[#F5F2EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5F2EB]">
          Open Art Engine ↗
        </Link>
        <PierrotSectionLink href="/selection" sectionId="selection" className="min-h-11 py-3 underline underline-offset-4 decoration-[#F5F2EB]/40 hover:decoration-[#F5F2EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5F2EB]">
          Selection ↗
        </PierrotSectionLink>
      </div>
    </section>
  );
}
