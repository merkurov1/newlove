import type { VigilFlameView } from '@/lib/vigil/flame';

/**
 * Presentation-only mapping for the Temple home heart.
 *
 * The shared flame calculation decides how alive the artwork is; this helper
 * only turns that single 0..1 intensity into the halo and ring values used by
 * the Temple composition. It never reads or changes Vigil state, supporter
 * counts or the shared expiry clock.
 */
export type TempleHeartGlow = {
  active: boolean;
  /** Opacity of the soft red aura behind the medallion. */
  auraOpacity: number;
  /** Blur radius of the same aura, in pixels. */
  auraBlurPx: number;
  /** Alpha of the red medallion ring. */
  shadowAlpha: number;
  /** Blur radius of the medallion ring, in pixels. */
  shadowBlurPx: number;
  /** Spread radius of the medallion ring, in pixels. */
  shadowSpreadPx: number;
};

const HEART_GLOW_OFF: TempleHeartGlow = {
  active: false,
  auraOpacity: 0,
  auraBlurPx: 0,
  shadowAlpha: 0,
  shadowBlurPx: 0,
  shadowSpreadPx: 0,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.min(1, Math.max(0, value));
}

function roundToThree(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function resolveTempleHeartGlow(
  view: Pick<VigilFlameView, 'active' | 'intensity' | 'glowOpacity' | 'glowBlurPx'>
): TempleHeartGlow {
  if (!view.active) return HEART_GLOW_OFF;

  const intensity = clamp01(view.intensity);
  const glowOpacity = clamp01(view.glowOpacity);

  if (intensity <= 0 || glowOpacity <= 0) return HEART_GLOW_OFF;

  return {
    active: true,
    // Keep the existing reference aura ramp, but let the translucent medallion
    // background carry it through to the viewer.
    auraOpacity: Math.min(0.95, 0.2 + glowOpacity * 0.75),
    auraBlurPx: Math.max(0, Math.round(view.glowBlurPx)),
    // The ring now follows the active flame instead of staying fixed. A lone
    // spark still reads; a full crowd is clearly brighter and wider.
    shadowAlpha: roundToThree(0.18 + intensity * 0.44),
    shadowBlurPx: Math.round(56 + intensity * 84),
    shadowSpreadPx: Math.round(4 + intensity * 18),
  };
}
