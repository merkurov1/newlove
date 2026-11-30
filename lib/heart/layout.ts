import {
  HEART_CONTOUR_PATH,
  HEART_CONTOUR_SAMPLES,
  HEART_CONTOUR_SEGMENTS,
  HEART_COORDINATE_PRECISION,
  HEART_FRAGMENT_TOTAL,
  HEART_INTERIOR_POINT,
  HEART_LAYOUT_VERSION,
  HEART_LAYOUT_VERSION_NUMBER,
  HEART_LLOYD_ITERATIONS,
  HEART_SIMPLIFY_TOLERANCE,
  HEART_VIEWBOX,
  HEART_VIEWBOX_ATTR,
} from './constants';
import {
  boundsOverlap,
  clipPolygonToConvex,
  clipPolygonToHalfPlane,
  dedupePolygon,
  edgeKey,
  ensureCounterClockwise,
  largestInscribedCircle,
  mergePolygonPieces,
  polygonArea,
  polygonBoundingBox,
  polygonCentroid,
  pointInPolygon,
  roundCoordinate,
  roundPoint,
  simplifyPolygon,
  type HeartBounds,
  type HeartPoint,
  type HeartPolygon,
  type InscribedCircle,
} from './geometry';
import { createSeededRandom, normalizeHeartSeed, type HeartSeed } from './prng';

export type HeartCell = {
  index: number;
  site: HeartPoint;
  /** Largest polygon ring of the cell. */
  polygon: HeartPolygon;
  /** All rings (a cell can be split by the concave notch of the heart). */
  parts: HeartPolygon[];
  anchor: InscribedCircle;
  area: number;
  neighbors: number[];
};

export type HeartAdjacencyEdge = {
  a: number;
  b: number;
  length: number;
};

export type HeartLayoutMetrics = {
  fragmentCount: number;
  iterations: number;
  contourArea: number;
  cellAreaMin: number;
  cellAreaMax: number;
  cellAreaMean: number;
  cellAreaTotal: number;
  areaRatio: number;
  adjacencyEdgeCount: number;
};

export type HeartLayout = {
  layout_version: typeof HEART_LAYOUT_VERSION;
  layoutVersion: typeof HEART_LAYOUT_VERSION;
  layout_version_number: typeof HEART_LAYOUT_VERSION_NUMBER;
  version: typeof HEART_LAYOUT_VERSION_NUMBER;
  seed: string;
  fragment_total: typeof HEART_FRAGMENT_TOTAL;
  fragmentTotal: typeof HEART_FRAGMENT_TOTAL;
  viewBox: typeof HEART_VIEWBOX_ATTR;
  view_box: typeof HEART_VIEWBOX;
  contour_path: string;
  contour: HeartPolygon;
  cells: HeartCell[];
  adjacency: number[][];
  edges: HeartAdjacencyEdge[];
  metrics: HeartLayoutMetrics;
};

export type HeartLayoutOptions = {
  seed: HeartSeed;
  /** Defaults to the specification's 40 Lloyd iterations. */
  iterations?: number;
  contourSamples?: number;
  simplifyTolerance?: number;
};

type Triangle = {
  polygon: HeartPolygon;
  bounds: HeartBounds;
  area: number;
};

type RawCell = {
  site: HeartPoint;
  pieces: HeartPolygon[];
  rings: HeartPolygon[];
  area: number;
  centroid: HeartPoint;
};

const HEART_BOUNDS: HeartBounds = {
  minX: HEART_VIEWBOX.minX,
  minY: HEART_VIEWBOX.minY,
  maxX: HEART_VIEWBOX.minX + HEART_VIEWBOX.width,
  maxY: HEART_VIEWBOX.minY + HEART_VIEWBOX.height,
  width: HEART_VIEWBOX.width,
  height: HEART_VIEWBOX.height,
};

function cubicPoint(
  segment: readonly [HeartPoint, HeartPoint, HeartPoint, HeartPoint],
  t: number
): HeartPoint {
  const [start, control1, control2, end] = segment;
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;

  return {
    x: mt2 * mt * start.x + 3 * mt2 * t * control1.x + 3 * mt * t2 * control2.x + t2 * t * end.x,
    y: mt2 * mt * start.y + 3 * mt2 * t * control1.y + 3 * mt * t2 * control2.y + t2 * t * end.y,
  };
}

/** Sample HEART_CONTOUR_PATH as a closed counter-clockwise polygon. */
export function buildHeartContour(samples = HEART_CONTOUR_SAMPLES): HeartPolygon {
  const count = Math.max(24, Math.floor(samples));
  const segmentCount = HEART_CONTOUR_SEGMENTS.length;
  const points: HeartPolygon = [];

  for (let index = 0; index < count; index += 1) {
    const u = (index / count) * segmentCount;
    const segmentIndex = Math.min(segmentCount - 1, Math.floor(u));
    const t = u - segmentIndex;
    points.push(cubicPoint(HEART_CONTOUR_SEGMENTS[segmentIndex], t));
  }

  return ensureCounterClockwise(points);
}

function buildHeartTriangles(contour: HeartPolygon): Triangle[] {
  const interior = { x: HEART_INTERIOR_POINT.x, y: HEART_INTERIOR_POINT.y };
  const triangles: Triangle[] = [];

  for (let index = 0; index < contour.length; index += 1) {
    const polygon = ensureCounterClockwise([
      interior,
      contour[index],
      contour[(index + 1) % contour.length],
    ]);
    const area = polygonArea(polygon);

    if (area > 1e-8) {
      triangles.push({ polygon, bounds: polygonBoundingBox(polygon), area });
    }
  }

  return triangles;
}

function createInitialSites(seed: string, count: number, contour: HeartPolygon): HeartPoint[] {
  const rng = createSeededRandom(`${seed}::sites::${count}`);
  const columns = 40;
  const rows = 40;
  const candidates: HeartPoint[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = ((column + 0.2 + rng.next() * 0.6) / columns) * HEART_VIEWBOX.width;
      const y = ((row + 0.2 + rng.next() * 0.6) / rows) * HEART_VIEWBOX.height;
      const point = { x, y };

      if (pointInPolygon(point, contour)) candidates.push(point);
    }
  }

  if (candidates.length === 0) {
    candidates.push({ x: HEART_INTERIOR_POINT.x, y: HEART_INTERIOR_POINT.y });
  }

  const sites: HeartPoint[] = [candidates[rng.int(candidates.length)]];
  const nearestDistanceSquared = candidates.map(() => Infinity);

  function updateNearest(site: HeartPoint): void {
    for (let index = 0; index < candidates.length; index += 1) {
      const dx = candidates[index].x - site.x;
      const dy = candidates[index].y - site.y;
      const distanceSquared = dx * dx + dy * dy;

      if (distanceSquared < nearestDistanceSquared[index]) {
        nearestDistanceSquared[index] = distanceSquared;
      }
    }
  }

  updateNearest(sites[0]);

  // Farthest-point sampling gives an even initial cover and avoids two sites
  // collapsing into the narrow top notch before Lloyd relaxation starts.
  while (sites.length < count) {
    let bestIndex = 0;
    let bestDistance = -1;

    for (let index = 0; index < candidates.length; index += 1) {
      if (nearestDistanceSquared[index] > bestDistance) {
        bestDistance = nearestDistanceSquared[index];
        bestIndex = index;
      }
    }

    const site = candidates[bestIndex];
    sites.push(site);
    updateNearest(site);
  }

  return sites;
}

function createVoronoiCell(
  siteIndex: number,
  sites: readonly HeartPoint[],
  bounds: HeartBounds
): HeartPolygon {
  const site = sites[siteIndex];
  let polygon: HeartPolygon = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
  for (let index = 0; index < sites.length; index += 1) {
    if (index === siteIndex) continue;
    const other = sites[index];
    const nx = 2 * (other.x - site.x);
    const ny = 2 * (other.y - site.y);
    const c = other.x * other.x + other.y * other.y - site.x * site.x - site.y * site.y;

    polygon = clipPolygonToHalfPlane(polygon, nx, ny, c);

    if (polygon.length < 3) return [];
  }

  return ensureCounterClockwise(polygon);
}

function intersectCellWithHeart(
  cell: HeartPolygon,
  triangles: readonly Triangle[]
): HeartPolygon[] {
  if (cell.length < 3) return [];

  const cellBounds = polygonBoundingBox(cell);
  const pieces: HeartPolygon[] = [];

  for (const triangle of triangles) {
    if (!boundsOverlap(cellBounds, triangle.bounds)) continue;
    const piece = clipPolygonToConvex(cell, triangle.polygon, false);

    if (piece.length >= 3 && polygonArea(piece) > 1e-8) {
      pieces.push(piece);
    }
  }

  return pieces;
}

function measurePieces(pieces: readonly HeartPolygon[]): {
  area: number;
  centroid: HeartPoint;
} {
  let area = 0;
  let x = 0;
  let y = 0;

  for (const piece of pieces) {
    const pieceArea = polygonArea(piece);

    if (pieceArea <= 1e-9) continue;

    const centroid = polygonCentroid(piece);
    area += pieceArea;
    x += centroid.x * pieceArea;
    y += centroid.y * pieceArea;
  }

  if (area <= 1e-9) {
    return { area: 0, centroid: { x: 0, y: 0 } };
  }

  return { area, centroid: { x: x / area, y: y / area } };
}

function computeRawCells(
  sites: readonly HeartPoint[],
  triangles: readonly Triangle[],
  merge: boolean
): RawCell[] {
  return sites.map((site, siteIndex) => {
    const convexCell = createVoronoiCell(siteIndex, sites, HEART_BOUNDS);
    const pieces = intersectCellWithHeart(convexCell, triangles);
    const rings = merge ? mergePolygonPieces(pieces) : pieces;
    const measurement = measurePieces(pieces.length > 0 ? pieces : rings);

    return {
      site: { x: site.x, y: site.y },
      pieces,
      rings,
      area: measurement.area,
      centroid: measurement.centroid,
    };
  });
}

/**
 * Compute the final ring geometry for one cell. The raw ring is kept for
 * adjacency because simplification can move shared vertices independently.
 */
function finaliseCellRings(rawRings: readonly HeartPolygon[], tolerance: number): HeartPolygon[] {
  const rings = rawRings
    .map((ring) => simplifyPolygon(ring, tolerance))
    .map((ring) =>
      dedupePolygon(ring.map((point) => roundPoint(point, HEART_COORDINATE_PRECISION)))
    )
    .filter((ring) => ring.length >= 3 && polygonArea(ring) > 1e-5);

  return rings.sort((left, right) => polygonArea(right) - polygonArea(left));
}

function buildAdjacency(
  rawRings: readonly HeartPolygon[][],
  sites: readonly HeartPoint[]
): { adjacency: number[][]; edges: HeartAdjacencyEdge[] } {
  const neighbours = sites.map(() => new Set<number>());
  const edgeMap = new Map<
    string,
    { cells: Set<number>; length: number; a: HeartPoint; b: HeartPoint }
  >();

  rawRings.forEach((rings, cellIndex) => {
    for (const ring of rings) {
      for (let index = 0; index < ring.length; index += 1) {
        const a = ring[index];
        const b = ring[(index + 1) % ring.length];
        const key = edgeKey(a, b);
        const length = Math.hypot(b.x - a.x, b.y - a.y);

        if (length <= 1e-5) continue;

        const existing = edgeMap.get(key);

        if (existing) {
          existing.cells.add(cellIndex);
          existing.length = Math.max(existing.length, length);
        } else {
          edgeMap.set(key, {
            cells: new Set([cellIndex]),
            length,
            a,
            b,
          });
        }
      }
    }
  });

  const edgesByPair = new Map<string, HeartAdjacencyEdge>();

  for (const entry of edgeMap.values()) {
    if (entry.cells.size < 2) continue;
    const cells = Array.from(entry.cells).sort((left, right) => left - right);

    for (let first = 0; first < cells.length; first += 1) {
      for (let second = first + 1; second < cells.length; second += 1) {
        const a = cells[first];
        const b = cells[second];
        neighbours[a].add(b);
        neighbours[b].add(a);

        const pairKey = `${a}:${b}`;
        const existing = edgesByPair.get(pairKey);

        if (existing) {
          existing.length = roundCoordinate(existing.length + entry.length);
        } else {
          edgesByPair.set(pairKey, {
            a,
            b,
            length: roundCoordinate(entry.length),
          });
        }
      }
    }
  }

  // Exact shared-edge matching is normally sufficient. This deterministic
  // fallback only protects degenerate tiny cells from appearing isolated.
  neighbours.forEach((set, index) => {
    if (set.size > 0) return;
    let nearest = -1;
    let nearestDistance = Infinity;

    for (let other = 0; other < sites.length; other += 1) {
      if (other === index) continue;
      const dx = sites[other].x - sites[index].x;
      const dy = sites[other].y - sites[index].y;
      const distance = dx * dx + dy * dy;

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = other;
      }
    }

    if (nearest !== -1) {
      set.add(nearest);
      neighbours[nearest].add(index);
      const a = Math.min(index, nearest);
      const b = Math.max(index, nearest);
      edgesByPair.set(`${a}:${b}`, { a, b, length: 0 });
    }
  });

  return {
    adjacency: neighbours.map((set) => Array.from(set).sort((left, right) => left - right)),
    edges: Array.from(edgesByPair.values()).sort(
      (left, right) => left.a - right.a || left.b - right.b
    ),
  };
}

type ResolvedHeartLayoutOptions = {
  seed: string;
  iterations: number;
  contourSamples: number;
  simplifyTolerance: number;
};

function resolveOptions(
  input: HeartLayoutOptions | HeartSeed,
  overrides?: Omit<HeartLayoutOptions, 'seed'>
): ResolvedHeartLayoutOptions {
  const fromObject =
    typeof input === 'object' && input !== null && 'seed' in input
      ? (input as HeartLayoutOptions)
      : ({ seed: input as HeartSeed, ...(overrides ?? {}) } as HeartLayoutOptions);

  return {
    seed: normalizeHeartSeed(fromObject.seed),
    iterations:
      fromObject.iterations === undefined
        ? HEART_LLOYD_ITERATIONS
        : Math.max(0, Math.floor(fromObject.iterations)),
    contourSamples:
      fromObject.contourSamples === undefined
        ? HEART_CONTOUR_SAMPLES
        : Math.max(24, Math.floor(fromObject.contourSamples)),
    simplifyTolerance:
      fromObject.simplifyTolerance === undefined
        ? HEART_SIMPLIFY_TOLERANCE
        : Math.max(0, fromObject.simplifyTolerance),
  };
}

/**
 * Generate the deterministic layout of 100 Voronoï cells inside the heart.
 *
 * 1. Farthest-point sampling seeds the sites.
 * 2. Each site owns the intersection of its Voronoï cell with the heart.
 * 3. The site moves to the area-weighted cell centroid (Lloyd), 40 times.
 * 4. Final cells are simplified, anchors are computed as the largest
 *    inscribed circle, and shared edges become the adjacency graph.
 */
export function generateHeartLayout(
  input: HeartLayoutOptions | HeartSeed,
  overrides?: Omit<HeartLayoutOptions, 'seed'>
): HeartLayout {
  const options = resolveOptions(input, overrides);
  const contour = buildHeartContour(options.contourSamples);
  const triangles = buildHeartTriangles(contour);
  const sites = createInitialSites(options.seed, HEART_FRAGMENT_TOTAL, contour);

  for (let iteration = 0; iteration < options.iterations; iteration += 1) {
    const cells = computeRawCells(sites, triangles, false);

    cells.forEach((cell, index) => {
      if (
        cell.area > 1e-9 &&
        Number.isFinite(cell.centroid.x) &&
        Number.isFinite(cell.centroid.y)
      ) {
        sites[index] = { x: cell.centroid.x, y: cell.centroid.y };
      }
    });
  }

  const rawCells = computeRawCells(sites, triangles, true);
  const sourceRings = rawCells.map((cell) => {
    const rings = cell.rings.length > 0 ? cell.rings : cell.pieces;
    return rings.length > 0 ? rings : [];
  });
  const adjacencyResult = buildAdjacency(sourceRings, sites);
  const cells: HeartCell[] = rawCells.map((cell, index) => {
    const parts = finaliseCellRings(sourceRings[index], options.simplifyTolerance);
    const fallbackSite = roundPoint(cell.site, HEART_COORDINATE_PRECISION);

    if (parts.length === 0) {
      // Defensive only: all 100 cells are non-empty for the supported contour.
      const size = 0.05;
      parts.push([
        { x: fallbackSite.x - size, y: fallbackSite.y - size },
        { x: fallbackSite.x + size, y: fallbackSite.y - size },
        { x: fallbackSite.x, y: fallbackSite.y + size },
      ]);
    }

    const polygon = parts[0];
    const anchor = largestInscribedCircle(polygon, 0.01);
    const area = parts.reduce((sum, ring) => sum + polygonArea(ring), 0);

    return {
      index,
      site: fallbackSite,
      polygon,
      parts,
      anchor: {
        x: roundCoordinate(anchor.x, HEART_COORDINATE_PRECISION),
        y: roundCoordinate(anchor.y, HEART_COORDINATE_PRECISION),
        radius: roundCoordinate(Math.max(0, anchor.radius), HEART_COORDINATE_PRECISION),
      },
      area: roundCoordinate(area, 4),
      neighbors: adjacencyResult.adjacency[index],
    };
  });

  const areas = cells.map((cell) => cell.area);
  const cellAreaMin = Math.min(...areas);
  const cellAreaMax = Math.max(...areas);
  const cellAreaTotal = areas.reduce((sum, area) => sum + area, 0);
  const contourArea = polygonArea(contour);
  const roundedContour = contour.map((point) => roundPoint(point, HEART_COORDINATE_PRECISION));

  return {
    layout_version: HEART_LAYOUT_VERSION,
    layoutVersion: HEART_LAYOUT_VERSION,
    layout_version_number: HEART_LAYOUT_VERSION_NUMBER,
    version: HEART_LAYOUT_VERSION_NUMBER,
    seed: options.seed,
    fragment_total: HEART_FRAGMENT_TOTAL,
    fragmentTotal: HEART_FRAGMENT_TOTAL,
    viewBox: HEART_VIEWBOX_ATTR,
    view_box: HEART_VIEWBOX,
    contour_path: HEART_CONTOUR_PATH,
    contour: roundedContour,
    cells,
    adjacency: adjacencyResult.adjacency,
    edges: adjacencyResult.edges,
    metrics: {
      fragmentCount: cells.length,
      iterations: options.iterations,
      contourArea: roundCoordinate(contourArea, 4),
      cellAreaMin: roundCoordinate(cellAreaMin, 4),
      cellAreaMax: roundCoordinate(cellAreaMax, 4),
      cellAreaMean: roundCoordinate(cellAreaTotal / Math.max(1, cells.length), 4),
      cellAreaTotal: roundCoordinate(cellAreaTotal, 4),
      areaRatio: roundCoordinate(cellAreaMax / Math.max(1e-9, cellAreaMin), 4),
      adjacencyEdgeCount: adjacencyResult.edges.length,
    },
  };
}

export const layoutHeart = generateHeartLayout;
export const buildHeartLayout = generateHeartLayout;
