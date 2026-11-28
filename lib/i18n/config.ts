/**
 * Small, explicit language layer for the public pages that have editorial
 * translations. This is intentionally not a general i18n system: there is no
 * runtime translator, no message catalogue and no locale router.
 *
 * The Temple is one section with several real subroutes; its route table lives
 * here so metadata, the sitemap, route classification and the switcher all
 * read the same source.
 */

export const LANGUAGES = ['en', 'ru', 'de', 'fr', 'ar'] as const;

export type Language = (typeof LANGUAGES)[number];

export type SectionKey =
  | 'heritage'
  | 'krass'
  | 'lobby'
  | 'advising'
  | 'isakeyforall'
  | 'journal'
  | 'temple';

export type Direction = 'ltr' | 'rtl';

export const DEFAULT_LANGUAGE: Language = 'en';

export const SECTION_PATHS: Record<SectionKey, string> = {
  heritage: '/heritage',
  lobby: '/lobby',
  advising: '/advising',
  isakeyforall: '/isakeyforall',
  krass: '/heritage/krass',
  journal: '/journal',
  temple: '/temple',
};

/** Only these languages have real, edited content for each section. */
export const SECTION_LANGUAGES: Record<SectionKey, readonly Language[]> = {
  heritage: ['en', 'ru'],
  lobby: ['en', 'ru', 'de'],
  advising: ['en', 'ru', 'de', 'fr', 'ar'],
  isakeyforall: ['en', 'ru', 'de'],
  krass: ['en', 'ru'],
  journal: ['en', 'ru'],
  temple: ['en', 'ru', 'de'],
};

/**
 * The Temple is one section with several real subroutes. Each key maps to a
 * physical route that has an English page and localized /ru and /de pages.
 * Slug naming follows the existing convention (the localized URL keeps the
 * English slug and only prefixes the locale), so no URL is invented here.
 */
export type TempleRouteKey =
  | 'sanctuary'
  | 'vigil'
  | 'absolution'
  | 'cast'
  | 'tribute'
  | 'calm'
  | 'letitgo';

export const TEMPLE_ROUTE_PATHS: Record<TempleRouteKey, string> = {
  sanctuary: '/temple',
  vigil: '/vigil',
  absolution: '/absolution',
  cast: '/cast',
  tribute: '/tribute',
  calm: '/heartandangel/calm',
  letitgo: '/heartandangel/letitgo',
};

export const LANGUAGE_META: Record<
  Language,
  { label: string; nativeName: string; englishName: string; dir: Direction; ogLocale: string }
> = {
  en: { label: 'EN', nativeName: 'English', englishName: 'English', dir: 'ltr', ogLocale: 'en_US' },
  ru: { label: 'RU', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr', ogLocale: 'ru_RU' },
  de: { label: 'DE', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr', ogLocale: 'de_DE' },
  fr: { label: 'FR', nativeName: 'Français', englishName: 'French', dir: 'ltr', ogLocale: 'fr_FR' },
  ar: { label: 'AR', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl', ogLocale: 'ar_AR' },
};

export const SECTION_BY_PATH: Record<string, SectionKey> = {
  [SECTION_PATHS.heritage]: 'heritage',
  [SECTION_PATHS.lobby]: 'lobby',
  [SECTION_PATHS.advising]: 'advising',
  [SECTION_PATHS.isakeyforall]: 'isakeyforall',
  [SECTION_PATHS.krass]: 'krass',
  [SECTION_PATHS.journal]: 'journal',
  [SECTION_PATHS.temple]: 'temple',
};

export function getDirection(language: Language): Direction {
  return LANGUAGE_META[language].dir;
}

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

export function isSectionLanguage(section: SectionKey, value: string): value is Language {
  return (SECTION_LANGUAGES[section] as readonly string[]).includes(value);
}

/** English stays on the existing unprefixed route; other languages are prefixed. */
export function localizedRoute(path: string, language: Language): string {
  return language === DEFAULT_LANGUAGE ? path : `/${language}${path}`;
}

export function localizedPath(section: SectionKey, language: Language): string {
  return localizedRoute(SECTION_PATHS[section], language);
}

/** Alternates for a route whose available languages follow the section. */
export function routeAlternates(
  path: string,
  languages: readonly Language[]
): Record<string, string> {
  const alternates: Record<string, string> = {
    'x-default': localizedRoute(path, DEFAULT_LANGUAGE),
  };

  for (const language of languages) {
    alternates[language] = localizedRoute(path, language);
  }

  return alternates;
}

/** Every translated URL, including the self-referencing English one. */
export function languageAlternates(section: SectionKey): Record<string, string> {
  return routeAlternates(SECTION_PATHS[section], SECTION_LANGUAGES[section]);
}

/** URLs that should be listed in the sitemap in addition to the English route. */
export function translatedPaths(section: SectionKey): string[] {
  return SECTION_LANGUAGES[section]
    .filter((language) => language !== DEFAULT_LANGUAGE)
    .map((language) => localizedPath(section, language));
}

export function localizedTemplePath(
  route: TempleRouteKey,
  language: Language
): string {
  if (!isSectionLanguage('temple', language)) {
    throw new Error(`Temple has no ${language} translation for ${route}`);
  }

  return localizedRoute(TEMPLE_ROUTE_PATHS[route], language);
}

export function templeLanguageAlternates(
  route: TempleRouteKey
): Record<string, string> {
  return routeAlternates(TEMPLE_ROUTE_PATHS[route], SECTION_LANGUAGES.temple);
}

export function templeTranslatedPaths(route: TempleRouteKey): string[] {
  return SECTION_LANGUAGES.temple
    .filter((language) => language !== DEFAULT_LANGUAGE)
    .map((language) => localizedTemplePath(route, language));
}

export function languageFromPathname(pathname: string): Language {
  const first = pathname.split('/')[1];
  return isLanguage(first) ? first : DEFAULT_LANGUAGE;
}

/** Removes a locale prefix so route classification can stay locale-agnostic. */
export function stripLocalePrefix(pathname: string): string {
  const segments = pathname.split('/');

  if (segments.length > 1 && isLanguage(segments[1])) {
    const stripped = `/${segments.slice(2).join('/')}`;
    return stripped === '/' ? '/' : stripped.replace(/\/$/, '');
  }

  return pathname;
}
