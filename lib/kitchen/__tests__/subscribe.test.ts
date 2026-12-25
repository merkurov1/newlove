import { validateKitchenSubscribe } from '../subscribe';
import { kitchenAlternates, kitchenPath } from '../content';

describe('validateKitchenSubscribe', () => {
  it('accepts a lead with language and interests', () => {
    expect(
      validateKitchenSubscribe({
        email: '  Reader@Example.com ',
        language: 'ar',
        interests: ['video', 'book', 'video'],
        source: '?utm_source=threads',
      })
    ).toEqual({
      ok: true,
      value: {
        email: 'reader@example.com',
        language: 'ar',
        interests: ['video', 'book'],
        source: '?utm_source=threads',
      },
    });
  });

  it('rejects bad email, unknown language and unknown interests', () => {
    expect(validateKitchenSubscribe({ email: 'nope', language: 'ru' })).toEqual({
      ok: false,
      error: 'invalid_email',
    });
    expect(
      validateKitchenSubscribe({ email: 'a@b.co', language: 'es' })
    ).toEqual({ ok: false, error: 'invalid_language' });
    expect(
      validateKitchenSubscribe({
        email: 'a@b.co',
        language: 'en',
        interests: ['video', 'spam'],
      })
    ).toEqual({ ok: false, error: 'invalid_interests' });
  });
});

describe('kitchen routes', () => {
  it('keeps English unprefixed and prefixes the rest', () => {
    expect(kitchenPath('en')).toBe('/kitchen');
    expect(kitchenPath('ru')).toBe('/ru/kitchen');
    expect(kitchenPath('ar')).toBe('/ar/kitchen');
    expect(kitchenAlternates()['x-default']).toBe('/kitchen');
    expect(Object.keys(kitchenAlternates())).toHaveLength(8);
  });
});
