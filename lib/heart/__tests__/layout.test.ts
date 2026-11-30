/** @jest-environment node */

import {
  HEART_CONTOUR_PATH,
  HEART_FRAGMENT_TOTAL,
  HEART_LAYOUT_VERSION,
  HEART_VIEWBOX_ATTR,
} from '@/lib/heart/constants';
import { buildHeartContour, generateHeartLayout, type HeartLayout } from '@/lib/heart/layout';
import { polygonArea, pointInPolygon } from '@/lib/heart/geometry';

jest.setTimeout(180_000);

function assertFinite(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value)).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertFinite(item, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) =>
      assertFinite(item, `${path}.${key}`)
    );
  }
}

function areaRatio(layout: HeartLayout): number {
  const areas = layout.cells.map((cell) => cell.area);
  return Math.max(...areas) / Math.min(...areas);
}

describe('heart layout', () => {
  it('generates 100 valid, unique, non-empty cells inside the contour', () => {
    const layout = generateHeartLayout('layout-basic');
    const contour = buildHeartContour();

    expect(layout.layout_version).toBe(HEART_LAYOUT_VERSION);
    expect(layout.layout_version_number).toBe(1);
    expect(layout.fragment_total).toBe(HEART_FRAGMENT_TOTAL);
    expect(layout.fragmentTotal).toBe(HEART_FRAGMENT_TOTAL);
    expect(layout.viewBox).toBe(HEART_VIEWBOX_ATTR);
    expect(layout.contour_path).toBe(HEART_CONTOUR_PATH);
    expect(layout.cells).toHaveLength(HEART_FRAGMENT_TOTAL);
    expect(layout.adjacency).toHaveLength(HEART_FRAGMENT_TOTAL);
    expect(layout.metrics.fragmentCount).toBe(HEART_FRAGMENT_TOTAL);
    expect(layout.metrics.iterations).toBe(40);

    const indices = new Set<number>();
    const sites = new Set<string>();

    for (const cell of layout.cells) {
      expect(cell.index).toBeGreaterThanOrEqual(0);
      expect(cell.index).toBeLessThan(HEART_FRAGMENT_TOTAL);
      expect(indices.has(cell.index)).toBe(false);
      indices.add(cell.index);

      expect(cell.polygon.length).toBeGreaterThanOrEqual(3);
      expect(cell.parts.length).toBeGreaterThanOrEqual(1);
      expect(cell.area).toBeGreaterThan(0);
      expect(cell.anchor.radius).toBeGreaterThan(0);
      expect(Number.isFinite(cell.anchor.x)).toBe(true);
      expect(Number.isFinite(cell.anchor.y)).toBe(true);
      expect(pointInPolygon(cell.anchor, cell.polygon)).toBe(true);

      const roundedSite = `${cell.site.x},${cell.site.y}`;
      expect(sites.has(roundedSite)).toBe(false);
      sites.add(roundedSite);

      // Cell vertices follow the sampled contour and stay in the viewBox.
      for (const point of cell.polygon) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(100);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(100);
      }
    }

    expect(indices.size).toBe(HEART_FRAGMENT_TOTAL);
    expect(layout.metrics.cellAreaTotal).toBeCloseTo(polygonArea(contour), 0);
    expect(layout.metrics.cellAreaTotal).toBeCloseTo(layout.metrics.contourArea, 0);
    expect(layout.metrics.areaRatio).toBeLessThanOrEqual(2);
    expect(areaRatio(layout)).toBeLessThanOrEqual(2);
    assertFinite(layout);
  });

  it('builds symmetric adjacency with no self-links or duplicates', () => {
    const layout = generateHeartLayout('adjacency-basic');
    const edgeCount = layout.edges.length;

    expect(edgeCount).toBeGreaterThan(100);
    expect(layout.metrics.adjacencyEdgeCount).toBe(edgeCount);

    layout.adjacency.forEach((neighbors, cellIndex) => {
      expect(neighbors.length).toBeGreaterThan(0);
      expect(new Set(neighbors).size).toBe(neighbors.length);

      for (const neighbor of neighbors) {
        expect(neighbor).not.toBe(cellIndex);
        expect(neighbor).toBeGreaterThanOrEqual(0);
        expect(neighbor).toBeLessThan(HEART_FRAGMENT_TOTAL);
        expect(layout.adjacency[neighbor]).toContain(cellIndex);
      }

      expect(neighbors).toEqual(neighbors.slice().sort((a, b) => a - b));
    });

    for (const edge of layout.edges) {
      expect(edge.a).toBeLessThan(edge.b);
      expect(edge.length).toBeGreaterThanOrEqual(0);
      expect(layout.adjacency[edge.a]).toContain(edge.b);
      expect(layout.adjacency[edge.b]).toContain(edge.a);
    }
  });

  it('is byte-for-byte repeatable for the same seed and changes for another seed', () => {
    const first = generateHeartLayout('repeatable-seed');
    const second = generateHeartLayout('repeatable-seed');
    const other = generateHeartLayout('different-seed');

    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(first));
    expect(other.cells[0].polygon).not.toEqual(first.cells[0].polygon);
  });

  it('keeps the area max/min ratio <= 2.0 over 200 seeds', () => {
    let maximum = 0;
    let maximumSeed = '';

    for (let index = 0; index < 200; index += 1) {
      const seed = `property-${index}`;
      const layout = generateHeartLayout(seed);
      const ratio = areaRatio(layout);

      expect(layout.cells).toHaveLength(HEART_FRAGMENT_TOTAL);
      expect(layout.cells.every((cell) => cell.area > 0)).toBe(true);
      expect(ratio).toBeLessThanOrEqual(2);

      if (ratio > maximum) {
        maximum = ratio;
        maximumSeed = seed;
      }
    }

    // Surfaced in the test log as the recorded property evidence.
    console.log(`[heart] 200-seed area ratio max=${maximum.toFixed(3)} seed=${maximumSeed}`);
    expect(maximum).toBeLessThanOrEqual(2);
  });

  it('records generation time and gzip size for the layout payload', async () => {
    const { gzipSync } = await import('node:zlib');
    const { serializeHeartLayout } = await import('@/lib/heart/svg');
    const startedAt = performance.now();
    const layout = generateHeartLayout('benchmark-layout');
    const elapsed = performance.now() - startedAt;
    const json = serializeHeartLayout(layout);
    const gzip = gzipSync(Buffer.from(json, 'utf8'));

    console.log(
      `[heart] layout generation ${elapsed.toFixed(1)}ms, raw=${Buffer.byteLength(json)}B, gzip=${gzip.byteLength}B`
    );

    expect(elapsed).toBeLessThan(5_000);
    expect(Buffer.byteLength(json)).toBeLessThan(512 * 1024);
    expect(gzip.byteLength).toBeLessThan(64 * 1024);
  });

  it('supports deterministic iteration and contour overrides for focused tests', () => {
    const layout = generateHeartLayout('override-seed', {
      iterations: 2,
      contourSamples: 48,
      simplifyTolerance: 0.05,
    });

    expect(layout.metrics.iterations).toBe(2);
    expect(layout.contour).toHaveLength(48);
    expect(layout.cells).toHaveLength(HEART_FRAGMENT_TOTAL);
  });
});
