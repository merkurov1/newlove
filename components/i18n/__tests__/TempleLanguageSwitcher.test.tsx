import React from 'react';
import { render, screen } from '@testing-library/react';
import TempleLanguageSwitcher from '../TempleLanguageSwitcher';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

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
    expect(screen.getByRole('link', { name: 'Russian (RU)' })).toHaveAttribute(
      'href',
      '/ru/cast'
    );
    expect(screen.getByRole('link', { name: 'German (DE)' })).toHaveAttribute(
      'href',
      '/de/cast'
    );
  });

  it('shows only EN/RU/DE and marks the active language', () => {
    render(
      <TempleLocaleProvider language="de">
        <TempleLanguageSwitcher />
      </TempleLocaleProvider>
    );

    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByRole('link', { name: 'French (FR)' })).toBeNull();
    expect(screen.getByRole('link', { name: 'German (DE)' })).toHaveAttribute(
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

    expect(screen.getByRole('link', { name: 'German (DE)' })).toHaveAttribute(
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

    screen.getByRole('link', { name: 'German (DE)' }).click();

    expect(memory['merkurov.language-choice']).toBe('de');
  });
});
