'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  getDirection,
  isTempleLanguage,
  languageFromPath,
} from '@/lib/i18n/config';

/**
 * The root layout is shared by every locale and stays mounted during a soft
 * navigation. The first server response gets its language from the request
 * header; this component keeps the document attribute correct after the
 * visitor moves between localized and unprefixed pages.
 */
export default function HtmlLocaleSync() {
  const pathname = usePathname() || '/';

  useEffect(() => {
    const language = languageFromPath(pathname);

    document.documentElement.lang = language;
    document.documentElement.dir = isTempleLanguage(language)
      ? getDirection(language)
      : 'ltr';
  }, [pathname]);

  return null;
}
