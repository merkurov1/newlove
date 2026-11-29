import React from 'react';
import { render } from '@testing-library/react';
import { TempleLocaleProvider } from '../TempleLocaleProvider';

describe('TempleLocaleProvider', () => {
  it('keeps the document language in sync with the mounted locale', () => {
    const { rerender } = render(
      <TempleLocaleProvider language="ru">
        <span>ru</span>
      </TempleLocaleProvider>
    );

    expect(document.documentElement.lang).toBe('ru');
    expect(document.documentElement.dir).toBe('ltr');

    rerender(
      <TempleLocaleProvider language="de">
        <span>de</span>
      </TempleLocaleProvider>
    );

    expect(document.documentElement.lang).toBe('de');
  });
});
