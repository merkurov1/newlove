import fs from 'node:fs';
import path from 'node:path';
import {
  TEMPLE_LANGUAGES,
  TEMPLE_ROUTE_PATHS,
  equivalentTemplePath,
  legacyTempleRedirectPath,
  localizedTemplePath,
  templeLanguageAlternates,
  templeLegacyRedirectFromPath,
  templeRouteFromPath,
  TEMPLE_ROUTE_KEYS,
} from '../config';
import { TEMPLE_COPY } from '../temple';
import { CAST_COPY, CAST_QUESTIONS } from '../cast';
import { templeMetadata } from '../templeMetadata';

describe('Temple locale routing', () => {
  it('maps every declared route in all five languages', () => {
    for (const route of TEMPLE_ROUTE_KEYS) {
      for (const language of TEMPLE_LANGUAGES) {
        const path = localizedTemplePath(route, language);

        expect(templeRouteFromPath(path)).toEqual({ route, language });
      }
    }
  });

  it('keeps English unprefixed and prefixes every other Temple locale with the same slug', () => {
    expect(localizedTemplePath('sanctuary', 'en')).toBe('/temple');
    expect(localizedTemplePath('sanctuary', 'ru')).toBe('/ru/temple');
    expect(localizedTemplePath('sanctuary', 'de')).toBe('/de/temple');
    expect(localizedTemplePath('sanctuary', 'fr')).toBe('/fr/temple');
    expect(localizedTemplePath('sanctuary', 'es')).toBe('/es/temple');
    expect(localizedTemplePath('cast', 'ru')).toBe('/ru/cast');
    expect(localizedTemplePath('calm', 'de')).toBe('/de/heartandangel/calm');
    expect(localizedTemplePath('calm', 'fr')).toBe('/fr/heartandangel/calm');
    expect(localizedTemplePath('calm', 'es')).toBe('/es/heartandangel/calm');
  });

  it('has a real page behind every Temple ritual URL', () => {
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

  it('does not mistake a canonical ritual path for a legacy support alias', () => {
    expect(templeRouteFromPath('/temple/support')).toBeNull();
    expect(templeRouteFromPath('/ru/temple/support')).toBeNull();

    expect(templeLegacyRedirectFromPath('/temple/support')).toEqual({
      route: 'tribute',
      language: 'en',
    });
    expect(templeLegacyRedirectFromPath('/ru/temple/support')).toEqual({
      route: 'tribute',
      language: 'ru',
    });
    expect(legacyTempleRedirectPath('/de/temple/support')).toBe('/de/tribute');
    expect(legacyTempleRedirectPath('/es/temple/support')).toBe('/es/tribute');
  });

  it('keeps /tribute as the only canonical support route', () => {
    expect(TEMPLE_ROUTE_PATHS.tribute).toBe('/tribute');
    expect(TEMPLE_ROUTE_PATHS).not.toHaveProperty('support');
    expect(localizedTemplePath('tribute', 'fr')).toBe('/fr/tribute');
  });

  it('ships a redirect route for every legacy support alias', () => {
    for (const language of TEMPLE_LANGUAGES) {
      const alias = localizedTemplePath('tribute', language).replace(
        /\/tribute$/,
        '/temple/support'
      );
      const route = path.join(
        process.cwd(),
        'app',
        ...alias.split('/').filter(Boolean),
        'route.ts'
      );

      expect({ alias, exists: fs.existsSync(route) }).toEqual({
        alias,
        exists: true,
      });
    }
  });

  it('returns an equivalent ritual path and a Sanctuary fallback', () => {
    expect(equivalentTemplePath('/ru/vigil', 'de')).toBe('/de/vigil');
    expect(equivalentTemplePath('/temple/cast', 'ru')).toBe('/ru/temple');
    expect(equivalentTemplePath('/ru/advising', 'de')).toBe('/de/temple');
    expect(equivalentTemplePath(null, 'ru')).toBe('/ru/temple');
  });

  it('only advertises real Temple alternates', () => {
    const alternates = templeLanguageAlternates('absolution');

    expect(alternates).toEqual({
      'x-default': '/absolution',
      en: '/absolution',
      ru: '/ru/absolution',
      de: '/de/absolution',
      fr: '/fr/absolution',
      es: '/es/absolution',
    });
    expect(alternates).not.toHaveProperty('ar');
  });
});

type Shape = Record<string, string>;

function collectShape(value: unknown, prefix = ''): Shape {
  if (typeof value === 'function') return { [prefix]: 'function' };
  if (Array.isArray(value)) return { [prefix]: `array:${value.length}` };
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).reduce<Shape>(
      (shape, [key, child]) => ({
        ...shape,
        ...collectShape(child, prefix ? `${prefix}.${key}` : key),
      }),
      {}
    );
  }

  return { [prefix]: typeof value };
}

function collectStrings(value: unknown, prefix = ''): Array<[string, string]> {
  if (typeof value === 'string') return [[prefix, value]];
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, child]) => collectStrings(child, prefix ? `${prefix}.${key}` : key)
    );
  }

  return [];
}

describe('Temple dictionaries', () => {
  it('ships the same complete shape in every Temple language', () => {
    const reference = collectShape(TEMPLE_COPY.en);

    for (const language of TEMPLE_LANGUAGES) {
      const copy = TEMPLE_COPY[language];

      expect(collectShape(copy)).toEqual(reference);
      expect(copy.meta.sanctuary.description.length).toBeGreaterThan(0);
      expect(copy.chronicles.ritualsKept.length).toBeGreaterThan(0);
      expect(copy.absolution.burdenOptions.doomscroll.length).toBeGreaterThan(0);
      expect(copy.vigil.sendSpark.length).toBeGreaterThan(0);
      expect(copy.tribute.errors.generic.length).toBeGreaterThan(0);
      expect(CAST_COPY[language].labels.archetype.length).toBeGreaterThan(0);
      expect(CAST_QUESTIONS[language]).toHaveLength(10);
    }

    expect(Object.keys(TEMPLE_COPY)).toEqual(['en', 'ru', 'de', 'fr', 'es']);
  });

  it('does not silently fall back to English in FR or ES', () => {
    const intentionallyShared = new Set([
      'ID',
      'Temple',
      'Absolution',
      'ABSOLUTION',
      'Traces',
      '← Temple',
      'Date',
    ]);
    const english = new Map(collectStrings(TEMPLE_COPY.en));

    for (const language of ['fr', 'es'] as const) {
      for (const [key, value] of collectStrings(TEMPLE_COPY[language])) {
        // Short labels legitimately coincide across languages (Temple, ID,
        // Date, Traces). Longer shared sentences would indicate a missed key.
        if (value.length <= 12) continue;
        if (intentionallyShared.has(value)) continue;

        expect({ language, key, value }).not.toEqual({
          language,
          key,
          value: english.get(key),
        });
      }
    }
  });

  it('preserves every dynamic value and plural function in FR and ES', () => {
    for (const language of ['fr', 'es'] as const) {
      const copy = TEMPLE_COPY[language];

      expect(copy.sanctuary.supportAmount(25)).toContain('25');
      expect(copy.sanctuary.supportAmountTitle(25)).toContain('25');
      expect(copy.sanctuary.tracesNote(7)).toContain('7');
      expect(copy.sanctuary.vigils.sparkReturns('12 min')).toContain('12 min');
      expect(copy.sanctuary.vigils.cooldown('12 min')).toContain('12 min');
      expect(copy.sanctuary.vigils.duration(3_780_000)).toBe('1 h 3 min');
      expect(copy.tribute.tributes24h('120')).toContain('120');
      expect(copy.tribute.offerCta(20)).toContain('20');
      expect(copy.tribute.offeredTribute('Ada')).toContain('Ada');
      expect(copy.calm.stayWithHeart(5)).toContain('5');
      expect(copy.letitgo.released(2)).toContain('2');
      expect(copy.letitgo.heartsReleased(2)).toContain('2');
      expect(CAST_COPY[language].continueIn('Test')).toContain('Test');
      expect(CAST_COPY[language].questionCounter(3)).toContain('03');
    }

    expect(TEMPLE_COPY.fr.sanctuary.vigils.supporters(1)).toContain('1 gardien');
    expect(TEMPLE_COPY.fr.sanctuary.vigils.supporters(3)).toContain('3 gardiens');
    // French keeps the singular for zero ("zéro gardien"), unlike English and
    // Spanish, which use the plural.
    expect(TEMPLE_COPY.fr.sanctuary.vigils.supporters(0)).toContain('0 gardien');
    expect(TEMPLE_COPY.es.sanctuary.vigils.supporters(0)).toContain('0 guardianes');
    expect(TEMPLE_COPY.es.sanctuary.vigils.supporters(1)).toContain('1 guardián');
    expect(TEMPLE_COPY.es.sanctuary.vigils.supporters(3)).toContain('3 guardianes');
    expect(TEMPLE_COPY.fr.sanctuary.vigils.lifetimeOffered(0)).toContain(
      '0 étincelle offerte'
    );
    expect(TEMPLE_COPY.fr.sanctuary.vigils.lifetimeOffered(1)).toContain(
      '1 étincelle offerte'
    );
    expect(TEMPLE_COPY.fr.sanctuary.vigils.lifetimeOffered(2)).toContain(
      '2 étincelles offertes'
    );
    expect(TEMPLE_COPY.es.sanctuary.vigils.lifetimeOffered(2)).toContain(
      '2 chispas ofrecidas'
    );
    expect(TEMPLE_COPY.fr.letitgo.released(0)).toContain('0 fardeau confié');
    expect(TEMPLE_COPY.fr.letitgo.heartsReleased(0)).toContain('0 cœur libéré');

    // French typography uses a non-breaking space before the dollar sign and
    // before two-part punctuation; the dynamic amount itself is untouched.
    expect(TEMPLE_COPY.fr.sanctuary.supportAmount(25)).toContain('25\u00A0$');
    expect(TEMPLE_COPY.fr.tribute.offerCta(20)).toContain('20\u00A0$');
    expect(TEMPLE_COPY.fr.meta.cast.description).toContain('\u00A0:');

    const frAria = TEMPLE_COPY.fr.sanctuary.vigils.heartAria({
      lifetime: '2 étincelles offertes',
      supporters: '3 gardiens',
      vigil: 'La Veille est allumée',
      instruction: 'Touchez le cœur',
    });

    expect(frAria).toContain('2 étincelles offertes');
    expect(frAria).toContain('3 gardiens');
    expect(frAria).toContain('La Veille est allumée');
    expect(frAria).toContain('Touchez le cœur');

    const esAria = TEMPLE_COPY.es.sanctuary.vigils.heartAria({
      lifetime: '2 chispas ofrecidas',
      supporters: '3 guardianes',
      vigil: 'La Vigilia está encendida',
      instruction: 'Toca el corazón',
    });

    expect(esAria).toContain('2 chispas ofrecidas');
    expect(esAria).toContain('3 guardianes');
    expect(esAria).toContain('La Vigilia está encendida');
    expect(esAria).toContain('Toca el corazón');
  });

  it('translates the Sanctuary title instead of copying English', () => {
    expect(TEMPLE_COPY.en.sanctuary.title).toBe('Digital Temple');
    expect(TEMPLE_COPY.ru.sanctuary.title).toBe('Цифровой храм');
    expect(TEMPLE_COPY.de.sanctuary.title).toBe('Digitaler Tempel');
    expect(TEMPLE_COPY.fr.sanctuary.title).toBe('Temple numérique');
    expect(TEMPLE_COPY.es.sanctuary.title).toBe('Templo digital');
  });

  it('keeps the approved Sanctuary and Vigil editorial lines', () => {
    expect(TEMPLE_COPY.fr.sanctuary.heartCaption).toBe(
      'VEILLE · TOUCHEZ LE CŒUR POUR QUE LA FLAMME RESTE VIVANTE'
    );
    expect(TEMPLE_COPY.fr.sanctuary.lede).toBe(
      'Un espace de recueillement. Prenez un instant, faites un geste discret, laissez une trace.'
    );
    expect(TEMPLE_COPY.es.sanctuary.heartCaption).toBe(
      'VIGILIA · TOCA EL CORAZÓN PARA MANTENER VIVA LA LLAMA'
    );
    expect(TEMPLE_COPY.es.sanctuary.lede).toBe(
      'Un espacio para estar presente, hacer un pequeño gesto y dejar huella.'
    );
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
        fr: expect.stringContaining('/fr/cast'),
        es: expect.stringContaining('/es/cast'),
      })
    );
    expect(alternates.languages).not.toHaveProperty('ar');
    expect(metadata.description).toBe(TEMPLE_COPY.ru.meta.cast.description);
  });

  it('uses localized French and Spanish metadata', () => {
    const fr = templeMetadata('vigil', 'fr');
    const es = templeMetadata('vigil', 'es');

    expect(fr.title).toEqual({ absolute: TEMPLE_COPY.fr.meta.vigil.title });
    expect(es.title).toEqual({ absolute: TEMPLE_COPY.es.meta.vigil.title });
    expect(fr.description).toBe(TEMPLE_COPY.fr.meta.vigil.description);
    expect(es.description).toBe(TEMPLE_COPY.es.meta.vigil.description);
  });

  it('indexes the canonical Tribute page and exposes no support metadata', () => {
    const metadata = templeMetadata('tribute', 'de');
    const alternates = metadata.alternates as Record<string, unknown>;

    expect(metadata.robots).toMatchObject({ index: true, follow: true });
    expect(alternates.canonical).toContain('/de/tribute');
    expect(metadata.description).toBe(TEMPLE_COPY.de.meta.tribute.description);
  });
});
