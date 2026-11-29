import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function read(file: string) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function flat(css: string) {
  return css.replace(/\s+/g, '');
}

function expectCss(css: string, declaration: string) {
  expect(flat(css)).toContain(flat(declaration));
}

describe('Temple reference effect contract', () => {
  const temple = read('app/temple/temple.module.css');
  const main = read('app/main.css');
  const vigil = read('app/vigil/vigil.module.css');

  it('pins the night-chapel field behind the home and keeps support daylight', () => {
    expectCss(
      temple,
      'background-image: radial-gradient(ellipse 52% 640px at 50% 300px, #3a1530 0%, #161236 55%, #080817 100%) !important;'
    );
    expectCss(
      temple,
      'background: radial-gradient(ellipse 52% 640px at 50% 300px, #3a1530 0%, #161236 55%, #080817 100%);'
    );
    expectCss(temple, 'background-attachment: fixed !important;');
    // The support route keeps the daylight canvas scoped to its own theme.
    expectCss(
      temple,
      'background-image: radial-gradient(40% 50% at 8% 45%, rgba(124, 84, 214, 0.16) 0%, rgba(124, 84, 214, 0) 70%), radial-gradient(40% 50% at 92% 45%, rgba(124, 84, 214, 0.16) 0%, rgba(124, 84, 214, 0) 70%), radial-gradient(30% 22% at 50% 12%, rgba(200, 32, 43, 0.12) 0%, rgba(200, 32, 43, 0) 70%) !important;'
    );
  });

  it('glows each stained-glass window with its own night-chapel frame filter', () => {
    // The shared lead token still belongs to the daylight Cast/support scopes.
    expectCss(temple, '--lead: #2b2832;');
    expectCss(temple, 'filter: drop-shadow(0 0 46px rgba(170, 140, 255, 0.5));');
    expectCss(temple, 'filter: drop-shadow(0 0 46px rgba(255, 160, 100, 0.45));');
    expect(temple).not.toContain('.railGlow');
    // The obsolete daylight panel filter must not return as dead CSS.
    expect(flat(temple)).not.toContain(flat('drop-shadow(0 26px 50px rgba(110, 70, 210, 0.45))'));
  });

  it('keeps the home heart round, 340px and on the 3s breathing cycle', () => {
    expectCss(temple, 'width: min(340px, 78vw);');
    expectCss(temple, 'border-radius: 50%;');
    expectCss(temple, 'overflow: hidden;');
    expectCss(temple, 'animation: temple-heart-breathe 3s ease-in-out infinite;');
    expectCss(temple, '@keyframes temple-heart-breathe');
    expectCss(temple, '50% { transform: scale(1.02); }');
    expectCss(temple, 'width: min(230px, 62vw);');
  });

  it('clips the flame ripples away from the title and honours reduced motion', () => {
    expectCss(temple, 'clip-path: inset(0 0 17% 0);');
    expectCss(temple, 'animation: temple-ripple 8s ease-in-out infinite;');
    expectCss(temple, 'transform: scale(1.5);');
    expectCss(temple, 'transform: scale(3.1);');
    expectCss(temple, 'opacity: 0.5;');
    expectCss(temple, '@media (prefers-reduced-motion: reduce) { .heartPulse { animation: none; }');
  });

  it('keeps the three candle bodies and flames static except for the slow sway', () => {
    expectCss(temple, 'background: linear-gradient(90deg, #cbbb9a 0%, #f0e4c8 50%, #cbbb9a 100%);');
    expectCss(temple, 'border-radius: 50% 50% 50% 50% / 64% 64% 36% 36%;');
    expectCss(temple, 'width: 20px; height: 60px;');
    expectCss(temple, 'width: 24px; height: 100px;');
    expectCss(temple, 'width: 30px; height: 140px;');
    expectCss(temple, 'animation: candle-sway 6s ease-in-out infinite;');
    expect(flat(temple)).not.toContain('candle-flicker');
  });

  it('lets the home heart ring follow the active flame instead of a fixed glow', () => {
    expectCss(temple, '--vigil-glow-alpha: 0;');
    expectCss(temple, '--vigil-glow-blur: 90px;');
    expectCss(temple, '--vigil-glow-spread: 10px;');
    expectCss(
      temple,
      'box-shadow: 0 0 0 1px var(--line), 0 0 var(--vigil-glow-blur, 90px) var(--vigil-glow-spread, 10px) rgba(200, 32, 43, var(--vigil-glow-alpha, 0));'
    );
    expectCss(
      temple,
      'box-shadow: 0 0 0 1px var(--line), 0 0 calc(var(--vigil-glow-blur, 90px) + 16px) calc(var(--vigil-glow-spread, 10px) + 6px) rgba(200, 32, 43, var(--vigil-glow-alpha, 0));'
    );
    expect(flat(temple)).not.toContain(flat('0 0 90px 10px rgba(200, 32, 43, 0.35)'));
    expect(flat(temple)).not.toContain(flat('0 0 120px 24px rgba(200, 32, 43, 0.5)'));
  });

  it('darkens the medallion backdrop without covering the source artwork', () => {
    expectCss(
      temple,
      'background: radial-gradient(circle at 50% 36%, rgba(32, 23, 20, 0.2) 0%, rgba(39, 27, 23, 0.34) 58%, rgba(58, 41, 35, 0.46) 100%);'
    );
    expectCss(
      temple,
      'background: radial-gradient(circle at 50% 50%, rgba(20, 14, 12, 0) 0%, rgba(20, 14, 12, 0) 44%, rgba(20, 14, 12, 0.14) 68%, rgba(20, 14, 12, 0.3) 100%);'
    );
    expectCss(temple, 'object-fit: contain;');
  });

  it('keeps ritual-card hover and focus-visible exactly as referenced', () => {
    expectCss(temple, 'transition: 0.25s;');
    expectCss(temple, 'border-color: var(--c);');
    expectCss(temple, 'box-shadow: 0 14px 34px -14px var(--c);');
    expectCss(temple, 'transform: translateY(-3px);');
  });

  it('uses the exact modal reveal states and transition', () => {
    expectCss(main, 'z-index: 10;');
    expectCss(main, 'background: color-mix(in srgb, var(--c) 20%, var(--bg));');
    expectCss(main, 'clip-path: circle(0 at var(--x) var(--y));');
    expectCss(main, 'clip-path: circle(150% at var(--x) var(--y));');
    expectCss(main, 'visibility: hidden;');
    expectCss(main, 'visibility: visible;');
    expectCss(main, 'transition: clip-path .75s cubic-bezier(.7, 0, .2, 1), visibility 0s .75s;');
    expectCss(main, 'transition-delay: 0s;');
    expectCss(main, '.temple-modal { transition: none; }');
    expectCss(main, '.absolution-modal { transition: none; }');
  });

  it('keeps the modal heart on the 10s breathing cycle', () => {
    expectCss(vigil, 'box-shadow: 0 0 120px 20px var(--c);');
    expectCss(vigil, 'animation: temple-heart-breathing 10s ease-in-out infinite;');
    expectCss(vigil, '@keyframes temple-heart-breathing');
    expectCss(vigil, '0% { transform: scale(0.9); }');
    expectCss(vigil, '40% { transform: scale(1.08); }');
    expectCss(vigil, '100% { transform: scale(0.9); }');
  });
});
