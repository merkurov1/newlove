/** @jest-environment node */

import {
  buildMetricDelta,
  compareReliableSince,
  createUtcWindow,
  isInWindow,
  previousEqualWindow,
  utcDayWindow,
  type UtcWindow,
} from '../metrics/windows';

const WINDOW: UtcWindow = createUtcWindow('2026-11-28T00:00:00.000Z', '2026-11-29T00:00:00.000Z');

describe('UTC metric windows', () => {
  it('builds an equal-length immediately preceding window', () => {
    expect(previousEqualWindow(WINDOW)).toEqual({
      start: '2026-11-27T00:00:00.000Z',
      end: '2026-11-28T00:00:00.000Z',
    });
  });

  it('uses inclusive start and exclusive end so windows never overlap', () => {
    expect(isInWindow('2026-11-28T00:00:00.000Z', WINDOW)).toBe(true);
    expect(isInWindow('2026-11-28T23:59:59.999Z', WINDOW)).toBe(true);
    expect(isInWindow('2026-11-29T00:00:00.000Z', WINDOW)).toBe(false);
    expect(isInWindow('2026-11-27T23:59:59.999Z', WINDOW)).toBe(false);
  });

  it('builds a UTC day window from any timestamp inside it', () => {
    expect(utcDayWindow('2026-11-28T17:45:00.000Z')).toEqual(WINDOW);
  });

  it('prevents a delta when reliableSince falls inside the comparison window', () => {
    const previous = previousEqualWindow(WINDOW);
    const coverage = compareReliableSince('2026-11-27T12:00:00.000Z', previous);

    expect(coverage.comparable).toBe(false);
    expect(coverage.reason).toContain('inside the comparison window');

    const delta = buildMetricDelta({
      current: 10,
      previous: 7,
      window: WINDOW,
      previousWindow: previous,
      reliableSince: '2026-11-27T12:00:00.000Z',
    });

    expect(delta.value).toBeNull();
    expect(delta.comparable).toBe(false);
    expect(delta.current).toBe(10);
    expect(delta.previous).toBe(7);
  });

  it('allows a delta only when reliableSince covers the previous window', () => {
    const delta = buildMetricDelta({
      current: 10,
      previous: 7,
      window: WINDOW,
      previousWindow: previousEqualWindow(WINDOW),
      reliableSince: '2026-11-26T00:00:00.000Z',
    });

    expect(delta.comparable).toBe(true);
    expect(delta.value).toBe(3);
  });

  it('never fabricates a delta when a source is missing', () => {
    const delta = buildMetricDelta({
      current: null,
      previous: 7,
      window: WINDOW,
      previousWindow: previousEqualWindow(WINDOW),
      reliableSince: '2026-11-26T00:00:00.000Z',
    });

    expect(delta.value).toBeNull();
    expect(delta.comparable).toBe(false);
  });

  it('treats an unknown reliableSince as not comparable', () => {
    expect(compareReliableSince(null, previousEqualWindow(WINDOW))).toEqual({
      comparable: false,
      reason: 'reliableSince is unknown, so no delta is reported.',
    });
  });
});
