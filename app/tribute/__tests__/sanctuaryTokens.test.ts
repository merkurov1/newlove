import fs from 'node:fs';
import path from 'node:path';

/**
 * Tribute is a chamber of the Sanctuary, not a separate payment page. These
 * assertions fail if a future edit reintroduces the retired brown/amber
 * identity, a second modal header or a competing page background.
 */
const repoRoot = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('Tribute Sanctuary tokens', () => {
  const tributeCss = read('app/tribute/tribute.module.css');
  const client = read('app/tribute/TributeExperience.tsx');
  const templeCss = read('app/temple/temple.module.css');
  const ritualModal = read('components/temple/RitualModal.tsx');
  const modalRoutes = [
    'app/@modal/(.)tribute/page.tsx',
    'app/ru/@modal/(.)tribute/page.tsx',
    'app/de/@modal/(.)tribute/page.tsx',
    'app/es/@modal/(.)tribute/page.tsx',
    'app/fr/@modal/(.)tribute/page.tsx',
  ].map(read);

  it('composes the shared night-chapel scope on both Tribute surfaces', () => {
    expect(tributeCss).toMatch(
      /\.page,\s*\.pageModal\s*\{[^}]*composes:\s*chapel\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );
    expect(tributeCss).toMatch(/\.page\s*\{[^}]*min-height:\s*100dvh;/s);
    expect(tributeCss).toMatch(/\.pageModal\s*\{[^}]*min-height:\s*100%;/s);

    expect(templeCss).toContain('.chapel {');
    expect(templeCss).toContain('--void: #080817;');
    expect(templeCss).toContain('--rose: #3a1530;');
    expect(templeCss).toContain('--gold: #e2c58b;');
    expect(templeCss).toContain('--coral: #ff9d8a;');
  });

  it('paints the standalone wash and grain without a second background', () => {
    expect(tributeCss).toMatch(/\.page\s*\{[^}]*background:\s*var\(--page-wash\);/s);
    expect(tributeCss).toMatch(/\.grain\s*\{[^}]*background-image:\s*var\(--grain\);/s);
    expect(tributeCss).toMatch(/\.pageModal\s*\{[^}]*background:\s*transparent;/s);
    expect(tributeCss).not.toMatch(/\.page::after|\.pageModal::after/);
  });

  it('keeps the CSS free of the retired local palette', () => {
    expect(tributeCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(tributeCss).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|orange|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
    expect(client).not.toMatch(/#141210|#FAF8F5/i);
    expect(client).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|orange|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
  });

  it('marks both presentations as the same night-chapel surface', () => {
    expect(client).toContain('data-tribute-surface="night-chapel"');
    expect(client).toContain("data-temple-theme={embedded ? undefined : 'dark'}");
    expect(client).toContain('data-tribute-variant={embedded ?');
    expect(client).toContain('!embedded && <TempleTopBar');
    expect(client).toContain('!embedded && (');
    expect(client).toContain('<h1 className={styles.title}>');
  });

  it('keeps the shared ritual shell and no second header in the modal', () => {
    for (const route of modalRoutes) {
      expect(route).toContain('RitualModal');
      expect(route).toContain('<TributeExperience embedded />');
      expect(route).not.toContain('TempleTopBar');
    }

    expect(ritualModal).toContain("'/tribute': '#e2c58b'");
    expect(ritualModal).not.toContain("'/tribute': '#9a7437'");
  });

  it('preserves the heart, amount presets and existing Tribute endpoints', () => {
    expect(client).toContain(
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/-5300087847065473569.mp4'
    );
    expect(client).toContain('const PRESETS = [5, 20, 100];');
    expect(client).toContain('/api/tribute/checkout');
    expect(client).toContain('/api/tribute/verify');
    expect(client).toContain('/api/tribute/summary');
    expect(client).toContain("table: 'temple_chronicle_signals'");
    expect(client).toContain('initialAmount');
    expect(client).toContain('embedded');
  });
});
