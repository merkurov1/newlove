import {
  LANGUAGE_SWITCH_NAVIGATION_KEY,
  buildTempleLanguageContextSuffix,
  consumeLanguageSwitchNavigation,
  hasTelegramLaunchContext,
  isSameTempleSection,
  markLanguageSwitchNavigation,
} from '../launchContext';

function memoryStorage() {
  const values = new Map<string, string>();

  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

describe('Temple language launch context', () => {
  it('keeps ordinary query parameters', () => {
    expect(
      buildTempleLanguageContextSuffix(
        'https://www.merkurov.love/ru/vigil?utm_source=telegram&ref=share'
      )
    ).toBe('?utm_source=telegram&ref=share');
  });

  it('keeps the signed Telegram fragment but drops entry-only startapp keys', () => {
    const suffix = buildTempleLanguageContextSuffix(
      'https://www.merkurov.love/ru/vigil?utm_source=telegram&startapp=temple#tgWebAppData=signed-launch&tgWebAppVersion=8.0&tgWebAppStartParam=temple'
    );

    expect(suffix.startsWith('?')).toBe(true);
    expect(suffix).toContain('utm_source=telegram');
    expect(suffix).toContain('tgWebAppData=signed-launch');
    expect(suffix).toContain('tgWebAppVersion=8.0');
    expect(suffix).not.toContain('startapp');
    expect(suffix).not.toContain('tgWebAppStartParam');
  });

  it('reconstructs the launch fragment from the live SDK after a soft navigation', () => {
    expect(
      buildTempleLanguageContextSuffix('https://www.merkurov.love/de/temple', {
        initData: 'signed-launch',
        version: '8.0',
        platform: 'ios',
      })
    ).toBe(
      '#tgWebAppData=signed-launch&tgWebAppVersion=8.0&tgWebAppPlatform=ios'
    );
  });

  it('does not duplicate launch data already present in the query string', () => {
    expect(
      buildTempleLanguageContextSuffix(
        'https://www.merkurov.love/temple?tgWebAppData=signed',
        { initData: 'signed' }
      )
    ).toBe('?tgWebAppData=signed');
  });

  it('recognises a real Telegram context but not an ordinary browser URL', () => {
    expect(hasTelegramLaunchContext(null, 'https://www.merkurov.love/temple')).toBe(
      false
    );
    expect(
      hasTelegramLaunchContext(
        { initData: 'signed' },
        'https://www.merkurov.love/temple'
      )
    ).toBe(true);
    expect(
      hasTelegramLaunchContext(
        null,
        'https://www.merkurov.love/temple#tgWebAppVersion=8.0'
      )
    ).toBe(true);
  });

  it('marks and consumes a language switch only for the loaded target', () => {
    const storage = memoryStorage();

    markLanguageSwitchNavigation(
      '/de/vigil',
      storage,
      { initData: 'signed' },
      'https://www.merkurov.love/vigil'
    );

    expect(storage.values.get(LANGUAGE_SWITCH_NAVIGATION_KEY)).toBe('/de/vigil');
    expect(consumeLanguageSwitchNavigation('/temple', storage)).toBe(false);
    expect(storage.values.has(LANGUAGE_SWITCH_NAVIGATION_KEY)).toBe(false);

    markLanguageSwitchNavigation(
      '/de/vigil',
      storage,
      { initData: 'signed' },
      'https://www.merkurov.love/vigil'
    );

    expect(consumeLanguageSwitchNavigation('/de/vigil', storage)).toBe(true);
    expect(storage.values.has(LANGUAGE_SWITCH_NAVIGATION_KEY)).toBe(false);
  });

  it('never writes the language marker in an ordinary browser', () => {
    const storage = memoryStorage();

    markLanguageSwitchNavigation(
      '/de/vigil',
      storage,
      null,
      'https://www.merkurov.love/vigil'
    );

    expect(storage.values.size).toBe(0);
  });

  it('detects the same Temple section across locales', () => {
    expect(isSameTempleSection('/de/vigil', '/vigil')).toBe(true);
    expect(isSameTempleSection('/ru/heartandangel/calm', '/heartandangel/calm')).toBe(
      true
    );
    expect(isSameTempleSection('/de/vigil', '/temple')).toBe(false);
    expect(isSameTempleSection('/lobby', '/temple')).toBe(false);
  });
});
