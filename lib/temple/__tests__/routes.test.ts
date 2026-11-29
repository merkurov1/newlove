import {
  isCustomFooterRoute,
  isImmersiveRoute,
  isRitualRoute,
  isTelegramNavigationHidden,
  isTempleAudioRoute,
} from '@/lib/temple/routes';

describe('Temple route classification', () => {
  it('treats World as an immersive ritual route', () => {
    expect(isImmersiveRoute('/heartandangel/world')).toBe(true);
    expect(isRitualRoute('/heartandangel/world')).toBe(true);
    expect(isImmersiveRoute('/heartandangel/world/')).toBe(true);
  });

  it('keeps the Heart & Angel hub and postcard as normal chrome routes', () => {
    expect(isImmersiveRoute('/heartandangel')).toBe(false);
    expect(isImmersiveRoute('/heartandangel/card')).toBe(false);
    expect(isImmersiveRoute('/heartandangel/about')).toBe(false);
  });

  it('shows the Telegram navigation on World and Temple, hides it on topbar rituals', () => {
    expect(isTelegramNavigationHidden('/heartandangel/world')).toBe(false);
    expect(isTelegramNavigationHidden('/temple')).toBe(false);
    expect(isTelegramNavigationHidden('/flow')).toBe(false);
    expect(isTelegramNavigationHidden('/flow/existing-flow-entry')).toBe(false);
    expect(isTelegramNavigationHidden('/heartandangel/calm')).toBe(true);
    expect(isTelegramNavigationHidden('/heartandangel/letitgo')).toBe(true);
    expect(isTelegramNavigationHidden('/vigil')).toBe(true);
    expect(isTelegramNavigationHidden('/temple/support')).toBe(true);
  });

  it('keeps the shared Temple audio across every ritual route', () => {
    expect(isTempleAudioRoute('/temple')).toBe(true);
    expect(isTempleAudioRoute('/temple/support')).toBe(true);
    expect(isTempleAudioRoute('/cast')).toBe(true);
    expect(isTempleAudioRoute('/vigil')).toBe(true);
    expect(isTempleAudioRoute('/tribute')).toBe(true);
    expect(isTempleAudioRoute('/absolution')).toBe(true);
    expect(isTempleAudioRoute('/heartandangel/calm')).toBe(true);
    expect(isTempleAudioRoute('/journal')).toBe(false);
  });

  it('applies the same immersive shell to every localized Temple route', () => {
    for (const language of ['ru', 'de', 'fr', 'es']) {
      for (const route of [
        'temple',
        'cast',
        'vigil',
        'absolution',
        'tribute',
        'heartandangel/calm',
        'heartandangel/letitgo',
      ]) {
        const path = `/${language}/${route}`;
        expect(isImmersiveRoute(path)).toBe(true);
        expect(isTempleAudioRoute(path)).toBe(true);
      }

      expect(isTelegramNavigationHidden(`/${language}/temple`)).toBe(false);
      expect(isTelegramNavigationHidden(`/${language}/vigil`)).toBe(true);
      expect(isTelegramNavigationHidden(`/${language}/temple/support`)).toBe(true);
    }

    expect(isImmersiveRoute('/ru/advising')).toBe(false);
    expect(isTempleAudioRoute('/de/lobby')).toBe(false);
    expect(isImmersiveRoute('/fr/advising')).toBe(false);
    expect(isTempleAudioRoute('/es/lobby')).toBe(false);
  });

  it('hides the global footer only on pages with their own footer', () => {
    expect(isCustomFooterRoute('/heartandangel')).toBe(true);
    expect(isCustomFooterRoute('/heartandangel/')).toBe(true);
    expect(isCustomFooterRoute('/heartandangel/card')).toBe(true);
    expect(isCustomFooterRoute('/heartandangel/card/success')).toBe(false);
    expect(isCustomFooterRoute('/heartandangel/world')).toBe(false);
    expect(isCustomFooterRoute('/heartandangel/about')).toBe(false);
  });

  it('suppresses the duplicate global footer across the UNFRAMED section', () => {
    expect(isCustomFooterRoute('/unframed')).toBe(true);
    expect(isCustomFooterRoute('/unframed/book')).toBe(true);
    expect(isCustomFooterRoute('/unframed/proposal')).toBe(true);
    expect(isCustomFooterRoute('/unframed/spectral-tiger')).toBe(true);
    expect(isCustomFooterRoute('/unframed/container')).toBe(true);
  });
});
