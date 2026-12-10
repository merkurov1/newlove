import fs from 'node:fs';
import path from 'node:path';

/**
 * Tribute belongs to the Sanctuary night chapel. This guard fails if the
 * daylight support surface, a local palette or a second modal header returns.
 */
const repoRoot = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('Tribute Sanctuary tokens', () => {
  const tributeCss = read('app/tribute/tribute.module.css');
  const client = read('app/tribute/TributeExperience.tsx');
  const templeCss = read('app/temple/temple.module.css');
  const modalRoutes = [
    'app/@modal/(.)tribute/page.tsx',
    'app/ru/@modal/(.)tribute/page.tsx',
    'app/de/@modal/(.)tribute/page.tsx',
    'app/es/@modal/(.)tribute/page.tsx',
    'app/fr/@modal/(.)tribute/page.tsx',
  ].map(read);

  it('composes the night chapel on both Tribute surfaces', () => {
    expect(tributeCss).toMatch(
      /\.page,\s*\.pageModal\s*\{[^}]*composes:\s*chapel\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );
    expect(tributeCss).toMatch(/\.page\s*\{[^}]*min-height:\s*100dvh;/s);
    expect(tributeCss).toMatch(/\.pageModal\s*\{[^}]*min-height:\s*100%;/s);
    expect(tributeCss).toMatch(/\.page\s*\{[^}]*background:\s*var\(--page-wash\);/s);
    expect(tributeCss).toMatch(/\.grain\s*\{[^}]*background-image:\s*var\(--grain\);/s);
    expect(tributeCss).toMatch(/\.pageModal\s*\{[^}]*background:\s*transparent;/s);

    expect(templeCss).toContain('--void: #080817;');
    expect(templeCss).toContain('--rose: #3a1530;');
    expect(templeCss).toContain('--gold: #e2c58b;');
    expect(templeCss).toContain('--coral: #ff9d8a;');
  });

  it('drops the daylight support surface and local brown palette', () => {
    expect(client).toContain("from './tribute.module.css'");
    expect(client).not.toContain('supportStage');
    expect(client).not.toContain('supportForm');
    expect(client).not.toContain('data-temple-theme="light"');
    expect(client).not.toMatch(/#141210|#FAF8F5/i);
    expect(client).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|orange|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
    expect(tributeCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('uses the Sanctuary top bar, heart altar and shared modal shell', () => {
    expect(client).toContain('data-tribute-surface="night-chapel"');
    expect(client).toContain("data-temple-theme={embedded ? undefined : 'dark'}");
    expect(client).toContain('<TempleTopBar backTo="temple" tone="sanctuary" />');
    expect(client).toContain(
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/-5300087847065473569.mp4'
    );
    expect(client).toContain('styles.heartVideo');

    for (const route of modalRoutes) {
      expect(route).toContain('RitualModal');
      expect(route).toContain('<TributeExperience embedded />');
      expect(route).not.toContain('TempleTopBar');
    }
  });
});
