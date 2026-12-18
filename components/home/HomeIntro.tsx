import Link from 'next/link';
import {
  ANCESTOR_NAME,
  PERSON_NAME,
  SAME_AS,
  SOCIAL_HANDLE,
} from '@/lib/seo';

/**
 * Server-rendered introduction for the homepage. It is intentionally visible
 * and typographically consistent with the hero — not a visually hidden SEO
 * block — so the first HTML response contains a readable statement of who the
 * site belongs to and where the main archives live.
 */
export function HomeIntro() {
  const xProfileUrl = SAME_AS.find((url) => url.startsWith('https://x.com/'));

  return (
    <section
      aria-labelledby="home-about-heading"
      className="w-full bg-[#F5F2EB] px-5 pb-16 pt-4 sm:px-12 sm:pb-24"
    >
      <div className="mx-auto max-w-6xl border-t border-[rgba(29,27,24,0.13)] pt-8 sm:pt-10">
        <div className="grid gap-10 sm:grid-cols-[5fr_7fr] sm:gap-14">
          <div>
            <h2
              id="home-about-heading"
              className="font-serif text-4xl font-normal leading-none tracking-tight text-[#1D1B18] sm:text-[44px]"
            >
              {PERSON_NAME}
            </h2>
            <p className="mt-6 max-w-xl font-serif text-xl leading-relaxed text-[#1D1B18] sm:text-2xl">
              He advises founders and collectors, cares for the legacy of his great-grandfather,
              the sculptor {ANCESTOR_NAME}, and publishes on art, media and digital sovereignty.
            </p>
            <p className="mt-5 max-w-xl font-serif text-lg leading-relaxed text-[#6F6A60]">
              Anton Merkurov works where technology, culture and capital meet.
            </p>
          </div>

          <div>
            <dl className="divide-y divide-[rgba(29,27,24,0.13)] border-y border-[rgba(29,27,24,0.13)]">
              <div className="grid gap-2 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6F6A60]">Works as</dt>
                <dd className="font-serif text-xl leading-snug text-[#1D1B18]">Digital strategist, art dealer, heritage architect</dd>
              </div>
              <div className="grid gap-2 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6F6A60]">Descends from</dt>
                <dd className="font-serif text-xl leading-snug text-[#1D1B18]">{ANCESTOR_NAME} (1881–1952), monumental sculptor</dd>
              </div>
              <div className="grid gap-2 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6F6A60]">Builds</dt>
                <dd className="font-serif text-xl leading-snug text-[#1D1B18]"><Link href="/art-engine" className="underline decoration-[#1D1B18]/30 underline-offset-4 hover:decoration-[#1D1B18]">Art Engine</Link>, an AI tool for the art market</dd>
              </div>
              <div className="grid gap-2 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6F6A60]">Writes</dt>
                <dd className="font-serif text-xl leading-snug text-[#1D1B18]">UNFRAMED in English and Ретроградный Меркуров in Russian, both on Substack.</dd>
              </div>
              <div className="grid gap-2 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6F6A60]">Elsewhere</dt>
                <dd className="font-serif text-xl leading-snug text-[#1D1B18]">
                  {xProfileUrl ? <a href={xProfileUrl} className="underline decoration-[#1D1B18]/30 underline-offset-4 hover:decoration-[#1D1B18]">{SOCIAL_HANDLE}</a> : SOCIAL_HANDLE}
                </dd>
              </div>
            </dl>
            {/* TODO: add the verified official Substack URL when confirmed. */}
            <p className="mt-8 font-serif text-lg leading-relaxed text-[#6F6A60]">
              Start with the <Link className="underline underline-offset-4 decoration-[#1D1B18]/30 hover:decoration-[#1D1B18]" href="/heritage">Heritage Archive</Link>, read the <Link className="underline underline-offset-4 decoration-[#1D1B18]/30 hover:decoration-[#1D1B18]" href="/journal">Journal</Link>, or browse the <Link className="underline underline-offset-4 decoration-[#1D1B18]/30 hover:decoration-[#1D1B18]" href="/media">Media Archive</Link>.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
