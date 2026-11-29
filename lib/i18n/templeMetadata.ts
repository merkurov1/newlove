import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import {
  LANGUAGE_META,
  localizedTemplePath,
  templeLanguageAlternates,
  type TempleLanguage,
  type TempleRouteKey,
} from './config';
import { TEMPLE_COPY } from './temple';

const MEDIA = 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public';

const ROUTE_IMAGES: Record<TempleRouteKey, string> = {
  sanctuary: `${MEDIA}/heartandangel/Temple/IMG_1775.png`,
  calm: `${MEDIA}/media/Heart1.png`,
  letitgo: `${MEDIA}/media/IMG_0919.png`,
  absolution: `${MEDIA}/media/IMG_0947.png`,
  cast: `${MEDIA}/media/Heart1.png`,
  vigil: `${MEDIA}/media/IMG_0966.gif`,
  tribute: `${MEDIA}/media/Heart1.png`,
  support: `${MEDIA}/media/Heart1.png`,
};

const KEYWORDS: Record<TempleRouteKey, string[]> = {
  sanctuary: [
    'Digital Temple',
    'The Sanctuary',
    'Heart & Angel',
    'Merkurov Love',
    'digital ritual',
    'online sanctuary',
    'Anton Merkurov',
  ],
  calm: ['Keep Calm', 'Digital Temple', 'Heart & Angel', 'digital ritual', 'Anton Merkurov'],
  letitgo: ['Let It Go', 'Digital Temple', 'Heart & Angel', 'digital ritual', 'Anton Merkurov'],
  absolution: [
    'Absolution',
    'Digital Temple',
    'Heart & Angel',
    'digital ritual',
    'Anton Merkurov',
  ],
  cast: ['The Cast', 'Digital Temple', 'Heart & Angel', 'archetype', 'Anton Merkurov'],
  vigil: ['Vigil', 'Digital Temple', 'Heart & Angel', 'digital ritual', 'Anton Merkurov'],
  tribute: ['Tribute', 'Digital Temple', 'Heart & Angel', 'support', 'Anton Merkurov'],
  support: ['Support the Temple', 'Digital Temple', 'Heart & Angel', 'Stripe'],
};

/** Locale-specific discovery terms. EN/RU/DE keep their existing list. */
const LOCALIZED_KEYWORDS: Partial<Record<TempleLanguage, Record<TempleRouteKey, string[]>>> = {
  fr: {
    sanctuary: [
      'Temple numérique',
      'Le Sanctuaire',
      'Heart & Angel',
      'Merkurov Love',
      'rituel numérique',
      'sanctuaire en ligne',
      'Anton Merkurov',
    ],
    calm: ['Le Calme', 'Temple numérique', 'Heart & Angel', 'rituel numérique', 'Anton Merkurov'],
    letitgo: [
      'Lâcher prise',
      'Temple numérique',
      'Heart & Angel',
      'rituel numérique',
      'Anton Merkurov',
    ],
    absolution: [
      'Absolution',
      'Temple numérique',
      'Heart & Angel',
      'rituel numérique',
      'Anton Merkurov',
    ],
    cast: ['Le Tirage', 'Temple numérique', 'Heart & Angel', 'archétype', 'Anton Merkurov'],
    vigil: ['Veille', 'Temple numérique', 'Heart & Angel', 'rituel numérique', 'Anton Merkurov'],
    tribute: ['Offrande', 'Temple numérique', 'Heart & Angel', 'soutien', 'Anton Merkurov'],
    support: ['Soutenir le Temple', 'Temple numérique', 'Heart & Angel', 'Stripe'],
  },
  es: {
    sanctuary: [
      'Templo digital',
      'El Santuario',
      'Heart & Angel',
      'Merkurov Love',
      'ritual digital',
      'santuario en línea',
      'Anton Merkurov',
    ],
    calm: ['La Calma', 'Templo digital', 'Heart & Angel', 'ritual digital', 'Anton Merkurov'],
    letitgo: ['Soltar', 'Templo digital', 'Heart & Angel', 'ritual digital', 'Anton Merkurov'],
    absolution: [
      'Absolución',
      'Templo digital',
      'Heart & Angel',
      'ritual digital',
      'Anton Merkurov',
    ],
    cast: ['La Tirada', 'Templo digital', 'Heart & Angel', 'arquetipo', 'Anton Merkurov'],
    vigil: ['Vigilia', 'Templo digital', 'Heart & Angel', 'ritual digital', 'Anton Merkurov'],
    tribute: ['Ofrenda', 'Templo digital', 'Heart & Angel', 'apoyo', 'Anton Merkurov'],
    support: ['Apoyar el Templo', 'Templo digital', 'Heart & Angel', 'Stripe'],
  },
};

/**
 * One metadata policy for the whole Temple tree. Canonical and hreflang are
 * generated from the same real route table the pages use, so a locale can
 * never advertise a URL that does not exist.
 */
export function templeMetadata(
  route: TempleRouteKey,
  language: TempleLanguage
): Metadata {
  const meta = TEMPLE_COPY[language].meta[route];

  return pageMetadata({
    title: meta.title,
    description: meta.description,
    path: localizedTemplePath(route, language),
    type: 'website',
    locale: LANGUAGE_META[language].ogLocale,
    languages: templeLanguageAlternates(route),
    image: ROUTE_IMAGES[route],
    imageAlt: meta.ogTitle,
    keywords: LOCALIZED_KEYWORDS[language]?.[route] ?? KEYWORDS[route],
    authors: ['Anton Merkurov'],
    noindex: route === 'support',
  });
}
