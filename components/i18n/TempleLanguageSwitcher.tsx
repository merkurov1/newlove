'use client';

import { usePathname } from 'next/navigation';
import React from 'react';
import {
  LANGUAGE_META,
  TEMPLE_LANGUAGES,
  equivalentTemplePath,
  type TempleLanguage,
} from '@/lib/i18n/config';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';

const LANGUAGE_CHOICE_KEY = 'merkurov.language-choice';

const SWITCHER_LABEL: Record<TempleLanguage, string> = {
  en: 'Language selection',
  ru: 'Выбор языка',
  de: 'Sprachauswahl',
};

function rememberLanguage(language: TempleLanguage) {
  try {
    window.localStorage.setItem(LANGUAGE_CHOICE_KEY, language);
  } catch {
    // A blocked localStorage must not break navigation.
  }
}

/**
 * One shared Temple language control.
 *
 * It keeps the current ritual when the equivalent path exists and falls back to
 * the Sanctuary only when the current URL is not a real Temple route. Links are
 * computed from the real route table, so the control can never emit a 404.
 */
export default function TempleLanguageSwitcher({
  className = '',
}: {
  className?: string;
}) {
  const pathname = usePathname();
  const { language } = useTempleLocale();

  return (
    <nav
      aria-label={SWITCHER_LABEL[language]}
      dir="ltr"
      className={`flex items-center gap-0.5 rounded-full border border-current/15 bg-white/55 p-0.5 shadow-[0_12px_30px_rgba(58,46,30,0.06)] backdrop-blur-md ${className}`}
      data-testid="temple-language-switcher"
    >
      {TEMPLE_LANGUAGES.map((target) => {
        const active = target === language;

        return (
          /*
           * A plain anchor, not next/link: switching the language must load the
           * target document so its `<html lang>` is correct from the first
           * byte. A client-side Link would be caught by the ritual modal
           * interceptors when the target is a sibling of the current locale
           * tree, leaving the old document language and stacking two layouts.
           */
          <a
            key={target}
            href={equivalentTemplePath(pathname, target)}
            hrefLang={target}
            aria-current={active ? 'page' : undefined}
            aria-label={`${LANGUAGE_META[target].englishName} (${LANGUAGE_META[target].label})`}
            onClick={() => rememberLanguage(target)}
            className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
              active
                ? 'bg-[#1D1B18] text-[#F5F2EB]'
                : 'text-[#6F6A60] hover:text-[#1D1B18]'
            }`}
          >
            {LANGUAGE_META[target].label}
          </a>
        );
      })}
    </nav>
  );
}
