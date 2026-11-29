import React from 'react';
import { render } from '@testing-library/react';
import HtmlLocaleSync from '../HtmlLocaleSync';
import {
  TEMPLE_LANGUAGES,
  TEMPLE_ROUTE_KEYS,
  localizedTemplePath,
} from '@/lib/i18n/config';

let pathname = '/ru/temple';

jest.mock('next/navigation', () => ({
  usePathname: () => pathname,
}));

describe('HtmlLocaleSync', () => {
  it('sets lang and dir from the current path and follows soft navigation', () => {
    const { rerender } = render(<HtmlLocaleSync />);

    expect(document.documentElement.lang).toBe('ru');
    expect(document.documentElement.dir).toBe('ltr');

    pathname = '/de/vigil';
    rerender(<HtmlLocaleSync />);
    expect(document.documentElement.lang).toBe('de');

    pathname = '/temple';
    rerender(<HtmlLocaleSync />);
    expect(document.documentElement.lang).toBe('en');

    // Existing FR/AR sections are outside this task and keep LTR direction.
    pathname = '/ar/advising';
    rerender(<HtmlLocaleSync />);
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('keeps document.lang correct for every Temple ritual after route changes', () => {
    const { rerender } = render(<HtmlLocaleSync />);

    for (const route of TEMPLE_ROUTE_KEYS) {
      for (const language of TEMPLE_LANGUAGES) {
        pathname = localizedTemplePath(route, language);
        rerender(<HtmlLocaleSync />);

        expect({ pathname, lang: document.documentElement.lang }).toEqual({
          pathname,
          lang: language,
        });
      }
    }
  });
});
