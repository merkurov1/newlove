/**
 * Public-safe heart summary derived only from a server-side count.
 *
 * The UI must never receive owner ids, seeds, event ids, source splits or any
 * Cast field. `fragments`, `total` and `state` are the complete public shape.
 */

import { HEART_FRAGMENT_TOTAL } from './constants';

export type HeartState = 'empty' | 'partial' | 'complete';

export type HeartSummary = {
  fragments: number;
  total: typeof HEART_FRAGMENT_TOTAL;
  state: HeartState;
};

export type HeartSummaryResult =
  | { available: true; summary: HeartSummary }
  | { available: false; error: 'unavailable' };

export function clampHeartFragments(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(numeric)) return 0;

  return Math.max(0, Math.min(HEART_FRAGMENT_TOTAL, Math.floor(numeric)));
}

export function heartStateForFragments(fragments: number): HeartState {
  if (fragments <= 0) return 'empty';
  if (fragments >= HEART_FRAGMENT_TOTAL) return 'complete';
  return 'partial';
}

export function buildHeartSummary(value: unknown): HeartSummary {
  const fragments = clampHeartFragments(value);

  return {
    fragments,
    total: HEART_FRAGMENT_TOTAL,
    state: heartStateForFragments(fragments),
  };
}
