/**
 * Deterministic, seed-based pseudo-random number generation.
 *
 * The heart layout must be reproducible across server instances and test runs.
 * `Math.random` is never used by the engine. Seeds are normalised to strings
 * and hashed with xmur3; the resulting 128-bit state feeds sfc32.
 */

export type HeartSeed = string | number | bigint;

export type SeededRandom = {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Uniform float in [min, max). */
  float(min: number, max: number): number;
  /** Uniform element of a non-empty array. */
  pick<T>(values: readonly T[]): T;
  /** Deterministic Fisher-Yates copy. */
  shuffle<T>(values: readonly T[]): T[];
  /** A child generator keyed by a stable label. */
  fork(label: string | number): SeededRandom;
  /** The normalised seed string. */
  readonly seed: string;
};

export function normalizeHeartSeed(seed: HeartSeed): string {
  const value = String(seed).trim();

  return value.length > 0 ? value : 'heart';
}

/** xmur3 string hash. Returns a function that yields successive 32-bit words. */
export function hashHeartSeed(input: string): () => number {
  let h = 1779033703 ^ input.length;

  for (let index = 0; index < input.length; index += 1) {
    h = Math.imul(h ^ input.charCodeAt(index), 3432918353);
    h = (h << 13) | (h >>> 19);
  }

  return function nextHashWord(): number {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/**
 * sfc32 PRNG. The state is warmed up so the first output is not correlated
 * with the hash words for very short seeds.
 */
export function createSeededRandom(seed: HeartSeed): SeededRandom {
  const normalized = normalizeHeartSeed(seed);
  const hash = hashHeartSeed(normalized);
  let a = hash();
  let b = hash();
  let c = hash();
  let d = hash();

  function next(): number {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;

    const t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    const result = (t + d) | 0;
    c = (c + result) | 0;

    return (result >>> 0) / 4294967296;
  }

  for (let index = 0; index < 12; index += 1) next();

  function int(maxExclusive: number): number {
    if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) return 0;
    const limit = Math.floor(maxExclusive);
    return Math.min(limit - 1, Math.floor(next() * limit));
  }

  function float(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return min;

    return min + next() * (max - min);
  }

  function pick<T>(values: readonly T[]): T {
    if (values.length === 0) {
      throw new Error('Cannot pick from an empty array.');
    }

    return values[int(values.length)];
  }

  function shuffle<T>(values: readonly T[]): T[] {
    const copy = values.slice();

    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = int(index + 1);
      const value = copy[index];
      copy[index] = copy[swapIndex];
      copy[swapIndex] = value;
    }

    return copy;
  }

  return {
    next,
    int,
    float,
    pick,
    shuffle,
    fork(label: string | number): SeededRandom {
      return createSeededRandom(`${normalized}::${String(label)}`);
    },
    seed: normalized,
  };
}

/** Stable composite key used to derive independent sub-streams. */
export function heartSeedKey(...parts: readonly (string | number)[]): string {
  return parts.map((part) => String(part)).join('|');
}
