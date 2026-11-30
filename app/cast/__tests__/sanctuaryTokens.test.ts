import fs from 'node:fs';
import path from 'node:path';

/**
 * The owner's blocking rule: /cast must read from the Sanctuary night chapel,
 * not a parallel palette. These assertions fail if a future edit reintroduces
 * a local Cast colour, a parchment/daylight surface or a second modal palette.
 */
const repoRoot = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function cssBlock(source: string, selector: string): string {
  const index = source.indexOf(`${selector} {`);

  if (index === -1) return '';

  const end = source.indexOf('\n}', index);

  return end === -1 ? '' : source.slice(index, end);
}

describe('Cast Sanctuary tokens', () => {
  const castCss = read('app/cast/cast.module.css');
  const castClient = read('app/cast/CastClient.tsx');
  const templeCss = read('app/temple/temple.module.css');
  const chapel = cssBlock(templeCss, '.chapel');
  const stage = cssBlock(templeCss, '.stage');

  it('composes the shared night-chapel scope on both Cast surfaces', () => {
    // Both presentations share one composition so they cannot drift apart.
    expect(castCss).toMatch(
      /\.page,\s*\.pageModal\s*\{[^}]*composes:\s*chapel\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );
    expect(castCss).toMatch(/\.page\s*\{\s*min-height:\s*100dvh;/s);
    expect(castCss).toMatch(/\.pageModal\s*\{\s*min-height:\s*100%;/s);

    expect(templeCss).toContain('.chapel {');
    expect(castCss).not.toContain('composes: tokens ');
    expect(castCss).not.toContain('composes: tokensDark');
  });

  it('reuses the real Sanctuary night palette rather than a paper or brown stone', () => {
    // `.stage` is the current homepage source of truth. Every night value it
    // paints with must survive in the shared scope Cast composes.
    expect(stage).toContain('composes: chapel;');

    for (const declaration of [
      '--void: #080817;',
      '--violet: #161236;',
      '--rose: #3a1530;',
      '--ink: #f1e9d8;',
      '--heading: #fbf1de;',
      '--muted: #c1bbd8;',
      '--faint: #b2adcc;',
      '--line: rgba(226, 197, 139, 0.18);',
      '--line-strong: rgba(226, 197, 139, 0.36);',
      '--gold: #e2c58b;',
      '--gold-soft: rgba(226, 197, 139, 0.26);',
      '--coral: #ff9d8a;',
      '--coral-soft: #ffb3a4;',
      '--focus: #ffd58a;',
      '--danger: #ffb3a4;',
    ]) {
      expect(chapel).toContain(declaration);
    }

    // Shared chrome such as TempleTopBar reads these generic tokens, so they
    // must be night values too instead of inheriting the daylight parchment.
    for (const declaration of [
      '--canvas: #080817;',
      '--stone: #161236;',
      '--control: rgba(255, 255, 255, 0.045);',
      '--control-hover: rgba(255, 255, 255, 0.09);',
      '--input-bg: rgba(8, 8, 23, 0.42);',
    ]) {
      expect(chapel).toContain(declaration);
    }

    expect(chapel).not.toContain('#f6f1e8');
    expect(chapel).not.toContain('#1c1713');
    expect(chapel).not.toContain('#cfc0a8');
  });

  it('keeps the Cast CSS free of a local colour palette and competing gradients', () => {
    expect(castCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(castCss).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/i);
    expect(castCss).not.toMatch(
      /\b(?:bg|text|border)-(?:amber|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
    expect(castCss).not.toMatch(/parchment|lamplight|daylight/i);

    // Both presentations paint the exact Sanctuary wash and grain instead of a
    // page-level aura or a second background gradient system.
    expect(castCss).toContain('background: var(--page-wash);');
    expect(castCss).toContain('background-image: var(--grain);');
    expect(castCss).not.toMatch(/\.page::after|\.pageModal::after/);
  });

  it('marks both Cast presentations as the same night scope', () => {
    expect(castClient).toContain("data-temple-theme={isModal ? undefined : 'dark'}");
    expect(castClient).toContain('data-cast-surface="night-chapel"');
    expect(castClient).not.toContain('lamplight');
    expect(castClient).not.toContain("'light'");
    expect(castClient).not.toMatch(/#FAF8F5|#141210/i);
    expect(castClient).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
  });
});
