import {
  vigilRingProgress,
} from '../vigilRing';
import { VIGIL_FLAME_WINDOW_MS } from '@/lib/vigil/flame';

describe('vigilRingProgress', () => {
  it('uses the full 24h shared window', () => {
    expect(VIGIL_FLAME_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
    expect(vigilRingProgress(VIGIL_FLAME_WINDOW_MS)).toBe(1);
  });

  it('draws a partial arc from the real remaining time', () => {
    expect(vigilRingProgress(VIGIL_FLAME_WINDOW_MS / 2)).toBeCloseTo(0.5, 6);
    expect(vigilRingProgress(VIGIL_FLAME_WINDOW_MS / 4)).toBeCloseTo(0.25, 6);
  });

  it('clamps invalid, expired and overlong values', () => {
    expect(vigilRingProgress(0)).toBe(0);
    expect(vigilRingProgress(-1)).toBe(0);
    expect(vigilRingProgress(Number.NaN)).toBe(0);
    expect(vigilRingProgress(Number.POSITIVE_INFINITY)).toBe(0);
    expect(vigilRingProgress(VIGIL_FLAME_WINDOW_MS * 2)).toBe(1);
    expect(vigilRingProgress(1_000, 0)).toBe(0);
  });
});
