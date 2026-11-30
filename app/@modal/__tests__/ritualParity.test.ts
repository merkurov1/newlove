/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

function cssBlock(source: string, selector: string): string {
  const index = source.indexOf(`${selector} {`);

  if (index === -1) return '';

  const end = source.indexOf('\n}', index);

  return end === -1 ? '' : source.slice(index, end);
}

const PARITY = [
  {
    ritual: 'Vigil',
    modal: 'app/@modal/(.)vigil/page.tsx',
    standalone: 'app/vigil/page.tsx',
    experience: 'app/vigil/VigilExperience',
    shell: 'RitualModal',
  },
  {
    ritual: 'Cast',
    modal: 'app/@modal/(.)cast/page.tsx',
    standalone: 'app/cast/page.tsx',
    experience: 'app/cast/CastClient',
    shell: 'RitualModal',
  },
  {
    ritual: 'Tribute',
    modal: 'app/@modal/(.)tribute/page.tsx',
    standalone: 'app/tribute/page.tsx',
    experience: 'app/tribute/TributeExperience',
    shell: 'RitualModal',
  },
  {
    ritual: 'Absolution',
    modal: 'app/@modal/(.)absolution/page.tsx',
    standalone: 'app/absolution/page.tsx',
    experience: 'app/absolution/AbsolutionClient',
    shell: 'RitualModal',
  },
] as const;

describe('ritual modal and standalone route parity', () => {
  it.each(PARITY)(
    '$ritual uses one shared experience in modal and full page',
    ({ modal, standalone, experience, shell }) => {
      const modalSource = read(modal);
      const pageSource = read(standalone);
      const moduleName = experience.split('/').pop() as string;

      expect(modalSource).toContain(moduleName);
      expect(pageSource).toContain(moduleName);
      expect(modalSource).toContain(shell);
    }
  );

  it('keeps Cast in the shared RitualModal with a modal-specific experience', () => {
    const modalSource = read('app/@modal/(.)cast/page.tsx');
    const castSource = read('app/cast/CastClient.tsx');

    expect(modalSource).toContain('RitualModal');
    expect(modalSource).toContain('variant="modal"');
    expect(castSource).toContain("variant = 'page'");
    expect(castSource).toContain('cast-page--modal');
    expect(castSource).toContain('!isModal && <TempleTopBar');
    expect(castSource).toContain("'min-h-[100dvh]'");
    expect(castSource).toContain('min-h-full');
  });

  it('keeps the Cast dialog on the same night-chapel shell as the Sanctuary', () => {
    const shellSource = read('components/temple/RitualModal.tsx');
    const mainCss = read('app/main.css');
    const shellCss = cssBlock(mainCss, '.temple-modal__dialog');

    expect(shellSource).toContain("'/cast': '#b7a8df'");
    expect(shellCss).toContain('#3a1530');
    expect(shellCss).toContain('#161236');
    expect(shellCss).toContain('#080817');
    expect(shellCss).not.toMatch(/#1c1713|#2b241d|#f6f1e8/i);
    expect(mainCss).toMatch(
      /\.temple-modal__header button:focus-visible[\s\S]*?outline: 2px solid #ffd58a/
    );
  });

  it('keeps Tribute in the shared modal without a second header or background', () => {
    const modalSource = read('app/@modal/(.)tribute/page.tsx');
    const tributeSource = read('app/tribute/TributeExperience.tsx');

    expect(modalSource).toContain('RitualModal');
    expect(modalSource).toContain('<TributeExperience embedded />');
    expect(modalSource).not.toContain('TempleTopBar');
    expect(tributeSource).toContain('!embedded && <TempleTopBar');
    expect(tributeSource).toContain("data-tribute-surface=\"night-chapel\"");
  });

  it('keeps Absolution in the shared RitualModal shell with no second dialog', () => {
    const modalSource = read('app/@modal/(.)absolution/page.tsx');
    const shellSource = read('components/temple/RitualModal.tsx');

    expect(modalSource).toContain('RitualModal');
    expect(modalSource).toContain('variant="modal"');
    expect(modalSource).not.toMatch(/\bAbsolutionModal\b/);
    expect(shellSource).toContain('role="dialog"');
    expect(shellSource).toContain('registerTelegramBackHandler');
    expect(shellSource).toContain('temple-modal__dock');
    expect(fs.existsSync(path.join(ROOT, 'components/temple/AbsolutionModal.tsx'))).toBe(
      false
    );
  });

  it('renders immersive scenes in the modal scene slot', () => {
    expect(
      read('app/@modal/(.)heartandangel/calm/page.tsx')
    ).toContain('scene');
    expect(
      read('app/@modal/(.)heartandangel/letitgo/page.tsx')
    ).toContain('scene');
  });

  it('sizes Keep Calm and Let It Go from their scene container', () => {
    const heartPhysics = read('components/HeartPhysics.tsx');
    const letItGo = read('components/LetItGoAngel.tsx');

    expect(heartPhysics).not.toContain('100dvh');
    expect(heartPhysics).not.toContain('100vw');
    expect(heartPhysics).not.toContain('window.innerWidth');
    expect(letItGo).not.toContain('100dvh');
    expect(letItGo).not.toContain('100vw');
    expect(letItGo).toContain('useRitualModalTimer');
  });

  it('keeps an intercepting slot and a default for never-matched modals', () => {
    expect(fs.existsSync(path.join(ROOT, 'app/@modal/default.tsx'))).toBe(
      true
    );
    expect(read('app/@modal/default.tsx')).toContain('return null');
  });

  it('clears the modal slot on account access instead of keeping the ritual overlay', () => {
    expect(
      fs.existsSync(path.join(ROOT, 'app/@modal/login/page.tsx'))
    ).toBe(true);
    expect(read('app/@modal/login/page.tsx')).toContain('return null');
  });
});
