'use client';

import Link from 'next/link';
import SoundToggle from '@/components/SoundToggle';
import type { ReactNode } from 'react';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import TempleLanguageSwitcher from '@/components/i18n/TempleLanguageSwitcher';

export default function TempleTopBar({
  backTo = 'world',
  right,
  tone = 'ritual',
}: {
  backTo?: 'world' | 'temple';
  right?: ReactNode;
  /**
   * `ritual` is the dark amber chrome used by the older ritual routes.
   * `sanctuary` reads the shared Temple token scope instead, so a chapel page
   * such as /cast can reuse this bar without a second header component.
   */
  tone?: 'ritual' | 'sanctuary';
}) {
  const { copy, path } = useTempleLocale();

  const href =
    backTo === 'world'
      ? '/heartandangel/world'
      : path('sanctuary');

  const label =
    backTo === 'world'
      ? copy.nav.backToWorld
      : copy.nav.backToTemple;

  return (
    <div
      className={`temple-topbar${
        tone === 'sanctuary' ? ' temple-topbar--sanctuary' : ''
      }`}
    >
      <Link
        href={href}
        className="temple-topbar__back"
        aria-label={label}
      >
        <span className="temple-topbar__back-full" aria-hidden="true">
          <span aria-hidden="true">
            ←
          </span>

          <span>
            {label}
          </span>
        </span>

        {/*
         * Narrow phones keep the same destination and accessible name but use
         * the localized short ritual label, so the header never truncates the
         * control while the language and sound tools remain reachable.
         */}
        <span className="temple-topbar__back-short" aria-hidden="true">
          {backTo === 'temple' ? copy.ritualModal.backToTemple : `← ${label}`}
        </span>
      </Link>

      <div className="temple-topbar__actions">
        <TempleLanguageSwitcher className="mr-2" />

        <SoundToggle
          className={
            tone === 'sanctuary'
              ? 'px-3 py-2 border border-[color:var(--line-strong)] bg-[var(--control)] text-[color:var(--ink)]'
              : 'px-3 py-2 border border-amber-300/20 bg-black/40 text-amber-100 hover:border-amber-300/50'
          }
          iconClassName={
            tone === 'sanctuary'
              ? 'text-[color:var(--gold)]'
              : 'text-pink-400'
          }
        />

        {right}
      </div>
    </div>
  );
}