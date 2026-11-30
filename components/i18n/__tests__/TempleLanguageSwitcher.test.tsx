import React from 'react';
import { render, screen } from '@testing-library/react';
import TempleLanguageSwitcher from '../TempleLanguageSwitcher';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import {
  LANGUAGE_META,
  TEMPLE_LANGUAGES,
  localizedTemplePath,
  type TempleRouteKey,
} from '@/lib/i18n/config';

const mockPathname = jest.fn<string | null, []>();
let memory: Record<string, string> = {};

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

jest.mock('next/link', () => {
  return function MockLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
    return React.createElement('a', props);
  };
});

describe('TempleLanguageSwitcher', () => {
  beforeEach(() => {
    memory = {};
    mockPathname.mockReturnValue('/ru/cast');
    window.history.replaceState({}, '', '/');
    window.sessionStorage.clear();
    delete (window as any).Telegram;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => memory[key] ?? null,
        setItem: (key: string, value: string) => {
          memory[key] = value;
        },
      },
    });
  });

  it('keeps the current ritual when switching language', () => {
    render(
      <TempleLocaleProvider language="ru">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('link', { name: 'English (EN)' })).toHaveAttribute(
      'href',
      '/cast'
    );
    expect(screen.getByRole('link', { name: 'Русский (RU)' })).toHaveAttribute(
      'href',
      '/ru/cast'
    );
    expect(screen.getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'href',
      '/de/cast'
    );
    expect(screen.getByRole('link', { name: 'Français (FR)' })).toHaveAttribute(
      'href',
      '/fr/cast'
    );
    expect(screen.getByRole('link', { name: 'Español (ES)' })).toHaveAttribute(
      'href',
      '/es/cast'
    );
  });

  it('shows EN/RU/DE/FR/ES and marks the active language', () => {
    render(
      <TempleLocaleProvider language="de">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    expect(screen.getAllByRole('link')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'Français (FR)' })).toHaveAttribute(
      'href',
      '/fr/cast'
    );
    expect(screen.getByRole('link', { name: 'Español (ES)' })).toHaveAttribute(
      'href',
      '/es/cast'
    );
    expect(screen.getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('falls back to the Sanctuary instead of inventing a route', () => {
    mockPathname.mockReturnValue('/ru/advising');

    render(
      <TempleLocaleProvider language="ru">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'href',
      '/de/temple'
    );
    expect(screen.getByRole('link', { name: 'English (EN)' })).toHaveAttribute(
      'href',
      '/temple'
    );
  });

  it('remembers an explicit language choice', () => {
    render(
      <TempleLocaleProvider language="en">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    screen.getByRole('link', { name: 'Deutsch (DE)' }).click();

    expect(memory['merkurov.language-choice']).toBe('de');
  });

  const RITUAL_ROUTES: TempleRouteKey[] = [
    'sanctuary',
    'calm',
    'letitgo',
    'absolution',
    'cast',
    'vigil',
    'tribute',
    'support',
  ];

  const ROUTE_CASES = RITUAL_ROUTES.flatMap((route) =>
    TEMPLE_LANGUAGES.map((language) => [route, language] as const)
  );

  it.each(ROUTE_CASES)(
    'maps the %s ritual from %s to all five real locales',
    (route, language) => {
      mockPathname.mockReturnValue(localizedTemplePath(route, language));

      render(
        <TempleLocaleProvider language={language}>
          <TempleLanguageSwitcher />
        </TempleLocaleProvider>
      );

      for (const target of TEMPLE_LANGUAGES) {
        expect(
          screen.getByRole('link', {
            name: `${LANGUAGE_META[target].nativeName} (${LANGUAGE_META[target].label})`,
          })
        ).toHaveAttribute('href', localizedTemplePath(route, target));
      }
    }
  );

  it('keeps every target same-origin so Telegram stays in its WebView', () => {
    mockPathname.mockReturnValue('/ru/vigil');

    render(
      <TempleLocaleProvider language="ru">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('href', expect.stringMatching(/^\//));
      expect(link).not.toHaveAttribute('target');
      expect(link).not.toHaveAttribute('rel');
    }
  });

  it('keeps the live Telegram launch context on Mini App language targets', () => {
    mockPathname.mockReturnValue('/temple');
    (window as any).Telegram = {
      WebApp: {
        initData: 'signed-launch',
        version: '8.0',
        platform: 'ios',
      },
    };

    render(
      <TempleLocaleProvider language="en">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    const german = screen.getByRole('link', { name: 'Deutsch (DE)' });
    const href = german.getAttribute('href') ?? '';

    expect(href.startsWith('/de/temple#')).toBe(true);
    expect(href).toContain('tgWebAppData=signed-launch');
    expect(href).toContain('tgWebAppVersion=8.0');
    expect(href).not.toContain('tgWebAppStartParam');

    german.click();

    expect(
      window.sessionStorage.getItem('merkurov.temple-language-switch')
    ).toBe('/de/temple');
  });

  it('carries ordinary query state and the Telegram launch fragment, but not startapp', () => {
    mockPathname.mockReturnValue('/ru/vigil');
    window.history.replaceState(
      {},
      '',
      '/ru/vigil?utm_source=telegram&startapp=temple#tgWebAppData=signed-launch&tgWebAppVersion=8.0&tgWebAppStartParam=temple'
    );

    render(
      <TempleLocaleProvider language="ru">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    const german = screen.getByRole('link', { name: 'Deutsch (DE)' });
    const href = german.getAttribute('href') ?? '';

    expect(href.startsWith('/de/vigil?')).toBe(true);
    expect(href).toContain('utm_source=telegram');
    expect(href).toContain('tgWebAppData=signed-launch');
    expect(href).toContain('tgWebAppVersion=8.0');
    expect(href).not.toContain('startapp');
    expect(href).not.toContain('tgWebAppStartParam');
  });
});
