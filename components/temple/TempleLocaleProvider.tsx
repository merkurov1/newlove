'use client';

import React, { createContext, useContext, useEffect } from 'react';
import {
  localizedTemplePath,
  type TempleLanguage,
  type TempleRouteKey,
} from '@/lib/i18n/config';
import { TEMPLE_COPY, type TempleCopy } from '@/lib/i18n/temple';
import { CAST_COPY, type CastCopy } from '@/lib/i18n/cast';

type TempleLocale = {
  language: TempleLanguage;
  copy: TempleCopy;
  cast: CastCopy;
  path: (route: TempleRouteKey) => string;
};

const TempleLocaleContext = createContext<TempleLocale>({
  language: 'en',
  copy: TEMPLE_COPY.en,
  cast: CAST_COPY.en,
  path: (route) => localizedTemplePath(route, 'en'),
});

export function TempleLocaleProvider({
  language,
  children,
}: {
  language: TempleLanguage;
  children: React.ReactNode;
}) {
  const value: TempleLocale = {
    language,
    copy: TEMPLE_COPY[language],
    cast: CAST_COPY[language],
    path: (route) => localizedTemplePath(route, language),
  };

  // The server already sends the right <html lang> in the first byte. A soft
  // client navigation keeps the root layout mounted, so the document attribute
  // must follow the locale of the newly mounted Temple tree.
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = 'ltr';
  }, [language]);

  return (
    <TempleLocaleContext.Provider value={value}>
      {children}
    </TempleLocaleContext.Provider>
  );
}

/** Components outside a localized Temple tree keep the English behaviour. */
export function useTempleLocale(): TempleLocale {
  return useContext(TempleLocaleContext);
}
