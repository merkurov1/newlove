/** @jest-environment node */

import { generateHeartLayout } from '@/lib/heart/layout';
import {
  HEART_PATTERN_FAMILIES,
  generateHeartPattern,
  pattern,
  renderHeartPattern,
} from '@/lib/heart/patterns';
import { roundCoordinate } from '@/lib/heart/geometry';

jest.setTimeout(60_000);

describe('heart patterns', () => {
  it('is deterministic and stable for the same seed, index and anchor', () => {
    const first = pattern('pattern-seed', 12, { x: 40, y: 50, radius: 5 });
    const second = pattern('pattern-seed', 12, { x: 40, y: 50, radius: 5 });
    const other = pattern('pattern-seed', 13, { x: 40, y: 50, radius: 5 });

    expect(second).toEqual(first);
    expect(other).not.toEqual(first);
    expect(generateHeartPattern('pattern-seed', 12, { x: 40, y: 50, radius: 5 })).toEqual(first);
  });

  it('covers all four pattern families and all three variations', () => {
    const families = new Set<string>();
    const variants = new Set<number>();

    for (let index = 0; index < 100; index += 1) {
      const value = pattern('family-seed', index, {
        x: 50 + Math.cos(index) * 8,
        y: 50 + Math.sin(index) * 8,
        radius: 4 + (index % 3),
      });

      families.add(value.family);
      variants.add(value.variant);
      expect(HEART_PATTERN_FAMILIES).toContain(value.family);
      expect(value.variant).toBeGreaterThanOrEqual(0);
      expect(value.variant).toBeLessThanOrEqual(2);
    }

    expect(Array.from(families).sort()).toEqual([...HEART_PATTERN_FAMILIES].sort());
    expect(Array.from(variants).sort()).toEqual([0, 1, 2]);
  });

  it('emits valid, finite path data clipped to the cell', () => {
    for (let index = 0; index < 40; index += 1) {
      const value = pattern('path-seed', index, {
        x: 38 + (index % 7) * 3,
        y: 24 + (index % 9) * 4,
        radius: 3.5,
      });

      expect(value.clip).toBe('cell');
      expect(value.paths.length).toBeGreaterThan(0);
      expect(value.paths.some((path) => path.d.trim().length > 0)).toBe(true);

      for (const path of value.paths) {
        expect(path.d).not.toMatch(/NaN|Infinity|undefined/);
        expect(path.d.startsWith('M')).toBe(true);

        const numbers = path.d.match(/-?\d+(?:\.\d+)?/g) ?? [];
        expect(numbers.length).toBeGreaterThan(0);
        for (const number of numbers) {
          expect(Number.isFinite(Number(number))).toBe(true);
        }
      }

      const markup = renderHeartPattern(value, 'heart-cell-1');
      expect(markup).toContain('clip-path="url(#heart-cell-1)"');
      expect(markup).toContain(`data-pattern-family="${value.family}"`);
      expect(markup).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('uses the cell anchor and radius as the pattern centre', () => {
    const anchor = { x: roundCoordinate(37.125), y: roundCoordinate(61.875), radius: 4.5 };
    const value = pattern('anchor-seed', 7, anchor);

    expect(value.anchor).toEqual(anchor);
    expect(value.variation.variant).toBe(value.variant);
  });

  it('produces every pattern family for real layout anchors', () => {
    const layout = generateHeartLayout('svg-pattern-seed', {
      iterations: 2,
      contourSamples: 48,
    });
    const families = new Set<string>();

    for (const cell of layout.cells) {
      const value = pattern(layout.seed, cell.index, cell.anchor);
      families.add(value.family);
      expect(value.paths.length).toBeGreaterThan(0);
    }

    expect(families.size).toBe(HEART_PATTERN_FAMILIES.length);
  });
});
