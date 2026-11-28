'use client';

import { useEffect } from 'react';
import { getDirection, type Language } from '@/lib/i18n/config';

/**
 * Keep the document language in sync with the editorial page language.
 * The root layout is language-neutral, so localized sections declare their own
 * language without changing the global routing or metadata system.
 */
export default function HtmlLanguage({ lang }: { lang: Language }) {
  const dir = getDirection(lang);
  const script = `document.documentElement.lang=${JSON.stringify(
    lang
  )};document.documentElement.dir=${JSON.stringify(dir)};`;

  useEffect(() => {
    const previousLang = document.documentElement.lang || 'en';
    const previousDir = document.documentElement.dir || 'ltr';

    document.documentElement.lang = lang;
    document.documentElement.dir = dir;

    return () => {
      // An intercepted ritual modal can mount a second instance above the
      // Temple. Restore the value this instance replaced rather than forcing
      // English when the underlying localized page is still mounted.
      if (document.documentElement.lang === lang) {
        document.documentElement.lang = previousLang;
        document.documentElement.dir = previousDir;
      }
    };
  }, [dir, lang]);

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
