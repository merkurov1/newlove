import fs from 'node:fs';
import path from 'node:path';

/**
 * The owner's visual-integration rule: /absolution reads from the Sanctuary
 * design system, not the retired brown/amber ritual palette. These assertions
 * fail if a future edit reintroduces a local palette, a second modal shell or
 * different artwork.
 */
const repoRoot = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('Absolution Sanctuary tokens', () => {
  const absolutionCss = read('app/absolution/absolution.module.css');
  const client = read('app/absolution/AbsolutionClient.tsx');
  const certificate = read('components/absolution/AbsolutionCertificate.tsx');
  const templeCss = read('app/temple/temple.module.css');
  const mainCss = read('app/main.css');

  it('composes the shared night chapel and certificate scopes', () => {
    expect(absolutionCss).toMatch(
      /\.page\s*\{[^}]*composes:\s*chapel\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );
    expect(absolutionCss).toMatch(
      /\.pageModal\s*\{[^}]*composes:\s*chapel\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );
    expect(absolutionCss).toMatch(
      /\.certificate\s*\{[^}]*composes:\s*certificateScope\s+from\s+'\.\.\/temple\/temple\.module\.css'/s
    );

    expect(templeCss).toContain('.chapel {');
    expect(templeCss).toContain('.certificateScope {');
    expect(templeCss).toContain('--void: #080817;');
    expect(templeCss).toContain('--paper: #f8f2e6;');
  });

  it('paints the certificate on the night-vellum charter tokens', () => {
    expect(templeCss).toContain('--charter-surface: #0c0918;');
    expect(templeCss).toContain('--charter-ink: #f1e7d2;');
    expect(templeCss).toContain('--charter-gold: #c7a25e;');
    expect(absolutionCss).toMatch(
      /\.certificate\s*\{[^}]*background:[^}]*var\(--charter-surface\)/s
    );
  });

  it('keeps the Absolution CSS free of a local colour palette', () => {
    expect(absolutionCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(absolutionCss).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
  });

  it('drops the retired brown/amber ritual palette from the client', () => {
    expect(client).not.toMatch(/#141210|#FAF8F5/i);
    expect(client).not.toMatch(
      /\b(?:bg|text|border|from|via|to)-(?:amber|stone|slate|gray|red|white|black)(?:-\d{2,3})?\b/
    );
    expect(client).toContain("data-temple-theme={isModal ? undefined : 'dark'}");
    expect(client).toContain("data-absolution-surface");
  });

  it('keeps the shared ritual shell on the night-chapel field', () => {
    const dialogRule = mainCss.match(
      /\.temple-modal__dialog\s*\{[\s\S]*?\n\}/
    )?.[0];

    expect(dialogRule).toContain('#080817');
    expect(dialogRule).toContain('#3a1530');
    expect(dialogRule).not.toContain('#141210');
  });

  it('preserves the source Heart1 and IMG_0947 artwork unchanged', () => {
    expect(certificate).toContain(
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png'
    );
    expect(certificate).toContain(
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png'
    );
  });
});
