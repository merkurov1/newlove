'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';

/**
 * Homepage showcase plaques: the new work (Fanny Hit the Mark), the two
 * living rooms (Digital Temple / Vigil and Pierrot's Digital Bar) .
 *
 * Live numbers come from the existing public endpoints — /api/vigil/state
 * (supporterCount) and /api/talks/state (seat occupancy). Both are polled
 * gently and every failure is silent: if a number is unavailable the plaque
 * simply shows its invitation line instead, so the homepage never breaks
 * because a table or a token is missing.
 */

const POLL_MS = 30_000;
const BAR_SEATS_TOTAL = 15;
// Text-presentation arrow, as everywhere else on the homepage — never emoji.
const ARROW = '↗︎';

interface BarState {
  occupied: number;
  total: number;
}

function useLiveCounts() {
  const [vigilKeepers, setVigilKeepers] = useState<number | null>(null);
  const [bar, setBar] = useState<BarState | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch('/api/vigil/state', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { supporterCount?: unknown };
          if (!cancelled && typeof data.supporterCount === 'number') {
            setVigilKeepers(data.supporterCount);
          }
        }
      } catch {
        // Keep the last known value; the plaque degrades gracefully.
      }

      try {
        const res = await fetch('/api/talks/state', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            seats?: Array<{ initials?: string | null; name?: string | null; mine?: boolean }>;
          };
          if (!cancelled && Array.isArray(data.seats) && data.seats.length > 0) {
            setBar({
              occupied: data.seats.filter((seat) => seat.initials || seat.name || seat.mine)
                .length,
              total: data.seats.length,
            });
          }
        }
      } catch {
        // Bar tables may not exist yet — show the invitation line instead.
      }
    }

    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return { vigilKeepers, bar };
}

function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduceMotion = useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false
  );
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function HomeShowcase() {
  const { vigilKeepers, bar } = useLiveCounts();
  const barTotal = bar?.total ?? BAR_SEATS_TOTAL;

  return (
    <section aria-label="New work and living rooms" className="mb-14 sm:mb-20">
      <div className="space-y-5 sm:space-y-6">
        {/* Fanny Hit the Mark — the new work, full width */}
        <Reveal>
          <article className="overflow-hidden bg-[#0B0B0B] text-[#F5F2EB]">
            <div className="grid md:grid-cols-2">
              <div className="flex flex-col justify-center gap-5 p-7 sm:p-10">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-[#F5F2EB]/60">
                    New work · 2026
                  </p>
                  <span className="inline-flex items-center gap-2 border border-[#F5F2EB]/30 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.24em]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    Online
                  </span>
                </div>
                <h2 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-5xl">
                  Fanny Hit the Mark
                </h2>
                <p className="font-serif text-lg italic text-[#F5F2EB]/75">
                  Le visage demeure. L’histoire change.
                </p>
                <p className="max-w-md text-sm leading-relaxed text-[#F5F2EB]/70 sm:text-base">
                  What if Fanny Kaplan had reached her target in 1918? An impossible death mask —
                  a face, and the trace of an event that never happened. 1918 / 1924.
                </p>
                <p>
                  <a
                    href="https://fanny-hit-the-mark.vercel.app/fr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs uppercase tracking-[0.22em] underline underline-offset-8 decoration-[#F5F2EB]/35 transition-colors hover:decoration-[#F5F2EB]"
                  >
                    Open the work {ARROW}
                  </a>
                </p>
              </div>
              <div className="relative min-h-72 md:min-h-full">
                <Image
                  src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/home/fanny-hit-the-mark.jpg"
                  alt="Fanny Hit the Mark — Lenin’s death mask with cracks, on black"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover object-center"
                />
              </div>
            </div>
          </article>
        </Reveal>

        {/* The two living rooms */}
        <div className="grid gap-5 sm:gap-6 md:grid-cols-2">
          <Reveal className="h-full">
            <article className="flex h-full flex-col overflow-hidden border border-[#1D1B18]/12 bg-white/40">
              <div className="relative h-52 shrink-0 sm:h-60">
                <Image
                  src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/home/digital-temple.jpg"
                  alt="Digital Temple — stained-glass windows, a red heart, Pierrot"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover object-center"
                />
              </div>
              <div className="flex flex-1 flex-col items-center gap-3 px-6 py-7 text-center sm:py-8">
                <h2 className="font-serif text-3xl font-normal tracking-tight text-[#1D1B18] sm:text-4xl">
                  Digital Temple
                </h2>
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#6F6A60]">
                  The Sanctuary of Love
                </p>
                {vigilKeepers !== null ? (
                  <p className="mt-2 font-serif text-lg italic text-[#4E4A43]" aria-live="polite">
                    <span className="not-italic text-3xl text-[#1D1B18]">{vigilKeepers}</span>{' '}
                    {vigilKeepers === 1 ? 'keeper' : 'keepers'} in the Vigil now
                  </p>
                ) : (
                  <p className="mt-2 font-serif text-lg italic text-[#4E4A43]">
                    Love is the new ritual.
                  </p>
                )}
                <p className="mt-auto pt-3">
                  <Link
                    href="/temple"
                    className="font-mono text-xs uppercase tracking-[0.22em] text-[#1D1B18] underline underline-offset-8 decoration-[#1D1B18]/25 transition-colors hover:decoration-[#1D1B18]"
                  >
                    Enter the Temple {ARROW}
                  </Link>
                </p>
              </div>
            </article>
          </Reveal>

          <Reveal delay={0.12} className="h-full">
            <article className="flex h-full flex-col items-center justify-center gap-3 bg-[#0C0A08] px-6 py-10 text-center text-[#EFE6D2] sm:py-12">
              <h2 className="font-serif text-5xl font-normal italic leading-none tracking-tight [text-shadow:0_0_32px_rgba(217,165,91,0.35)] sm:text-6xl">
                Pierrot’s
              </h2>
              <span className="text-sm text-[#D9A55B]" aria-hidden="true">
                ◆︎
              </span>
              <p className="font-mono text-[11px] uppercase tracking-[0.5em] text-[#EFE6D2]/80">
                Digital Bar
              </p>
              {bar !== null ? (
                <p className="mt-3 font-serif text-lg italic text-[#EFE6D2]/85" aria-live="polite">
                  {bar.occupied} of {bar.total} seats taken
                  {bar.occupied > 0 ? ' · Pierrot is awake.' : ' · Pierrot is asleep.'}
                </p>
              ) : (
                <p className="mt-3 font-serif text-lg italic text-[#EFE6D2]/85">
                  Fifteen seats. One host. Always night.
                </p>
              )}
              <div className="mt-1 flex gap-1.5" aria-hidden="true">
                {Array.from({ length: barTotal }, (_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 w-1.5 rotate-45 ${
                      bar !== null && i < bar.occupied
                        ? 'bg-[#D9A55B]'
                        : 'border border-[#EFE6D2]/35'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-4">
                <Link
                  href="/talks"
                  className="font-mono text-xs uppercase tracking-[0.22em] underline underline-offset-8 decoration-[#EFE6D2]/35 transition-colors hover:decoration-[#EFE6D2]"
                >
                  Enter the bar {ARROW}
                </Link>
              </p>
            </article>
          </Reveal>
        </div>

      </div>
    </section>
  );
}
