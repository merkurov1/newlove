/** @jest-environment node */

import {
  createSeededRandom,
  hashHeartSeed,
  heartSeedKey,
  normalizeHeartSeed,
  type SeededRandom,
} from '@/lib/heart/prng';
import { generateHeartLayout } from '@/lib/heart/layout';

function readValues(rng: SeededRandom, count: number): number[] {
  return Array.from({ length: count }, () => rng.next());
}

describe('heart PRNG', () => {
  it('normalizes empty seeds deterministically', () => {
    expect(normalizeHeartSeed('')).toBe('heart');
    expect(normalizeHeartSeed('   ')).toBe('heart');
    expect(normalizeHeartSeed(42)).toBe('42');
    expect(normalizeHeartSeed(42)).toBe(normalizeHeartSeed('42'));
  });

  it('repeats the same sequence for the same seed', () => {
    const first = readValues(createSeededRandom('repeat-me'), 32);
    const second = readValues(createSeededRandom('repeat-me'), 32);

    expect(second).toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(20);
  });

  it('produces different sequences for different seeds', () => {
    const first = readValues(createSeededRandom('seed-a'), 16);
    const second = readValues(createSeededRandom('seed-b'), 16);

    expect(second).not.toEqual(first);
  });

  it('keeps floats in range and integers integral', () => {
    const rng = createSeededRandom('range-check');

    for (let index = 0; index < 200; index += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);

      const integer = rng.int(17);
      expect(Number.isInteger(integer)).toBe(true);
      expect(integer).toBeGreaterThanOrEqual(0);
      expect(integer).toBeLessThan(17);

      const float = rng.float(-3, 4);
      expect(float).toBeGreaterThanOrEqual(-3);
      expect(float).toBeLessThan(4);
    }
  });

  it('has stable forks and shuffle output', () => {
    const values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const first = createSeededRandom('fork-me');
    const second = createSeededRandom('fork-me');

    expect(readValues(first.fork('a'), 8)).toEqual(readValues(second.fork('a'), 8));
    expect(first.shuffle(values)).toEqual(second.shuffle(values));
    expect(
      first
        .shuffle(values)
        .slice()
        .sort((a, b) => a - b)
    ).toEqual(values);
  });

  it('hashes and composes keys deterministically', () => {
    expect(hashHeartSeed('same')()).toBe(hashHeartSeed('same')());
    expect(hashHeartSeed('same')()).not.toBe(hashHeartSeed('other')());
    expect(heartSeedKey('a', 1, 'b')).toBe('a|1|b');
  });
  it('never needs Math.random to build a layout', () => {
    const random = jest.spyOn(Math, 'random');

    try {
      generateHeartLayout('no-math-random', { iterations: 2, contourSamples: 48 });
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });
});
