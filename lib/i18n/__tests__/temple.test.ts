import fs from 'node:fs';
import path from 'node:path';
import {
  LANGUAGES,
  SECTION_LANGUAGES,
  TEMPLE_ROUTE_PATHS,
  localizedTemplePath,
  stripLocalePrefix,
  templeLanguageAlternates,
  templeTranslatedPaths,
  type TempleRouteKey,
} from '../config';
import { TEMPLE_COPY, type TempleLanguage } from '../temple';
import { templeMetadata, templeSupportMetadata } from '../templeSeo';

const TEMPLE_LANGUAGES: TempleLanguage[] = ['en', 'ru', 'de'];
const TEMPLE_ROUTES = Object.keys(TEMPLE_ROUTE_PATHS) as TempleRouteKey[];

describe('Temple localization configuration', () => {
  it('advertises exactly English, Russian and German for the Temple', () => {
    expect(SECTION_LANGUAGES.temple).toEqual(['en', 'ru', 'de']);
    expect(SECTION_LANGUAGES.temple).not.toContain('fr');
    expect(SECTION_LANGUAGES.temple).not.toContain('ar');
  });

  it('keeps English unprefixed and prefixes every localized Temple subroute', () => {
    for (const route of TEMPLE_ROUTES) {
      const path = TEMPLE_ROUTE_PATHS[route];

      expect(localizedTemplePath(route, 'en')).toBe(path);
      expect(localizedTemplePath(route, 'ru')).toBe(`/ru${path}`);
      expect(localizedTemplePath(route, 'de')).toBe(`/de${path}`);
      expect(() => localizedTemplePath(route, 'fr')).toThrow();
      expect(() => localizedTemplePath(route, 'ar')).toThrow();
    }
  });

  it('builds self-referencing hreflang alternates for every real subroute', () => {
    for (const route of TEMPLE_ROUTES) {
      const alternates = templeLanguageAlternates(route);

      expect(alternates['x-default']).toBe(localizedTemplePath(route, 'en'));

      for (const language of TEMPLE_LANGUAGES) {
        expect(alternates[language]).toBe(
          localizedTemplePath(route, language)
        );
      }

      expect(Object.keys(alternates).sort()).toEqual(
        ['de', 'en', 'ru', 'x-default'].sort()
      );
      expect(templeTranslatedPaths(route)).toEqual([
        localizedTemplePath(route, 'ru'),
        localizedTemplePath(route, 'de'),
      ]);
    }
  });

  it('recognizes localized Temple routes without changing route identity', () => {
    expect(stripLocalePrefix('/ru/temple')).toBe('/temple');
    expect(stripLocalePrefix('/de/temple/vigil')).toBe('/temple/vigil');
    expect(stripLocalePrefix('/ru/vigil/')).toBe('/vigil');
    expect(stripLocalePrefix('/temple')).toBe('/temple');
    expect(stripLocalePrefix('/heartandangel/de')).toBe('/heartandangel/de');
  });

  it('has a real localized page file for every advertised Temple route', () => {
    for (const route of TEMPLE_ROUTES) {
      for (const language of TEMPLE_LANGUAGES) {
        const localized = localizedTemplePath(route, language);
        const segments = localized.split('/').filter(Boolean);
        const file = path.join(process.cwd(), 'app', ...segments, 'page.tsx');

        expect(fs.existsSync(file)).toBe(true);
      }
    }

    for (const language of ['ru', 'de'] as const) {
      for (const route of [
        'vigil',
        'absolution',
        'cast',
        'tribute',
      ] as const) {
        expect(
          fs.existsSync(
            path.join(process.cwd(), 'app', '@modal', `(.)${language}`, route, 'page.tsx')
          )
        ).toBe(true);
      }
    }
  });

  it('does not invent FR or AR dictionaries or routes', () => {
    expect(Object.keys(TEMPLE_COPY).sort()).toEqual(['de', 'en', 'ru']);
    expect(LANGUAGES).toEqual(expect.arrayContaining(['fr', 'ar']));
    expect(TEMPLE_LANGUAGES).not.toContain('fr' as never);
  });
});

describe('Temple dictionary completeness', () => {
  const collectShape = (value: unknown): string[] => {
    if (typeof value === 'function') return ['function'];
    if (value && typeof value === 'object') {
      return Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .flatMap(([key, item]) => [
          key,
          ...collectShape(item).map((child) => `${key}.${child}`),
        ]);
    }

    return [typeof value];
  };

  it('has the same nested keys and value types in all three languages', () => {
    const reference = collectShape(TEMPLE_COPY.en);

    expect(collectShape(TEMPLE_COPY.ru)).toEqual(reference);
    expect(collectShape(TEMPLE_COPY.de)).toEqual(reference);
  });

  it('never leaves a visible system string empty', () => {
    const walk = (value: unknown, path: string): void => {
      if (typeof value === 'string') {
        if (path.endsWith('.dayNames.header') || path.endsWith('.dayNames.empty')) {
          return;
        }
        expect(`${path}:${value}`).not.toMatch(/:$/);
        return;
      }

      if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, `${path}[${index}]`));
        return;
      }

      if (value && typeof value === 'object') {
        Object.entries(value as Record<string, unknown>).forEach(([key, item]) =>
          walk(item, `${path}.${key}`)
        );
      }
    };

    walk(TEMPLE_COPY.en, 'en');
    walk(TEMPLE_COPY.ru, 'ru');
    walk(TEMPLE_COPY.de, 'de');
  });

  it('keeps the edited English copy as the source of truth', () => {
    expect(TEMPLE_COPY.en.templeHome.title).toBe('Digital Temple');
    expect(TEMPLE_COPY.en.vigil.title).toBe('Vigil');
    expect(TEMPLE_COPY.en.absolution.receiptHeader).toBe('SANCTUARY OF LIGHT');
    expect(TEMPLE_COPY.en.cast.stageLabel).toBe('The Cast');
    expect(TEMPLE_COPY.en.tribute.title).toBe('TRIBUTE');
    expect(TEMPLE_COPY.en.templeHome.chronicleEmpty).toBe(
      'No traces yet. The first ritual will leave a mark.'
    );
  });

  it('emits self-referencing canonical and hreflang metadata per locale', () => {
    for (const route of TEMPLE_ROUTES) {
      for (const language of TEMPLE_LANGUAGES) {
        const meta = templeMetadata(route, language);
        const path = localizedTemplePath(route, language);

        expect(meta.alternates?.canonical).toBe(
          `https://www.merkurov.love${path}`
        );
        expect(meta.alternates?.languages).toEqual(
          Object.fromEntries(
            Object.entries(templeLanguageAlternates(route)).map(
              ([key, value]) => [key, `https://www.merkurov.love${value}`]
            )
          )
        );
        expect(meta.openGraph?.url).toBe(
          `https://www.merkurov.love${path}`
        );
      }
    }
  });

  it('keeps the localized support step noindex and outside hreflang', () => {
    const meta = templeSupportMetadata('ru');

    expect(meta.alternates?.canonical).toBe(
      'https://www.merkurov.love/ru/temple/support'
    );
    expect(meta.alternates?.languages).toBeUndefined();
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it('keeps German long-form labels available for the layout', () => {
    const longStrings = [
      TEMPLE_COPY.de.templeHome.lede,
      TEMPLE_COPY.de.templeHome.tracesNote(7),
      TEMPLE_COPY.de.absolution.privacy,
      TEMPLE_COPY.de.cast.disclosure,
      TEMPLE_COPY.de.tribute.telegramFallback,
    ];

    for (const value of longStrings) {
      expect(value.length).toBeGreaterThan(30);
    }
  });
});
