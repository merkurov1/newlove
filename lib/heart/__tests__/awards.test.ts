/** @jest-environment node */

import {
  CAST_COOLDOWN_MS,
  CAST_FRAGMENTS_PER_EVENT,
  MAX_FRAGMENTS_PER_24H,
  VIGIL_FRAGMENTS_PER_EVENT,
  buildFragmentCandidateOrder,
  computeHeartAwardPlan,
  normalizeHeartAwardSource,
  normalizeHeartOwnerType,
  requestedFragmentsForSource,
  selectAwardFragmentIndices,
} from '@/lib/heart/awards';
import { buildHeartSummary, clampHeartFragments } from '@/lib/heart/state';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');

function plan(
  source: 'VIGIL_SPARK' | 'CAST',
  dailyFragments: number,
  currentFragments = 0,
  lastCastAtMs: number | null = null
) {
  return computeHeartAwardPlan({
    source,
    dailyFragments,
    currentFragments,
    lastCastAtMs,
    nowMs: NOW,
  });
}

describe('heart public summary', () => {
  it('maps 0/3/38/100 to the required states', () => {
    expect(buildHeartSummary(0)).toEqual({
      fragments: 0,
      total: 100,
      state: 'empty',
    });
    expect(buildHeartSummary(3)).toEqual({
      fragments: 3,
      total: 100,
      state: 'partial',
    });
    expect(buildHeartSummary(38)).toEqual({
      fragments: 38,
      total: 100,
      state: 'partial',
    });
    expect(buildHeartSummary(100)).toEqual({
      fragments: 100,
      total: 100,
      state: 'complete',
    });
  });

  it('clamps invalid and over-limit values instead of exposing more than 100', () => {
    expect(clampHeartFragments(-1)).toBe(0);
    expect(clampHeartFragments(101)).toBe(100);
    expect(clampHeartFragments(Number.NaN)).toBe(0);
    expect(clampHeartFragments('38')).toBe(38);
    expect(clampHeartFragments(null)).toBe(0);
    expect(clampHeartFragments(Infinity)).toBe(0);
  });
});

describe('heart award policy', () => {
  it('uses one fragment per Vigil event and two requested per Cast event', () => {
    expect(requestedFragmentsForSource('VIGIL_SPARK')).toBe(VIGIL_FRAGMENTS_PER_EVENT);
    expect(requestedFragmentsForSource('CAST')).toBe(CAST_FRAGMENTS_PER_EVENT);
    expect(MAX_FRAGMENTS_PER_24H).toBe(3);
  });

  it('counts fragments, not events, against the 24h limit', () => {
    expect(plan('VIGIL_SPARK', 0)).toMatchObject({
      awardedFragments: 1,
      status: 'awarded',
      dailyFragmentsAfter: 1,
    });
    expect(plan('CAST', 0)).toMatchObject({
      awardedFragments: 2,
      status: 'awarded',
      dailyFragmentsAfter: 2,
    });
    expect(plan('CAST', 1)).toMatchObject({
      awardedFragments: 2,
      status: 'awarded',
      dailyFragmentsAfter: 3,
    });
  });

  it('allows Cast to award 0, 1 or 2 according to the remaining allowance', () => {
    expect(plan('CAST', 0).awardedFragments).toBe(2);
    expect(plan('CAST', 1).awardedFragments).toBe(2);
    expect(plan('CAST', 2).awardedFragments).toBe(1);
    expect(plan('CAST', 2).dailyFragmentsAfter).toBe(3);
    expect(plan('CAST', 3)).toMatchObject({
      awardedFragments: 0,
      status: 'daily_limit',
    });
  });

  it('blocks a second Cast for seven rolling days', () => {
    const recent = NOW - CAST_COOLDOWN_MS + 1000;
    const expired = NOW - CAST_COOLDOWN_MS;

    expect(plan('CAST', 0, 10, recent)).toMatchObject({
      awardedFragments: 0,
      status: 'cast_cooldown',
      fragmentsAfter: 10,
    });
    expect(plan('CAST', 0, 10, expired)).toMatchObject({
      awardedFragments: 2,
      status: 'awarded',
      fragmentsAfter: 12,
    });
  });

  it('never exceeds the 100-cell cap and reports completion', () => {
    expect(plan('VIGIL_SPARK', 0, 99)).toMatchObject({
      awardedFragments: 1,
      fragmentsAfter: 100,
      completed: true,
    });
    expect(plan('CAST', 0, 99)).toMatchObject({
      awardedFragments: 1,
      fragmentsAfter: 100,
      completed: true,
    });
    expect(plan('CAST', 0, 100)).toMatchObject({
      awardedFragments: 0,
      status: 'complete',
      fragmentsAfter: 100,
      completed: true,
    });
  });

  it('normalizes source and owner aliases but rejects unknown values', () => {
    expect(normalizeHeartAwardSource('cast')).toBe('CAST');
    expect(normalizeHeartAwardSource(' vigil_spark ')).toBe('VIGIL_SPARK');
    expect(normalizeHeartAwardSource('TRIBUTE')).toBeNull();
    expect(normalizeHeartOwnerType('user')).toBe('supabase');
    expect(normalizeHeartOwnerType('tg')).toBe('telegram');
    expect(normalizeHeartOwnerType('lnk')).toBe('link');
    expect(normalizeHeartOwnerType('anonymous')).toBeNull();
  });
});

describe('heart fragment selection', () => {
  it('is deterministic per seed, source and event, and independent per event', () => {
    const first = buildFragmentCandidateOrder('0123456789abcdef', 'VIGIL_SPARK', 'vigil:1');
    const second = buildFragmentCandidateOrder('0123456789abcdef', 'VIGIL_SPARK', 'vigil:1');
    const other = buildFragmentCandidateOrder('0123456789abcdef', 'VIGIL_SPARK', 'vigil:2');

    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(100);
    expect(other).not.toEqual(first);
  });

  it('selects free cells in the supplied server order', () => {
    expect(
      selectAwardFragmentIndices({
        count: 2,
        source: 'VIGIL_SPARK',
        candidateOrder: [5, 6, 7, 8],
        occupiedIndices: [6],
      })
    ).toEqual([5, 7]);
  });

  it('keeps Cast cells non-adjacent to each other and to existing Cast cells', () => {
    const adjacency = Array.from({ length: 100 }, () => [] as number[]);

    adjacency[0] = [1];
    adjacency[1] = [0, 2];
    adjacency[2] = [1, 3];
    adjacency[3] = [2];

    expect(
      selectAwardFragmentIndices({
        count: 2,
        source: 'CAST',
        candidateOrder: [1, 2, 3, 0],
        adjacency,
      })
    ).toEqual([1, 3]);

    const clusterAdjacency = Array.from({ length: 100 }, () => [] as number[]);

    clusterAdjacency[0] = [1];
    clusterAdjacency[1] = [0, 2];
    clusterAdjacency[2] = [1, 3];
    clusterAdjacency[3] = [2, 4];
    clusterAdjacency[4] = [3];

    expect(
      selectAwardFragmentIndices({
        count: 2,
        source: 'CAST',
        candidateOrder: [0, 1, 3, 4],
        castIndices: [2],
        adjacency: clusterAdjacency,
      })
    ).toEqual([0, 4]);
  });

  it('does not apply Cast adjacency to Vigil or select occupied cells', () => {
    const adjacency = Array.from({ length: 100 }, () => [] as number[]);

    adjacency[0] = [1];
    adjacency[1] = [0];

    expect(
      selectAwardFragmentIndices({
        count: 2,
        source: 'VIGIL_SPARK',
        candidateOrder: [0, 1, 2],
        adjacency,
      })
    ).toEqual([0, 1]);

    expect(
      selectAwardFragmentIndices({
        count: 3,
        source: 'VIGIL_SPARK',
        candidateOrder: [0, 1, 2, 3],
        occupiedIndices: [0, 2],
      })
    ).toEqual([1, 3]);
  });
});
