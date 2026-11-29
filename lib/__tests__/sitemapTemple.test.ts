import { buildStaticSitemapEntries } from '../sitemap/entries';

describe('Temple sitemap coverage', () => {
  const entries = buildStaticSitemapEntries();
  const urls = entries.map((entry) => entry.url);

  it('lists every real localized Sanctuary URL', () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        'https://www.merkurov.love/temple',
        'https://www.merkurov.love/ru/temple',
        'https://www.merkurov.love/de/temple',
        'https://www.merkurov.love/fr/temple',
        'https://www.merkurov.love/es/temple',
      ])
    );
  });

  it('lists every localized ritual and never invents a language', () => {
    for (const ritual of [
      '/heartandangel/calm',
      '/heartandangel/letitgo',
      '/absolution',
      '/cast',
      '/vigil',
      '/tribute',
    ]) {
      expect(urls).toContain(`https://www.merkurov.love${ritual}`);
      expect(urls).toContain(`https://www.merkurov.love/ru${ritual}`);
      expect(urls).toContain(`https://www.merkurov.love/de${ritual}`);
      expect(urls).toContain(`https://www.merkurov.love/fr${ritual}`);
      expect(urls).toContain(`https://www.merkurov.love/es${ritual}`);
      expect(urls).not.toContain(`https://www.merkurov.love/ar${ritual}`);
    }
  });

  it('does not put the noindex support page in the sitemap', () => {
    expect(urls.some((url) => url.includes('/temple/support'))).toBe(false);
  });

  it('gives each Temple URL its own complete hreflang cluster', () => {
    const entry = entries.find(
      (item) => item.url === 'https://www.merkurov.love/ru/cast'
    );

    expect(entry?.alternates?.languages).toEqual(
      expect.objectContaining({
        en: 'https://www.merkurov.love/cast',
        ru: 'https://www.merkurov.love/ru/cast',
        de: 'https://www.merkurov.love/de/cast',
        fr: 'https://www.merkurov.love/fr/cast',
        es: 'https://www.merkurov.love/es/cast',
        'x-default': 'https://www.merkurov.love/cast',
      })
    );
    expect(entry?.alternates?.languages).not.toHaveProperty('ar');
  });
});
