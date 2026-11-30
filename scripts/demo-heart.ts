/**
 * Heart artwork demo / visual evidence generator.
 *
 * Renders the real deterministic layout + SVG renderer for the four required
 * states (0, 3, 38, 100) and writes a small Night Nave gallery. It is not a
 * route, does not touch Supabase and never writes awards.
 *
 *   pnpm demo:heart
 *   node scripts/capture-heart-evidence.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

import { generateHeartLayout } from '../lib/heart/layout';
import { HEART_FRAGMENT_TOTAL, renderHeartSvg } from '../lib/heart/index';
import { heartFragmentFillOrder } from '../lib/heart/svg';
import { heartCopy } from '../lib/i18n/heart';

const STATES = [0, 3, 38, 100] as const;
const SEED = 'demo-heart-night-nave';
const OUTPUT_DIR = path.resolve(process.cwd(), 'artifacts/heart-profile');

const layout = generateHeartLayout(SEED);
const fillOrder = heartFragmentFillOrder(layout);
const copy = heartCopy('en');

function stateName(fragments: number): 'empty' | 'partial' | 'complete' {
  if (fragments <= 0) return 'empty';
  if (fragments >= HEART_FRAGMENT_TOTAL) return 'complete';
  return 'partial';
}

function renderState(fragments: number) {
  const latest = fragments > 0 ? fillOrder[fragments - 1] : null;
  const svg = renderHeartSvg(layout, {
    fragments,
    latestFragmentIndex: latest,
    ariaLabel: copy.heartAria(fragments, HEART_FRAGMENT_TOTAL),
    includePatterns: true,
    includeContour: true,
  });

  return {
    fragments,
    state: stateName(fragments),
    latestFragmentIndex: latest,
    ariaLabel: copy.heartAria(fragments, HEART_FRAGMENT_TOTAL),
    svg,
  };
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const states = STATES.map((fragments) => {
  const result = renderState(fragments);
  fs.writeFileSync(path.join(OUTPUT_DIR, `heart-${fragments}.svg`), `${result.svg}\n`, 'utf8');
  return result;
});

const gallery = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Heart profile — 0 / 3 / 38 / 100</title>
<style>
  :root {
    --nave-night: #080817;
    --nave-surface: #100e24;
    --nave-stone: #161236;
    --nave-ink: #f1e7d2;
    --nave-muted: #9d9280;
    --nave-gold: #c7a25e;
    --nave-gold-bright: #ebd29a;
    --nave-line: rgba(199, 162, 94, 0.24);
    --nave-display: 'Cormorant Garamond', Georgia, 'Times New Roman', serif;
    --nave-label: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    color: var(--nave-ink);
    background:
      radial-gradient(ellipse 60% 42% at 50% 0%, rgba(199, 162, 94, 0.16), transparent 70%),
      linear-gradient(180deg, var(--nave-night), var(--nave-surface) 56%, var(--nave-night));
    font-family: var(--nave-label);
  }
  main { width: min(1180px, calc(100% - 3rem)); margin: 0 auto; padding: 3rem 0 4rem; }
  h1 { margin: 0; font-family: var(--nave-display); font-size: clamp(2rem, 5vw, 3.5rem); font-weight: 400; }
  .eyebrow { color: var(--nave-gold); font-size: 9px; letter-spacing: .26em; text-transform: uppercase; }
  .lede { max-width: 38rem; margin: .75rem 0 2.5rem; color: var(--nave-muted); font-family: var(--nave-display); font-size: 1.15rem; line-height: 1.5; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
  .card {
    min-width: 0;
    padding: 1.25rem;
    border: 1px solid var(--nave-line);
    border-radius: 1.35rem;
    background: linear-gradient(160deg, rgba(255,255,255,.035), rgba(255,255,255,0) 46%), rgba(22,18,54,.72);
  }
  .card svg { display: block; width: 100%; height: auto; max-height: 25rem; }
  .meta { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-top: .75rem; }
  .count { font-family: var(--nave-display); font-size: 2.25rem; line-height: .95; }
  .state { color: var(--nave-gold-bright); font-size: 9px; letter-spacing: .22em; text-transform: uppercase; }
  .latest { margin-top: .35rem; color: var(--nave-muted); font-size: 9px; letter-spacing: .06em; }
  .heart-fragment-latest { animation: latest 2.8s ease-in-out infinite; }
  @keyframes latest { 50% { opacity: .62; } }
  @media (max-width: 700px) {
    main { width: min(390px, calc(100% - 2rem)); padding-top: 2rem; }
    .grid { grid-template-columns: 1fr; }
  }
  @media (prefers-reduced-motion: reduce) {
    .heart-fragment-latest { animation: none; }
  }
</style>
</head>
<body>
<main>
  <div class="eyebrow">Night Nave · profile heart</div>
  <h1>0 · 3 · 38 · 100</h1>
  <p class="lede">Deterministic 100-fragment heart. Open fragments keep their patterns; the latest filled fragment is highlighted. Desktop is a two-column nave, and the same states collapse to one 390px column for Telegram.</p>
  <div class="grid">
    ${states
      .map(
        (
          state
        ) => `<section class="card" data-fragments="${state.fragments}" data-state="${state.state}">
      ${state.svg}
      <div class="meta">
        <div class="count">${state.fragments}<span class="state"> / 100</span></div>
        <div class="state">${state.state}</div>
      </div>
      <div class="latest">latest fragment: ${state.latestFragmentIndex === null ? '—' : `#${state.latestFragmentIndex + 1}`}</div>
    </section>`
      )
      .join('\n')}
  </div>
</main>
</body>
</html>
`;

fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'), gallery, 'utf8');

for (const state of states) {
  console.log(
    [
      `fragments=${state.fragments}`,
      `state=${state.state}`,
      `filled=${(state.svg.match(/data-filled="true"/g) || []).length}`,
      `latest=${state.latestFragmentIndex === null ? 'none' : state.latestFragmentIndex + 1}`,
      `aria="${state.ariaLabel}"`,
    ].join(' ')
  );
}

console.log(`wrote ${path.relative(process.cwd(), OUTPUT_DIR)} (index.html + 4 svg)`);
