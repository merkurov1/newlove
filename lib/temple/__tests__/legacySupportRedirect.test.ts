/** @jest-environment node */

import { NextRequest } from 'next/server';
import { buildTempleSupportRedirect } from '../legacySupportRedirect';
import { redirectLegacySupport } from '../legacySupportRoute';

describe('legacy /temple/support redirect', () => {
  it('maps every locale to the canonical localized Tribute page', () => {
    expect(buildTempleSupportRedirect('/temple/support', '')).toBe('/tribute');
    expect(buildTempleSupportRedirect('/ru/temple/support', '')).toBe('/ru/tribute');
    expect(buildTempleSupportRedirect('/de/temple/support', '')).toBe('/de/tribute');
    expect(buildTempleSupportRedirect('/fr/temple/support', '')).toBe('/fr/tribute');
    expect(buildTempleSupportRedirect('/es/temple/support', '')).toBe('/es/tribute');
    expect(buildTempleSupportRedirect('/temple/support/', '')).toBe('/tribute');
  });

  it('keeps only the safe amount and Pierrot attribution parameters', () => {
    const target = buildTempleSupportRedirect(
      '/ru/temple/support',
      '?amount=20&pierrot=ptri_abc123&session_id=cs_test_secret&status=success&utm_source=tg'
    );

    expect(target).toBe('/ru/tribute?amount=20&pierrot=ptri_abc123');
    expect(target).not.toContain('session_id');
    expect(target).not.toContain('status');
    expect(target).not.toContain('utm_source');
  });

  it('drops malformed amounts and attribution refs', () => {
    const target = buildTempleSupportRedirect('/temple/support', '?amount=0&pierrot=not-a-ref');

    expect(target).toBe('/tribute');
  });

  it('answers the old URL with a permanent HTTP redirect', () => {
    const request = new NextRequest(
      'https://www.merkurov.love/de/temple/support?amount=5&session_id=cs_secret&status=success'
    );
    const response = redirectLegacySupport(request);

    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://www.merkurov.love/de/tribute?amount=5');
  });
});
