import type { Metadata } from 'next';

import { pageMetadata } from '@/lib/seo';
import {
  LANGUAGE_META,
  localizedRoute,
  localizedTemplePath,
  templeLanguageAlternates,
  type TempleRouteKey,
} from './config';
import { TEMPLE_COPY, type TempleLanguage } from './temple';

export function templeMetadata(
  route: TempleRouteKey,
  lang: TempleLanguage
): Metadata {
  const copy = TEMPLE_COPY[lang].meta[route];

  return pageMetadata({
    title: copy.title,
    description: copy.description,
    path: localizedTemplePath(route, lang),
    image: copy.image,
    imageAlt: copy.imageAlt,
    type: 'website',
    locale: LANGUAGE_META[lang].ogLocale,
    languages: templeLanguageAlternates(route),
  });
}

/**
 * The support step is a payment surface, not an editorial page: it stays
 * noindex and deliberately has no hreflang alternates.
 */
export function templeSupportMetadata(lang: TempleLanguage): Metadata {
  const copy = TEMPLE_COPY[lang].support.meta;

  return pageMetadata({
    title: copy.title,
    description: copy.description,
    path: localizedRoute('/temple/support', lang),
    image: copy.image,
    imageAlt: copy.imageAlt,
    locale: LANGUAGE_META[lang].ogLocale,
    noindex: true,
  });
}
