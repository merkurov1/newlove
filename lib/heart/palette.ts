/**
 * Profile-heart palette.
 *
 * The design ZIP referenced by the specification is not present in the
 * repository. These values therefore reuse the existing Temple colour tokens
 * instead of inventing a new visual language: oxblood, charter gold, warm ink
 * and the deep night surface. They are exported so a later design pass can
 * replace them without touching the geometry engine.
 */

export const HEART_PALETTE = {
  night: '#080817',
  surface: '#100e24',
  stone: '#161236',
  stoneLight: '#1b1640',
  ink: '#f1e7d2',
  inkSoft: '#d8cbb0',
  muted: '#9d9280',
  gold: '#c7a25e',
  goldBright: '#ebd29a',
  oxblood: '#d27b78',
  coral: '#ff9d8a',
  coralSoft: '#ffb3a4',
  rose: '#3a1530',
  violet: '#161236',
} as const;

export type HeartFragmentStyle = {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeOpacity: number;
  fillOpacity: number;
};

export type HeartPatternStyle = {
  stroke: string;
  secondaryStroke: string;
  strokeWidth: number;
  strokeOpacity: number;
  linecap: 'round' | 'butt' | 'square';
  linejoin: 'round' | 'bevel' | 'miter';
};

export const HEART_STYLES = {
  fragmentEmpty: {
    fill: HEART_PALETTE.stone,
    stroke: HEART_PALETTE.gold,
    strokeWidth: 0.18,
    strokeOpacity: 0.32,
    fillOpacity: 0.48,
  },
  fragmentFilled: {
    fill: HEART_PALETTE.oxblood,
    stroke: HEART_PALETTE.goldBright,
    strokeWidth: 0.22,
    strokeOpacity: 0.72,
    fillOpacity: 0.82,
  },
  fragmentComplete: {
    fill: HEART_PALETTE.coral,
    stroke: HEART_PALETTE.goldBright,
    strokeWidth: 0.24,
    strokeOpacity: 0.9,
    fillOpacity: 0.9,
  },
  pattern: {
    stroke: HEART_PALETTE.ink,
    secondaryStroke: HEART_PALETTE.gold,
    strokeWidth: 0.16,
    strokeOpacity: 0.58,
    linecap: 'round',
    linejoin: 'round',
  },
  contour: {
    fill: 'none',
    stroke: HEART_PALETTE.gold,
    strokeWidth: 0.55,
    strokeOpacity: 0.9,
  },
} as const satisfies Record<
  string,
  HeartFragmentStyle | HeartPatternStyle | Record<string, unknown>
>;

export const HEART_PATTERN_STROKES = [
  HEART_PALETTE.ink,
  HEART_PALETTE.gold,
  HEART_PALETTE.goldBright,
  HEART_PALETTE.coralSoft,
  HEART_PALETTE.muted,
] as const;

export function heartFragmentStyle(filled: boolean, complete = false): HeartFragmentStyle {
  if (complete && filled) return { ...HEART_STYLES.fragmentComplete };

  return { ...(filled ? HEART_STYLES.fragmentFilled : HEART_STYLES.fragmentEmpty) };
}
