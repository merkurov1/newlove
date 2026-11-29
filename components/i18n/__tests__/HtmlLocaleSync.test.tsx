import React from 'react';
import { render } from '@testing-library/react';
import HtmlLocaleSync from '../HtmlLocaleSync';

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
});
