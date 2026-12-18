import Image from 'next/image';
import Link from 'next/link';
import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';

/**
 * Half-size Art Engine plaque: Pierrot with a magnifying glass in the white
 * cube, a short line, and the two doors. Deliberately quieter than the
 * Fanny / Temple / Bar plaques above it.
 */
export default function HomeArtEngine() {
  return (
    <section
      aria-labelledby="home-art-heading"
      className="overflow-hidden border border-[#1D1B18]/12 bg-white/40 text-[#1D1B18]"
    >
      <div className="relative h-44 sm:h-52">
        <Image
          src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/home/art-engine-pierrot.jpg"
          alt="Pierrot with a magnifying glass looking at a painting in a white cube"
          fill
          sizes="(max-width: 1024px) 100vw, 40vw"
          className="object-cover object-center"
        />
      </div>
      <div className="px-6 py-6 sm:px-7">
        <h2
          id="home-art-heading"
          className="font-serif text-3xl font-normal leading-none tracking-tight"
        >
          Art <span className="italic text-[#847E73]">Engine</span>
        </h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-[#4E4A43]">
          An AI tool for art dealers. It takes an auction lot and gathers everything the auction
          house published about it into one clean record.
        </p>
        <p className="mt-3 max-w-md font-mono text-[10px] uppercase leading-relaxed tracking-[0.16em] text-[#6F6A60]">
          Private for now. Selection, a personal choice of art, lives here too.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[10px] uppercase tracking-[0.16em]">
          <Link
            href="/art-engine"
            className="min-h-11 py-3 underline underline-offset-4 decoration-[#1D1B18]/30 hover:decoration-[#1D1B18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]"
          >
            Open Art Engine {'↗︎'}
          </Link>
          <PierrotSectionLink
            href="/selection"
            sectionId="selection"
            className="min-h-11 py-3 underline underline-offset-4 decoration-[#1D1B18]/30 hover:decoration-[#1D1B18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D1B18]"
          >
            Selection {'↗︎'}
          </PierrotSectionLink>
        </div>
      </div>
    </section>
  );
}
