import React from 'react';
import { render } from '@testing-library/react';
import HtmlLanguage from '../HtmlLanguage';

describe('HtmlLanguage', () => {
  afterEach(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('keeps the locale after an intercepted modal unmounts over a localized page', () => {
    const page = render(<HtmlLanguage lang="ru" />);

    expect(document.documentElement.lang).toBe('ru');
    expect(document.documentElement.dir).toBe('ltr');

    const modal = render(<HtmlLanguage lang="ru" />);
    modal.unmount();

    expect(document.documentElement.lang).toBe('ru');

    page.unmount();
    expect(document.documentElement.lang).toBe('en');
  });

  it('sets direction from the shared language metadata', () => {
    const view = render(<HtmlLanguage lang="de" />);

    expect(document.documentElement.lang).toBe('de');
    expect(document.documentElement.dir).toBe('ltr');

    view.unmount();
  });
});
