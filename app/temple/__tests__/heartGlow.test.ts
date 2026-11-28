import { VIGIL_FLAME_WINDOW_MS, computeVigilFlameVisuals } from '@/lib/vigil/flame';
import { resolveTempleHeartGlow } from '../heartGlow';

const HOUR = 60 * 60 * 1000;

function litView(remainingMs: number, supporterCount: number) {
  return computeVigilFlameVisuals({
    flameLit: true,
    remainingMs,
    supporterCount,
  });
}

describe('Temple heart glow presentation', () => {
  it('stays completely off when the shared flame is not active', () => {
    const view = computeVigilFlameVisuals({
      flameLit: true,
      remainingMs: 0,
      supporterCount: 1_000,
    });
    const glow = resolveTempleHeartGlow(view);

    expect(glow).toEqual({
      active: false,
      auraOpacity: 0,
      auraBlurPx: 0,
      shadowAlpha: 0,
      shadowBlurPx: 0,
      shadowSpreadPx: 0,
    });
  });

  it('keeps an obvious halo and ring at the current supporter count', () => {
    const glow = resolveTempleHeartGlow(litView(VIGIL_FLAME_WINDOW_MS, 12));

    expect(glow.active).toBe(true);
    expect(glow.auraOpacity).toBeGreaterThan(0.5);
    expect(glow.shadowAlpha).toBeGreaterThan(0.55);
    expect(glow.shadowBlurPx).toBeGreaterThanOrEqual(130);
    expect(glow.shadowSpreadPx).toBeGreaterThanOrEqual(20);
  });

  it('grows the halo and ring from a lone spark to a full crowd', () => {
    const one = resolveTempleHeartGlow(litView(VIGIL_FLAME_WINDOW_MS, 1));
    const five = resolveTempleHeartGlow(litView(VIGIL_FLAME_WINDOW_MS, 5));
    const ten = resolveTempleHeartGlow(litView(VIGIL_FLAME_WINDOW_MS, 10));

    expect(one.active).toBe(true);
    expect(one.shadowAlpha).toBeGreaterThan(0);
    expect(five.auraOpacity).toBeGreaterThan(one.auraOpacity);
    expect(ten.auraOpacity).toBeGreaterThan(five.auraOpacity);
    expect(five.shadowAlpha).toBeGreaterThan(one.shadowAlpha);
    expect(ten.shadowAlpha).toBeGreaterThan(five.shadowAlpha);
    expect(five.shadowBlurPx).toBeGreaterThan(one.shadowBlurPx);
    expect(ten.shadowBlurPx).toBeGreaterThan(five.shadowBlurPx);
    expect(five.shadowSpreadPx).toBeGreaterThan(one.shadowSpreadPx);
    expect(ten.shadowSpreadPx).toBeGreaterThan(five.shadowSpreadPx);
  });

  it('dims the halo and ring as the shared flame nears expiry', () => {
    const fresh = resolveTempleHeartGlow(litView(VIGIL_FLAME_WINDOW_MS, 12));
    const midpoint = resolveTempleHeartGlow(litView(12 * HOUR, 12));
    const nearExpiry = resolveTempleHeartGlow(litView(60_000, 12));

    expect(midpoint.auraOpacity).toBeLessThan(fresh.auraOpacity);
    expect(nearExpiry.auraOpacity).toBeLessThan(midpoint.auraOpacity);
    expect(midpoint.shadowAlpha).toBeLessThan(fresh.shadowAlpha);
    expect(nearExpiry.shadowAlpha).toBeLessThan(midpoint.shadowAlpha);
    expect(midpoint.shadowBlurPx).toBeLessThan(fresh.shadowBlurPx);
    expect(nearExpiry.shadowBlurPx).toBeLessThan(midpoint.shadowBlurPx);
    expect(midpoint.shadowSpreadPx).toBeLessThan(fresh.shadowSpreadPx);
    expect(nearExpiry.shadowSpreadPx).toBeLessThan(midpoint.shadowSpreadPx);
  });

  it('never produces invalid presentation values', () => {
    const glow = resolveTempleHeartGlow({
      active: true,
      intensity: Number.NaN,
      glowOpacity: Number.NaN,
      glowBlurPx: Number.NaN,
    });

    expect(glow.active).toBe(false);
    expect(glow.shadowAlpha).toBe(0);
    expect(glow.shadowBlurPx).toBe(0);
    expect(glow.shadowSpreadPx).toBe(0);
  });
});
