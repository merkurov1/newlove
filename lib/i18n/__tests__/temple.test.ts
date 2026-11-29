import fs from 'node:fs';
import path from 'node:path';
import {
  TEMPLE_LANGUAGES,
  equivalentTemplePath,
  localizedTemplePath,
  templeLanguageAlternates,
  templeRouteFromPath,
  TEMPLE_ROUTE_KEYS,
} from '../config';
import { TEMPLE_COPY } from '../temple';
import { CAST_COPY, CAST_QUESTIONS } from '../cast';
import { templeMetadata } from '../templeMetadata';

describe('Temple locale routing', () => {
  it('maps every declared route in all three languages', () => {
    for (const route of TEMPLE_ROUTE_KEYS) {
      for (const language of TEMPLE_LANGUAGES) {
        const path = localizedTemplePath(route, language);

        expect(templeRouteFromPath(path)).toEqual({ route, language });
      }
    }
  });

  it('keeps English unprefixed and prefixes RU and DE with the same slug', () => {
    expect(localizedTemplePath('sanctuary', 'en')).toBe('/temple');
    expect(localizedTemplePath('sanctuary', 'ru')).toBe('/ru/temple');
    expect(localizedTemplePath('sanctuary', 'de')).toBe('/de/temple');
    expect(localizedTemplePath('cast', 'ru')).toBe('/ru/cast');
    expect(localizedTemplePath('calm', 'de')).toBe('/de/heartandangel/calm');
  });

  it('has a real page behind every EN/RU/DE ritual URL', () => {
    for (const route of TEMPLE_ROUTE_KEYS) {
      for (const language of TEMPLE_LANGUAGES) {
        const url = localizedTemplePath(route, language);
        const page = path.join(
          process.cwd(),
          'app',
          ...url.split('/').filter(Boolean),
          'page.tsx'
        );

        expect({ url, exists: fs.existsSync(page) }).toEqual({
          url,
          exists: true,
        });
      }
    }
  });

  it('does not mistake a ritual path for the Sanctuary or support route', () => {
    expect(templeRouteFromPath('/temple/support')).toEqual({
      route: 'support',
      language: 'en',
    });
    expect(templeRouteFromPath('/ru/temple/support')).toEqual({
      route: 'support',
      language: 'ru',
    });
  });

  it('returns an equivalent ritual path and a Sanctuary fallback', () => {
    expect(equivalentTemplePath('/ru/vigil', 'de')).toBe('/de/vigil');
    expect(equivalentTemplePath('/temple/cast', 'ru')).toBe('/ru/temple');
    expect(equivalentTemplePath('/ru/advising', 'de')).toBe('/de/temple');
    expect(equivalentTemplePath(null, 'ru')).toBe('/ru/temple');
  });

  it('only advertises real EN/RU/DE alternates', () => {
    const alternates = templeLanguageAlternates('absolution');

    expect(alternates).toEqual({
      'x-default': '/absolution',
      en: '/absolution',
      ru: '/ru/absolution',
      de: '/de/absolution',
    });
    expect(alternates).not.toHaveProperty('fr');
    expect(alternates).not.toHaveProperty('ar');
  });
});

describe('Temple dictionaries', () => {
  it('ships the same shape in EN, RU and DE', () => {
    for (const language of TEMPLE_LANGUAGES) {
      const copy = TEMPLE_COPY[language];

      expect(copy.sanctuary.title.length).toBeGreaterThan(0);
      expect(copy.meta.sanctuary.description.length).toBeGreaterThan(0);
      expect(copy.chronicles.ritualsKept.length).toBeGreaterThan(0);
      expect(copy.absolution.burdenOptions.doomscroll.length).toBeGreaterThan(0);
      expect(copy.vigil.sendSpark.length).toBeGreaterThan(0);
      expect(copy.tribute.errors.generic.length).toBeGreaterThan(0);
      expect(CAST_COPY[language].labels.archetype.length).toBeGreaterThan(0);
      expect(CAST_QUESTIONS[language]).toHaveLength(10);
    }

    expect(Object.keys(TEMPLE_COPY)).toEqual(['en', 'ru', 'de']);
  });

  it('translates the Sanctuary title instead of copying English', () => {
    expect(TEMPLE_COPY.en.sanctuary.title).toBe('Digital Temple');
    expect(TEMPLE_COPY.ru.sanctuary.title).toBe('Цифровой храм');
    expect(TEMPLE_COPY.de.sanctuary.title).toBe('Digitaler Tempel');
  });
});

describe('Temple metadata', () => {
  it('uses a self-referencing canonical and only existing hreflang URLs', () => {
    const metadata = templeMetadata('cast', 'ru');
    const alternates = metadata.alternates as Record<string, unknown>;

    expect(alternates.canonical).toContain('/ru/cast');
    expect(alternates.languages).toEqual(
      expect.objectContaining({
        en: expect.stringContaining('/cast'),
        ru: expect.stringContaining('/ru/cast'),
        de: expect.stringContaining('/de/cast'),
      })
    );
    expect(alternates.languages).not.toHaveProperty('fr');
    expect(metadata.description).toBe(TEMPLE_COPY.ru.meta.cast.description);
  });

  it('does not index the checkout support route', () => {
    const metadata = templeMetadata('support', 'de');

    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });
});
