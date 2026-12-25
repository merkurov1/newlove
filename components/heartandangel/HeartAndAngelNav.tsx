import Link from 'next/link';
import typography from './typography.module.css';

export const HEART_AND_ANGEL_NAV = [
  { label: 'World', href: '/heartandangel/world' },
  { label: 'Temple', href: '/temple' },
  { label: 'Strips', href: '/heartandangel/strips' },
  { label: 'Videos', href: '/heartandangel/videos' },
  { label: 'Card', href: '/heartandangel/card' },
  { label: 'About', href: '/heartandangel/about' },
] as const;

export type HeartAndAngelSection =
  (typeof HEART_AND_ANGEL_NAV)[number]['label'];

/**
 * The one project menu: World → Temple → Strips → Videos → Card → About.
 * Quiet thin line under the site header; no second navigation anywhere.
 */
export default function HeartAndAngelNav({
  current,
}: {
  current?: HeartAndAngelSection;
}) {
  return (
    <nav
      aria-label="Heart & Angel"
      className={`${typography.sans} border-b border-[#D9D2C7] bg-[#FAF8F5] px-6`}
    >
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-7 gap-y-2 py-4">
        <Link
          href="/heartandangel"
          className="mr-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#141210] transition hover:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141210]"
        >
          Heart &amp; Angel
        </Link>
        {HEART_AND_ANGEL_NAV.map((item) => {
          const isCurrent = item.label === current;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent ? 'page' : undefined}
              className={`text-[11px] uppercase tracking-[0.18em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141210] ${
                isCurrent
                  ? 'font-semibold text-[#141210] underline underline-offset-4'
                  : 'text-[#5B544C] hover:text-[#141210]'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
