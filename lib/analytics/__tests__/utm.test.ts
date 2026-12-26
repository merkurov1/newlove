import {
  UTM_COOKIE_NAME,
  captureUtmFromLocation,
  getStoredUtm,
  sanitizeUtmParams,
  utmFromRequest,
  utmRequestField,
} from '../utm';

function requestWithCookie(cookie?: string) {
  return {
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'cookie' ? (cookie ?? null) : null,
    },
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  document.cookie = `${UTM_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

describe('sanitizeUtmParams', () => {
  it('keeps only the five utm_* keys from a query string', () => {
    expect(
      sanitizeUtmParams(
        '?utm_source=threads&utm_medium=social&utm_campaign=temple14&email=a@b.co&foo=bar'
      )
    ).toEqual({
      utm_source: 'threads',
      utm_medium: 'social',
      utm_campaign: 'temple14',
    });
  });

  it('sanitizes object input and caps value length', () => {
    const clean = sanitizeUtmParams({
      utm_source: '  pin\nterest  ',
      utm_campaign: 'x'.repeat(400),
      utm_term: 42,
      utm_content: '',
      type: 'postcard_v1',
    });
    expect(clean.utm_source).toBe('pin terest');
    expect(clean.utm_campaign).toHaveLength(200);
    expect(clean).not.toHaveProperty('utm_term');
    expect(clean).not.toHaveProperty('utm_content');
    expect(clean).not.toHaveProperty('type');
  });

  it('returns empty for junk input', () => {
    expect(sanitizeUtmParams(null)).toEqual({});
    expect(sanitizeUtmParams('not a query')).toEqual({});
    expect(sanitizeUtmParams(42)).toEqual({});
  });
});

describe('capture and storage', () => {
  it('stores landing UTM and survives navigation without UTM', () => {
    expect(
      captureUtmFromLocation('?utm_source=threads&utm_campaign=temple14')
    ).toEqual({ utm_source: 'threads', utm_campaign: 'temple14' });

    // Later page (checkout) has no UTM in its URL: attribution remains.
    expect(getStoredUtm('')).toEqual({
      utm_source: 'threads',
      utm_campaign: 'temple14',
    });
    expect(utmRequestField('')).toEqual({
      utm: { utm_source: 'threads', utm_campaign: 'temple14' },
    });
    expect(document.cookie).toContain(UTM_COOKIE_NAME);
  });

  it('last touch replaces the stored set', () => {
    captureUtmFromLocation('?utm_source=threads&utm_campaign=old');
    expect(captureUtmFromLocation('?utm_source=pinterest')).toEqual({
      utm_source: 'pinterest',
    });
    expect(getStoredUtm('')).toEqual({ utm_source: 'pinterest' });
  });

  it('forwards nothing when there is no attribution', () => {
    expect(utmRequestField('')).toEqual({});
  });
});

describe('utmFromRequest (server, for Stripe metadata)', () => {
  it('prefers the request body utm field', () => {
    expect(
      utmFromRequest(requestWithCookie(), {
        utm: { utm_source: 'threads', utm_medium: 'social', evil: 'x' },
      })
    ).toEqual({ utm_source: 'threads', utm_medium: 'social' });
  });

  it('accepts flat utm_* body fields', () => {
    expect(
      utmFromRequest(requestWithCookie(), { utm_source: 'facebook' })
    ).toEqual({ utm_source: 'facebook' });
  });

  it('falls back to the landing cookie when the caller sends nothing', () => {
    const cookie = `${UTM_COOKIE_NAME}=${encodeURIComponent(
      JSON.stringify({ utm_source: 'pinterest', utm_campaign: 'pins' })
    )}; other=1`;
    expect(utmFromRequest(requestWithCookie(cookie), {})).toEqual({
      utm_source: 'pinterest',
      utm_campaign: 'pins',
    });
  });

  it('ignores a malformed cookie', () => {
    expect(
      utmFromRequest(requestWithCookie(`${UTM_COOKIE_NAME}=%7Bnope`), {})
    ).toEqual({});
  });
});
