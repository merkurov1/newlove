/**
 * Small, explicit language layer for the five public pages that have
 * editorial translations. This is intentionally not a general i18n system:
 * there is no runtime translator, no message catalogue and no locale router.
 */

export const LANGUAGES = ['en', 'ru', 'de', 'fr', 'es', 'ar', 'it', 'tr'] as const;

export type Language = (typeof LANGUAGES)[number];

export type SectionKey = 'heritage' | 'krass' | 'lobby' | 'advising' | 'isakeyforall' | 'journal';

export type Direction = 'ltr' | 'rtl';

export const DEFAULT_LANGUAGE: Language = 'en';

export const SECTION_PATHS: Record<SectionKey, string> = {
  heritage: '/heritage',
  lobby: '/lobby',
  advising: '/advising',
  isakeyforall: '/isakeyforall',
  krass: '/heritage/krass',
  journal: '/journal',
};

/** Only these languages have real, edited content for each section. */
export const SECTION_LANGUAGES: Record<SectionKey, readonly Language[]> = {
  heritage: ['en', 'ru'],
  lobby: ['en', 'ru', 'de'],
  advising: ['en', 'ru', 'de', 'fr', 'ar'],
  isakeyforall: ['en', 'ru', 'de'],
  krass: ['en', 'ru'],
  journal: ['en', 'ru'],
};

export const LANGUAGE_META: Record<
  Language,
  { label: string; nativeName: string; englishName: string; dir: Direction; ogLocale: string }
> = {
  en: { label: 'EN', nativeName: 'English', englishName: 'English', dir: 'ltr', ogLocale: 'en_US' },
  ru: { label: 'RU', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr', ogLocale: 'ru_RU' },
  de: { label: 'DE', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr', ogLocale: 'de_DE' },
  fr: { label: 'FR', nativeName: 'Français', englishName: 'French', dir: 'ltr', ogLocale: 'fr_FR' },
  es: { label: 'ES', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr', ogLocale: 'es_ES' },
  ar: { label: 'AR', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl', ogLocale: 'ar_AR' },
  it: { label: 'IT', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr', ogLocale: 'it_IT' },
  tr: { label: 'TR', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr', ogLocale: 'tr_TR' },
};

export const SECTION_BY_PATH: Record<string, SectionKey> = {
  [SECTION_PATHS.heritage]: 'heritage',
  [SECTION_PATHS.lobby]: 'lobby',
  [SECTION_PATHS.advising]: 'advising',
  [SECTION_PATHS.isakeyforall]: 'isakeyforall',
  [SECTION_PATHS.krass]: 'krass',
  [SECTION_PATHS.journal]: 'journal',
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
export function localizedPath(section: SectionKey, language: Language): string {
  const path = SECTION_PATHS[section];
  return language === 'en' ? path : `/${language}${path}`;
}

/** Every translated URL, including the self-referencing English one. */
export function languageAlternates(section: SectionKey): Record<string, string> {
  const alternates: Record<string, string> = {
    'x-default': localizedPath(section, DEFAULT_LANGUAGE),
  };

  for (const language of SECTION_LANGUAGES[section]) {
    alternates[language] = localizedPath(section, language);
  }

  return alternates;
}

/** URLs that should be listed in the sitemap in addition to the English route. */
export function translatedPaths(section: SectionKey): string[] {
  return SECTION_LANGUAGES[section]
    .filter((language) => language !== DEFAULT_LANGUAGE)
    .map((language) => localizedPath(section, language));
}

/**
 * The Temple is a small route tree rather than a single page: the Sanctuary
 * and every ritual share one locale policy. Keeping the real paths here means
 * the language switcher, metadata, sitemap and internal links can never invent
 * a translated URL that has no page behind it.
 */
export const TEMPLE_LANGUAGES = ['en', 'ru', 'de', 'fr', 'es'] as const;

export type TempleLanguage = (typeof TEMPLE_LANGUAGES)[number];

/** Fixed Intl locale for dates inside the Temple, independent of the browser. */
export const TEMPLE_DATE_LOCALES: Record<TempleLanguage, string> = {
  en: 'en-GB',
  ru: 'ru-RU',
  de: 'de-DE',
  fr: 'fr-FR',
  es: 'es-ES',
};

export type TempleRouteKey =
  | 'sanctuary'
  | 'calm'
  | 'letitgo'
  | 'absolution'
  | 'cast'
  | 'vigil'
  | 'tribute';

/** Canonical English paths. Localized routes reuse the same slugs. */
export const TEMPLE_ROUTE_PATHS: Record<TempleRouteKey, string> = {
  sanctuary: '/temple',
  calm: '/heartandangel/calm',
  letitgo: '/heartandangel/letitgo',
  absolution: '/absolution',
  cast: '/cast',
  vigil: '/vigil',
  tribute: '/tribute',
};

/**
 * Legacy English aliases that no longer render a page.
 *
 * `/temple/support` was the temporary checkout step. Tribute is now the one
 * canonical support page, so the alias only redirects and never enters the
 * sitemap, hreflang map or language switcher.
 */
export const TEMPLE_LEGACY_ROUTE_PATHS: Record<string, TempleRouteKey> = {
  '/temple/support': 'tribute',
};

export const TEMPLE_ROUTE_KEYS = Object.keys(
  TEMPLE_ROUTE_PATHS
) as TempleRouteKey[];

export function isTempleLanguage(value: string): value is TempleLanguage {
  return (TEMPLE_LANGUAGES as readonly string[]).includes(value);
}

/** English stays unprefixed; every other Temple locale is prefixed. */
export function localizedTemplePath(
  route: TempleRouteKey,
  language: TempleLanguage
): string {
  const path = TEMPLE_ROUTE_PATHS[route];
  return language === 'en' ? path : `/${language}${path}`;
}

/** Every real Temple URL for one ritual route. */
export function templeLanguageAlternates(
  route: TempleRouteKey
): Record<string, string> {
  const alternates: Record<string, string> = {
    'x-default': localizedTemplePath(route, 'en'),
  };

  for (const language of TEMPLE_LANGUAGES) {
    alternates[language] = localizedTemplePath(route, language);
  }

  return alternates;
}

export type TemplePathMatch = {
  route: TempleRouteKey;
  language: TempleLanguage;
};

/**
 * Resolves a real Temple pathname (English or prefixed) to its route key and
 * locale. The longest path wins so `/temple/support` is never mistaken for
 * `/temple`. Unknown paths return null; callers fall back explicitly instead
 * of guessing a URL.
 */
export function templeRouteFromPath(pathname: string): TemplePathMatch | null {
  if (!pathname) return null;

  const normalized =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;

  for (const language of TEMPLE_LANGUAGES) {
    const prefix = language === 'en' ? '' : `/${language}`;

    for (const route of [...TEMPLE_ROUTE_KEYS].sort(
      (a, b) =>
        TEMPLE_ROUTE_PATHS[b].length - TEMPLE_ROUTE_PATHS[a].length
    )) {
      if (normalized === `${prefix}${TEMPLE_ROUTE_PATHS[route]}`) {
        return { route, language };
      }
    }
  }

  return null;
}

/**
 * Resolves a legacy Temple alias (English or prefixed) to the canonical ritual
 * and locale it should redirect to. Aliases never render and never get their
 * own metadata.
 */
export function templeLegacyRedirectFromPath(
  pathname: string
): TemplePathMatch | null {
  if (!pathname) return null;

  const normalized =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;

  for (const language of TEMPLE_LANGUAGES) {
    const prefix = language === 'en' ? '' : `/${language}`;

    for (const [legacyPath, route] of Object.entries(
      TEMPLE_LEGACY_ROUTE_PATHS
    )) {
      if (normalized === `${prefix}${legacyPath}`) {
        return { route, language };
      }
    }
  }

  return null;
}

/** The localized canonical URL a legacy alias must permanently redirect to. */
export function legacyTempleRedirectPath(pathname: string): string | null {
  const match = templeLegacyRedirectFromPath(pathname);
  return match ? localizedTemplePath(match.route, match.language) : null;
}

/**
 * The localized equivalent of the current Temple path. Returns the Sanctuary
 * when the current path is not a real Temple route, so a switcher can never
 * navigate to a 404.
 */
export function equivalentTemplePath(
  pathname: string | null | undefined,
  language: TempleLanguage
): string {
  const match = pathname ? templeRouteFromPath(pathname) : null;
  return localizedTemplePath(match?.route ?? 'sanctuary', language);
}

/** Non-English Temple URLs for the sitemap. */
export function translatedTemplePaths(route: TempleRouteKey): string[] {
  return TEMPLE_LANGUAGES.filter(
    (language) => language !== 'en'
  ).map((language) => localizedTemplePath(route, language));
}

/** Locale inferred from a pathname prefix, used for the server `<html lang>`. */
export function languageFromPath(pathname: string): Language {
  const first = pathname.split('/').filter(Boolean)[0];
  if (first && isLanguage(first)) return first;
  // Russian-first surfaces without a locale prefix.
  if (pathname === '/flow-issues' || pathname.startsWith('/flow-issues/')) return 'ru';
  if (pathname === '/talks' || pathname.startsWith('/talks/')) return 'ru';
  return DEFAULT_LANGUAGE;
}

const ALL_TEMPLE_PATHS = new Set(
  TEMPLE_ROUTE_KEYS.flatMap((route) =>
    TEMPLE_LANGUAGES.map((language) => localizedTemplePath(route, language))
  )
);

export function isTemplePath(pathname: string): boolean {
  const normalized =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;
  return ALL_TEMPLE_PATHS.has(normalized);
}
