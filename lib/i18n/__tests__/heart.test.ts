/** @jest-environment node */

import { HEART_LANGUAGES, heartCopy, resolveHeartLanguage } from '@/lib/i18n/heart';

describe('profile heart i18n', () => {
  it('ships exactly the five required languages', () => {
    expect(HEART_LANGUAGES).toEqual(['en', 'ru', 'de', 'fr', 'es']);

    for (const language of HEART_LANGUAGES) {
      const copy = heartCopy(language);
      expect(copy.heart.trim().length).toBeGreaterThan(0);
      expect(copy.heartAria(3, 100)).toContain('3');
      expect(copy.heartAria(3, 100)).toContain('100');
      expect(copy.castLocked(2)).toContain('2');
      expect(copy.sectionLabels.heart).toBeTruthy();
      expect(copy.sectionLabels.chronicle).toBeTruthy();
    }
  });

  it('resolves ?lang first, then Accept-Language, then English', () => {
    expect(resolveHeartLanguage('de', 'ru-RU,ru;q=0.9')).toBe('de');
    expect(resolveHeartLanguage(null, 'fr-FR,fr;q=0.9,en;q=0.8')).toBe('fr');
    expect(resolveHeartLanguage(null, 'es-ES,es;q=0.9')).toBe('es');
    expect(resolveHeartLanguage(null, 'ru-RU,ru;q=0.9')).toBe('ru');
    expect(resolveHeartLanguage('xx', 'ar,en;q=0.5')).toBe('en');
    expect(resolveHeartLanguage(undefined, null)).toBe('en');
  });
});
