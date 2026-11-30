/**
 * Shared constants for the independent profile-heart artwork engine.
 *
 * The engine is intentionally presentation-only. It does not read or write
 * database records, ritual state, Temple sessions or Cast results.
 */

export const HEART_FRAGMENT_TOTAL = 100;

/** The only coordinate system used by the generated SVG. */
export const HEART_VIEWBOX = {
  minX: 0,
  minY: 0,
  width: 100,
  height: 100,
} as const;

export const HEART_VIEWBOX_ATTR = '0 0 100 100';

/**
 * Canonical heart outline. The task specification fixes the SVG viewBox to
 * `0 0 100 100`; this is the single contour used by both the layout and the
 * rendered outline. Every Bezier segment stays inside that viewBox.
 */
export const HEART_CONTOUR_PATH =
  'M50 90 C34 76 4 56 4 30 C4 13 16 4 30 4 C39 4 46 10 50 25 C54 10 61 4 70 4 C84 4 96 13 96 30 C96 56 66 76 50 90 Z';

/** Cubic Bezier segments of HEART_CONTOUR_PATH, in the same order. */
export const HEART_CONTOUR_SEGMENTS = [
  [
    { x: 50, y: 90 },
    { x: 34, y: 76 },
    { x: 4, y: 56 },
    { x: 4, y: 30 },
  ],
  [
    { x: 4, y: 30 },
    { x: 4, y: 13 },
    { x: 16, y: 4 },
    { x: 30, y: 4 },
  ],
  [
    { x: 30, y: 4 },
    { x: 39, y: 4 },
    { x: 46, y: 10 },
    { x: 50, y: 25 },
  ],
  [
    { x: 50, y: 25 },
    { x: 54, y: 10 },
    { x: 61, y: 4 },
    { x: 70, y: 4 },
  ],
  [
    { x: 70, y: 4 },
    { x: 84, y: 4 },
    { x: 96, y: 13 },
    { x: 96, y: 30 },
  ],
  [
    { x: 96, y: 30 },
    { x: 96, y: 56 },
    { x: 66, y: 76 },
    { x: 50, y: 90 },
  ],
] as const;

/** Number of Lloyd relaxation iterations required by the plan. */
export const HEART_LLOYD_ITERATIONS = 40;

/** Boundary resolution used by the Voronoi clipping step. */
export const HEART_CONTOUR_SAMPLES = 128;

/** The version stored next to every layout so cached artwork can be invalidated. */
export const HEART_LAYOUT_VERSION = 'heart-layout-v1';
export const HEART_LAYOUT_VERSION_NUMBER = 1;

/** Coordinate precision in the serialized layout/SVG (viewBox units). */
export const HEART_COORDINATE_PRECISION = 3;

/** Simplification tolerance for generated cell polygons (viewBox units). */
export const HEART_SIMPLIFY_TOLERANCE = 0.015;

/** Point used for the triangle fan that clips convex Voronoi cells to the heart. */
export const HEART_INTERIOR_POINT = { x: 50, y: 52 } as const;
