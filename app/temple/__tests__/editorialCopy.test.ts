import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STYLE_GUIDE = 'docs/temple-editorial-style.md';

const AUTHORED_FILES = [
  'app/temple/page.tsx',
  'app/temple/layout.tsx',
  'app/temple/TempleClient.tsx',
  'app/temple/support/page.tsx',
  'app/temple/support/TempleSupportClient.tsx',
  'components/TempleTopBar.tsx',
  'components/temple/AddToHomePrompt.tsx',
  'components/temple/RitualModal.tsx',
  'components/temple/AbsolutionModal.tsx',
  'components/temple/TempleChronicles.tsx',
  'lib/temple/feed.ts',
  'lib/temple/ritualMenu.ts',
  'app/heartandangel/calm/page.tsx',
  'components/HeartPhysics.tsx',
  'app/heartandangel/letitgo/page.tsx',
  'components/LetItGoAngel.tsx',
  'app/absolution/AbsolutionClient.tsx',
  'app/absolution/layout.tsx',
  'app/cast/CastClient.tsx',
  'app/cast/layout.tsx',
  'app/tribute/TributeExperience.tsx',
  'app/tribute/layout.tsx',
  'app/vigil/VigilExperience.tsx',
  'app/vigil/useVigilController.ts',
  'app/vigil/layout.tsx',
  'components/vigil/VigilShare.tsx',
  'lib/telegram/navigation.ts',
  'components/telegram/TelegramNavigation.tsx',
  'app/heartandangel/page.tsx',
  'app/heartandangel/world/page.tsx',
  'components/WorldScene.tsx',
  'lib/vigil/cooldown.ts',
  'lib/tributes/checkoutClient.ts',
  'app/api/tribute/checkout/route.ts',
  'app/api/tribute/verify/route.ts',
  'app/api/vigil/claim/route.ts',
] as const;

const RITUAL_FILES = [
  'app/temple/TempleClient.tsx',
  'app/vigil/VigilExperience.tsx',
  'app/vigil/useVigilController.ts',
  'app/absolution/AbsolutionClient.tsx',
  'app/cast/CastClient.tsx',
  'app/tribute/TributeExperience.tsx',
  'components/HeartPhysics.tsx',
  'components/LetItGoAngel.tsx',
  'components/temple/TempleChronicles.tsx',
  'components/temple/AddToHomePrompt.tsx',
  'app/temple/support/TempleSupportClient.tsx',
] as const;

/**
 * These phrases either describe a different interface than the one we ship,
 * expose implementation detail, or drift into the wellness-marketing register
 * the editorial standard rejects.
 */
const RETIRED_OR_OFF_VOICE = [
  'Radiant Energy',
  'Energy flows',
  'Absolute freedom',
  'ritual threshold reached',
  'Temple Cast archive',
  'No successful donation',
  'Visit the sanctuary',
  'The sanctuary, its rituals',
  'Offer light',
  'Choose an offering',
  'Karma balance',
  'Pure energy',
  'Pilgrim Identity',
  'Your Burden to Release',
  'Tap or hold the heart',
  'Light the Vigil heart',
  'Reading secured to your email',
  'an angel keeps a candle',
] as const;

describe('Temple editorial standard', () => {
  it('inventories every authored source in the style guide', () => {
    const guide = fs.readFileSync(path.join(ROOT, STYLE_GUIDE), 'utf8');

    for (const file of AUTHORED_FILES) {
      expect(guide).toContain(file);
    }
  });

  it('defines the shared vocabulary and capitalization', () => {
    const guide = fs.readFileSync(path.join(ROOT, STYLE_GUIDE), 'utf8');

    for (const term of [
      'Temple',
      'The Sanctuary',
      'Heart & Angel',
      'Vigil',
      'spark',
      'heart',
      'flame',
      'ritual',
      'Absolution',
      'Cast',
      'Tribute',
      'Chronicles',
      'trace',
      'chamber',
      'pilgrim',
    ]) {
      expect(guide).toContain(term);
    }
  });

  it('keeps off-voice and internal phrases out of visitor copy', () => {
    for (const file of [...AUTHORED_FILES, ...RITUAL_FILES]) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8');

      for (const phrase of RETIRED_OR_OFF_VOICE) {
        expect(source).not.toContain(phrase);
      }
    }
  });

  it('keeps the four ritual descriptors identical in the dictionary and in Telegram', () => {
    const dictionary = fs.readFileSync(path.join(ROOT, 'lib/i18n/temple.ts'), 'utf8');
    const telegram = fs.readFileSync(path.join(ROOT, 'lib/telegram/navigation.ts'), 'utf8');

    for (const descriptor of [
      'Stillness · Breathe',
      'Release · Ash',
      'Confession · Lightness',
      'A question · Fate',
    ]) {
      expect(dictionary).toContain(descriptor);
      expect(telegram).toContain(descriptor);
    }
  });

  it('keeps Sanctuary metadata on the page only so child routes own theirs', () => {
    const page = fs.readFileSync(path.join(ROOT, 'app/temple/page.tsx'), 'utf8');
    const layout = fs.readFileSync(path.join(ROOT, 'app/temple/layout.tsx'), 'utf8');
    const dictionary = fs.readFileSync(path.join(ROOT, 'lib/i18n/temple.ts'), 'utf8');
    const canonical =
      'A quiet digital temple of presence, ritual, and traces. Enter the Sanctuary and leave a trace.';

    expect(dictionary).toContain(canonical);
    expect(page).toContain("templeMetadata('sanctuary', 'en')");
    // A layout-level metadata object would force its canonical/openGraph onto
    // /temple/support and every other child route.
    expect(layout).not.toContain('templeMetadata');
    expect(layout).not.toContain('openGraph');
    expect(layout).not.toContain('canonical');
    expect(page).not.toContain('living digital sanctuary');
    expect(layout).not.toContain('living digital sanctuary');

    // Localized Sanctuary layouts follow the same rule: the page owns the
    // canonical, so /ru|de/temple/support is never rewritten to its parent.
    for (const [language, pagePath, layoutPath] of [
      ['ru', 'app/ru/temple/page.tsx', 'app/ru/temple/layout.tsx'],
      ['de', 'app/de/temple/page.tsx', 'app/de/temple/layout.tsx'],
      ['fr', 'app/fr/temple/page.tsx', 'app/fr/temple/layout.tsx'],
      ['es', 'app/es/temple/page.tsx', 'app/es/temple/layout.tsx'],
    ] as const) {
      const localizedPage = fs.readFileSync(path.join(ROOT, pagePath), 'utf8');
      const localizedLayout = fs.readFileSync(path.join(ROOT, layoutPath), 'utf8');

      expect(localizedPage).toContain(`templeMetadata('sanctuary', '${language}')`);
      expect(localizedLayout).not.toContain('templeMetadata');
      expect(localizedLayout).not.toContain('openGraph');
      expect(localizedLayout).not.toContain('canonical');
    }
  });

  it('describes the Telegram native action by what it does', () => {
    const source = fs.readFileSync(path.join(ROOT, 'app/temple/TempleClient.tsx'), 'utf8');

    expect(source).toContain('text: t.enterVigil');
    expect(source).toContain("router.push(path('vigil'))");
    expect(source).not.toContain('KEEP THE VIGIL');
  });
});
