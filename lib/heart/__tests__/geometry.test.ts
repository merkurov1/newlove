/** @jest-environment node */

import {
  clipPolygonToConvex,
  clipPolygonToHalfPlane,
  ensureCounterClockwise,
  largestInscribedCircle,
  mergePolygonPieces,
  polygonArea,
  polygonBoundingBox,
  polygonCentroid,
  pointInPolygon,
  simplifyPolygon,
  signedDistanceToPolygon,
  signedPolygonArea,
} from '@/lib/heart/geometry';

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('heart geometry', () => {
  it('computes signed area, absolute area and centroid', () => {
    expect(signedPolygonArea(square)).toBe(100);
    expect(polygonArea(square)).toBe(100);
    expect(polygonCentroid(square)).toEqual({ x: 5, y: 5 });
    expect(signedPolygonArea(ensureCounterClockwise(square.slice().reverse()))).toBe(100);
  });

  it('computes bounds and point containment', () => {
    expect(polygonBoundingBox(square)).toEqual({
      minX: 0,
      minY: 0,
      maxX: 10,
      maxY: 10,
      width: 10,
      height: 10,
    });
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 11, y: 5 }, square)).toBe(false);
    expect(signedDistanceToPolygon({ x: 5, y: 5 }, square)).toBeCloseTo(5, 6);
    expect(signedDistanceToPolygon({ x: 11, y: 5 }, square)).toBeLessThan(0);
  });

  it('clips convex polygons and half planes', () => {
    const clipped = clipPolygonToHalfPlane(square, 1, 0, 5);
    expect(polygonArea(clipped)).toBeCloseTo(50, 6);

    const triangle = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 10 },
    ];
    const intersection = clipPolygonToConvex(square, triangle);
    expect(polygonArea(intersection)).toBeCloseTo(50, 6);
  });

  it('simplifies a nearly straight collinear ring without losing its shape', () => {
    const dense = [
      { x: 0, y: 0 },
      { x: 2, y: 0.001 },
      { x: 4, y: 0 },
      { x: 6, y: 0.001 },
      { x: 8, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const simplified = simplifyPolygon(dense, 0.01);

    expect(simplified.length).toBeLessThan(dense.length);
    expect(simplified.length).toBeGreaterThanOrEqual(3);
    expect(polygonArea(simplified)).toBeCloseTo(100, 2);
  });

  it('finds the maximum inscribed circle of a square and a concave L', () => {
    const squareCircle = largestInscribedCircle(square, 0.001);
    expect(squareCircle.x).toBeCloseTo(5, 2);
    expect(squareCircle.y).toBeCloseTo(5, 2);
    expect(squareCircle.radius).toBeCloseTo(5, 2);

    const concave = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 4, y: 4 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ];
    const concaveCircle = largestInscribedCircle(concave, 0.01);
    expect(concaveCircle.radius).toBeGreaterThan(1);
    expect(pointInPolygon(concaveCircle, concave)).toBe(true);
  });

  it('merges adjacent polygon pieces into one ring', () => {
    const left = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 10 },
      { x: 0, y: 10 },
    ];
    const right = [
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 5, y: 10 },
    ];
    const merged = mergePolygonPieces([left, right]);

    expect(merged).toHaveLength(1);
    expect(polygonArea(merged[0])).toBeCloseTo(100, 6);
  });
});
