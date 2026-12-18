import Link from 'next/link';
import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';

type IndexRow = {
  number: string;
  name: string;
  description: string;
  note: string;
  href: string;
  sectionId?: 'art' | 'lobby' | 'selection' | 'advising' | 'media' | 'heritage';
};

const ROWS: IndexRow[] = [
  { number: '01', name: 'Heart & Angel', description: 'A series about love, told in hearts, angels and small devils. The Temple is the place where it lives.', note: 'The Temple', href: '/heartandangel', sectionId: 'art' },
  { number: '02', name: 'Media Archive', description: 'Twenty years of public appearances, interviews and columns, each with a link to its source.', note: '2006–2026', href: '/media', sectionId: 'media' },
  { number: '03', name: 'Heritage', description: 'A sourced dossier on the sculptor Sergey Merkurov and the care of his legacy.', note: '1881–1952', href: '/heritage', sectionId: 'heritage' },
  { number: '04', name: 'Unframed', description: 'The book and the English-language newsletter.', note: 'Book', href: '/unframed' },
  { number: '05', name: 'Advising', description: 'For founders and collectors.', note: 'By request', href: '/advising', sectionId: 'advising' },
  { number: '06', name: 'Lobby', description: 'About Anton, and the way in to everything else.', note: 'About', href: '/lobby', sectionId: 'lobby' },
];

function RowContent({ row }: { row: IndexRow }) {
  return (
    <>
      <span className="font-mono text-[11px] tracking-[0.18em] text-[#847E73]">{row.number}</span>
      <h3 className="font-serif text-4xl leading-none tracking-tight transition-transform duration-200 group-hover:translate-x-2 sm:text-[44px]">{row.name}</h3>
      <p className="col-span-2 font-serif text-xl leading-snug text-[#6F6A60] sm:col-span-1">{row.description}</p>
      <span className="col-span-2 font-serif text-lg italic text-[#6F6A60] sm:col-span-1 sm:text-right">{row.note}</span>
    </>
  );
}

export default function HomeIndex() {
  return (
    <section aria-labelledby="home-index-heading" className="mt-24 sm:mt-36">
      <h2 id="home-index-heading" className="font-serif text-4xl tracking-tight sm:text-[44px]">Everything else</h2>
      <div className="mt-8">
        {ROWS.map((row) => {
          const className = 'group grid min-h-[9rem] grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 border-t border-[rgba(29,27,24,0.13)] px-2 py-6 transition-colors hover:bg-white/55 focus-visible:bg-white/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1D1B18] sm:grid-cols-[4rem_minmax(13rem,1fr)_minmax(0,1.35fr)_8rem] sm:items-center sm:gap-x-6';
          return row.sectionId ? (
            <PierrotSectionLink key={row.number} href={row.href} sectionId={row.sectionId} className={className}>
              <RowContent row={row} />
            </PierrotSectionLink>
          ) : (
            <Link key={row.number} href={row.href} className={className}>
              <RowContent row={row} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
