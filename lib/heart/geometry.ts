/**
 * Small, dependency-free computational geometry helpers used by the heart
 * layout. All functions are deterministic; there is no randomness here.
 */

export type HeartPoint = { x: number; y: number };
export type HeartPolygon = HeartPoint[];
export type HeartBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

const EPSILON = 1e-9;

export function roundCoordinate(value: number, precision = 3): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** Math.max(0, Math.min(8, Math.floor(precision)));

  return Math.round(value * factor) / factor;
}

export function roundPoint(point: HeartPoint, precision = 3): HeartPoint {
  return {
    x: roundCoordinate(point.x, precision),
    y: roundCoordinate(point.y, precision),
  };
}

export function clonePolygon(polygon: readonly HeartPoint[]): HeartPolygon {
  return polygon.map((point) => ({ x: point.x, y: point.y }));
}

export function samePoint(a: HeartPoint, b: HeartPoint, epsilon = 1e-7): boolean {
  return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon;
}

/** Remove consecutive duplicates and an explicit closing point. */
export function dedupePolygon(polygon: readonly HeartPoint[]): HeartPolygon {
  const result: HeartPolygon = [];

  for (const point of polygon) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const previous = result[result.length - 1];

    if (!previous || !samePoint(previous, point)) {
      result.push({ x: point.x, y: point.y });
    }
  }

  if (result.length > 1 && samePoint(result[0], result[result.length - 1])) {
    result.pop();
  }

  return result;
}

export function signedPolygonArea(polygon: readonly HeartPoint[]): number {
  if (polygon.length < 3) return 0;
  let area = 0;

  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index, index += 1
  ) {
    area += polygon[previous].x * polygon[index].y - polygon[index].x * polygon[previous].y;
  }

  return area / 2;
}

export function polygonArea(polygon: readonly HeartPoint[]): number {
  return Math.abs(signedPolygonArea(polygon));
}

export function ensureCounterClockwise(polygon: readonly HeartPoint[]): HeartPolygon {
  const copy = dedupePolygon(polygon);

  return signedPolygonArea(copy) < 0 ? copy.reverse() : copy;
}

export function polygonCentroid(polygon: readonly HeartPoint[]): HeartPoint {
  if (polygon.length === 0) return { x: 0, y: 0 };
  if (polygon.length < 3) {
    const sum = polygon.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), {
      x: 0,
      y: 0,
    });

    return { x: sum.x / polygon.length, y: sum.y / polygon.length };
  }

  let areaFactor = 0;
  let x = 0;
  let y = 0;

  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index, index += 1
  ) {
    const current = polygon[index];
    const prior = polygon[previous];
    const factor = prior.x * current.y - current.x * prior.y;
    areaFactor += factor;
    x += (prior.x + current.x) * factor;
    y += (prior.y + current.y) * factor;
  }

  if (Math.abs(areaFactor) <= EPSILON) {
    const fallback = polygon.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), {
      x: 0,
      y: 0,
    });

    return { x: fallback.x / polygon.length, y: fallback.y / polygon.length };
  }

  const area = areaFactor / 2;

  return { x: x / (6 * area), y: y / (6 * area) };
}

export function polygonBoundingBox(polygon: readonly HeartPoint[]): HeartBounds {
  if (polygon.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const point of polygon) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  }

  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function boundsOverlap(a: HeartBounds, b: HeartBounds, epsilon = 1e-9): boolean {
  return !(
    a.maxX < b.minX - epsilon ||
    a.minX > b.maxX + epsilon ||
    a.maxY < b.minY - epsilon ||
    a.minY > b.maxY + epsilon
  );
}

export function pointInPolygon(point: HeartPoint, polygon: readonly HeartPoint[]): boolean {
  let inside = false;

  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index, index += 1
  ) {
    const current = polygon[index];
    const prior = polygon[previous];

    if (current.y > point.y !== prior.y > point.y) {
      const denominator = prior.y - current.y;
      if (Math.abs(denominator) <= EPSILON) continue;
      const crossX = ((prior.x - current.x) * (point.y - current.y)) / denominator + current.x;

      if (point.x < crossX) inside = !inside;
    }
  }

  return inside;
}

export function distancePointToSegment(
  point: HeartPoint,
  start: HeartPoint,
  end: HeartPoint
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared <= EPSILON) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  let t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));

  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

/** Positive inside the polygon, negative outside, zero on the boundary. */
export function signedDistanceToPolygon(point: HeartPoint, polygon: readonly HeartPoint[]): number {
  if (polygon.length < 2) return -Infinity;

  let distance = Infinity;

  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index, index += 1
  ) {
    distance = Math.min(distance, distancePointToSegment(point, polygon[previous], polygon[index]));
  }

  return pointInPolygon(point, polygon) ? distance : -distance;
}

/** Keep the half-plane `nx * x + ny * y <= c`. */
export function clipPolygonToHalfPlane(
  polygon: readonly HeartPoint[],
  nx: number,
  ny: number,
  c: number
): HeartPolygon {
  if (polygon.length === 0) return [];

  const output: HeartPolygon = [];
  let previous = polygon[polygon.length - 1];
  let previousValue = nx * previous.x + ny * previous.y - c;
  let previousInside = previousValue <= EPSILON;

  for (const current of polygon) {
    const currentValue = nx * current.x + ny * current.y - c;
    const currentInside = currentValue <= EPSILON;

    if (currentInside) {
      if (!previousInside) {
        output.push(segmentIntersection(previous, current, previousValue, currentValue));
      }
      output.push({ x: current.x, y: current.y });
    } else if (previousInside) {
      output.push(segmentIntersection(previous, current, previousValue, currentValue));
    }

    previous = current;
    previousValue = currentValue;
    previousInside = currentInside;
  }

  return output;
}

function segmentIntersection(
  start: HeartPoint,
  end: HeartPoint,
  startValue: number,
  endValue: number
): HeartPoint {
  const denominator = startValue - endValue;
  const t = Math.abs(denominator) <= EPSILON ? 0 : startValue / denominator;

  return {
    x: start.x + t * (end.x - start.x),
    y: start.y + t * (end.y - start.y),
  };
}

function lineIntersection(
  a1: HeartPoint,
  a2: HeartPoint,
  b1: HeartPoint,
  b2: HeartPoint
): HeartPoint {
  const rx = a2.x - a1.x;
  const ry = a2.y - a1.y;
  const sx = b2.x - b1.x;
  const sy = b2.y - b1.y;
  const denominator = rx * sy - ry * sx;

  if (Math.abs(denominator) <= EPSILON) return { x: a1.x, y: a1.y };

  const t = ((b1.x - a1.x) * sy - (b1.y - a1.y) * sx) / denominator;

  return { x: a1.x + t * rx, y: a1.y + t * ry };
}

/**
 * Sutherland-Hodgman clipping. The clip polygon must be convex and
 * counter-clockwise; the subject may be convex (Voronoï cells are).
 */
export function clipPolygonToConvex(
  subject: readonly HeartPoint[],
  clip: readonly HeartPoint[],
  clean = true
): HeartPolygon {
  let output = clean ? dedupePolygon(subject) : subject.slice();

  for (let index = 0; index < clip.length && output.length > 0; index += 1) {
    const start = clip[index];
    const end = clip[(index + 1) % clip.length];
    const edgeX = end.x - start.x;
    const edgeY = end.y - start.y;
    const input = output;
    output = [];

    let previous = input[input.length - 1];
    let previousInside =
      edgeX * (previous.y - start.y) - edgeY * (previous.x - start.x) >= -EPSILON;

    for (const current of input) {
      const currentInside =
        edgeX * (current.y - start.y) - edgeY * (current.x - start.x) >= -EPSILON;

      if (currentInside) {
        if (!previousInside) output.push(lineIntersection(previous, current, start, end));
        output.push({ x: current.x, y: current.y });
      } else if (previousInside) {
        output.push(lineIntersection(previous, current, start, end));
      }

      previous = current;
      previousInside = currentInside;
    }
  }

  const cleaned = clean ? dedupePolygon(output) : output;

  return cleaned.length >= 3 ? cleaned : [];
}

function squaredSegmentDistance(point: HeartPoint, start: HeartPoint, end: HeartPoint): number {
  const distance = distancePointToSegment(point, start, end);

  return distance * distance;
}

function simplifyChain(points: readonly HeartPoint[], toleranceSquared: number): HeartPolygon {
  if (points.length <= 2) return points.map((point) => ({ ...point }));

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [first, last] = stack.pop() as [number, number];
    let farthest = -1;
    let farthestDistance = toleranceSquared;

    for (let index = first + 1; index < last; index += 1) {
      const distance = squaredSegmentDistance(points[index], points[first], points[last]);
      if (distance > farthestDistance) {
        farthest = index;
        farthestDistance = distance;
      }
    }

    if (farthest !== -1) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }

  const result: HeartPolygon = [];

  for (let index = 0; index < points.length; index += 1) {
    if (keep[index]) result.push({ ...points[index] });
  }

  return result;
}

/** Closed-ring Douglas-Peucker simplification. */
export function simplifyPolygon(polygon: readonly HeartPoint[], tolerance: number): HeartPolygon {
  const ring = dedupePolygon(polygon);

  if (ring.length <= 4 || tolerance <= 0) return ring;

  let pivot = 0;
  let pivotDistance = -1;

  for (let index = 1; index < ring.length; index += 1) {
    const distance = Math.hypot(ring[index].x - ring[0].x, ring[index].y - ring[0].y);
    if (distance > pivotDistance) {
      pivot = index;
      pivotDistance = distance;
    }
  }

  if (pivot === 0) return ring;

  const toleranceSquared = tolerance * tolerance;
  const firstChain = simplifyChain(ring.slice(0, pivot + 1), toleranceSquared);
  const secondChain = simplifyChain(
    ring.slice(pivot).concat([{ x: ring[0].x, y: ring[0].y }]),
    toleranceSquared
  );
  const combined = firstChain.concat(secondChain.slice(1, -1));

  return combined.length >= 3 ? dedupePolygon(combined) : ring;
}

export function polygonPerimeter(polygon: readonly HeartPoint[]): number {
  let perimeter = 0;

  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index, index += 1
  ) {
    perimeter += Math.hypot(
      polygon[index].x - polygon[previous].x,
      polygon[index].y - polygon[previous].y
    );
  }

  return perimeter;
}

export type InscribedCircle = { x: number; y: number; radius: number };

type LabelCell = {
  x: number;
  y: number;
  size: number;
  distance: number;
  max: number;
};

class MaxHeap {
  private readonly values: LabelCell[] = [];

  get size(): number {
    return this.values.length;
  }

  push(cell: LabelCell): void {
    this.values.push(cell);
    let index = this.values.length - 1;

    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.values[parent].max >= this.values[index].max) break;
      [this.values[parent], this.values[index]] = [this.values[index], this.values[parent]];
      index = parent;
    }
  }

  pop(): LabelCell | null {
    if (this.values.length === 0) return null;
    const first = this.values[0];
    const last = this.values.pop() as LabelCell;

    if (this.values.length > 0) {
      this.values[0] = last;
      let index = 0;

      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let largest = index;

        if (left < this.values.length && this.values[left].max > this.values[largest].max) {
          largest = left;
        }
        if (right < this.values.length && this.values[right].max > this.values[largest].max) {
          largest = right;
        }
        if (largest === index) break;
        [this.values[index], this.values[largest]] = [this.values[largest], this.values[index]];
        index = largest;
      }
    }

    return first;
  }
}

/**
 * Largest inscribed circle (pole of inaccessibility) of a simple ring.
 *
 * This is the Mapbox polylabel algorithm with a deterministic heap and an
 * iteration guard. The returned radius is the distance from the anchor to the
 * nearest polygon edge.
 */
export function largestInscribedCircle(
  polygon: readonly HeartPoint[],
  precision = 0.01
): InscribedCircle {
  const ring = dedupePolygon(polygon);

  if (ring.length < 3) {
    const point = ring[0] ?? { x: 0, y: 0 };
    return { x: point.x, y: point.y, radius: 0 };
  }

  const bounds = polygonBoundingBox(ring);
  const cellSize = Math.min(bounds.width, bounds.height);

  if (cellSize <= EPSILON) {
    return { x: bounds.minX, y: bounds.minY, radius: 0 };
  }

  const heap = new MaxHeap();
  const half = cellSize / 2;
  let best: LabelCell = { x: 0, y: 0, size: 0, distance: -Infinity, max: 0 };

  function evaluate(x: number, y: number, size: number): LabelCell {
    const distance = signedDistanceToPolygon({ x, y }, ring);

    return { x, y, size, distance, max: distance + size * Math.SQRT2 * 0.5 };
  }

  for (let x = bounds.minX; x < bounds.maxX; x += cellSize) {
    for (let y = bounds.minY; y < bounds.maxY; y += cellSize) {
      const cell = evaluate(x + half, y + half, half);
      if (cell.distance > best.distance) best = cell;
      heap.push(cell);
    }
  }

  if (best.distance === -Infinity) {
    best = {
      x: bounds.minX + bounds.width / 2,
      y: bounds.minY + bounds.height / 2,
      size: 0,
      distance: 0,
      max: 0,
    };
  }

  let iterations = 0;

  while (heap.size > 0 && iterations < 10000) {
    iterations += 1;
    const cell = heap.pop() as LabelCell;

    if (cell.distance > best.distance) best = cell;
    if (cell.max - best.distance <= precision) continue;

    const newSize = cell.size / 2;

    for (const [dx, dy] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ] as const) {
      const candidate = evaluate(cell.x + dx * newSize, cell.y + dy * newSize, newSize);
      if (candidate.distance > best.distance) best = candidate;
      if (candidate.max - best.distance > precision) heap.push(candidate);
    }
  }

  return {
    x: best.x,
    y: best.y,
    radius: Math.max(0, best.distance),
  };
}

/** Quantised edge key used to stitch clipped pieces and build adjacency. */
export function edgeKey(a: HeartPoint, b: HeartPoint, factor = 1e6): string {
  const ax = Math.round(a.x * factor);
  const ay = Math.round(a.y * factor);
  const bx = Math.round(b.x * factor);
  const by = Math.round(b.y * factor);

  return ax < bx || (ax === bx && ay <= by) ? `${ax},${ay}>${bx},${by}` : `${bx},${by}>${ax},${ay}`;
}

export function pointKey(point: HeartPoint, factor = 1e6): string {
  return `${Math.round(point.x * factor)},${Math.round(point.y * factor)}`;
}

/** Merge a set of non-overlapping polygons that share exact boundary edges. */
export function mergePolygonPieces(pieces: readonly HeartPolygon[]): HeartPolygon[] {
  const directed = new Map<string, { a: HeartPoint; b: HeartPoint; start: string; end: string }>();

  for (const piece of pieces) {
    const polygon = ensureCounterClockwise(piece);

    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index];
      const b = polygon[(index + 1) % polygon.length];
      const start = pointKey(a);
      const end = pointKey(b);

      if (start === end) continue;

      const forward = `${start}>${end}`;
      const reverse = `${end}>${start}`;

      if (directed.has(reverse)) {
        directed.delete(reverse);
      } else {
        directed.set(forward, { a, b, start, end });
      }
    }
  }

  const byStart = new Map<
    string,
    Array<{ a: HeartPoint; b: HeartPoint; start: string; end: string }>
  >();

  for (const edge of directed.values()) {
    const list = byStart.get(edge.start);
    if (list) list.push(edge);
    else byStart.set(edge.start, [edge]);
  }

  const used = new Set<string>();
  const rings: HeartPolygon[] = [];

  for (const [key, edge] of directed) {
    if (used.has(key)) continue;

    const ring: HeartPolygon = [];
    let current: { a: HeartPoint; b: HeartPoint; start: string; end: string } | undefined = edge;
    let guard = 0;

    while (current && !used.has(`${current.start}>${current.end}`) && guard < directed.size + 1) {
      used.add(`${current.start}>${current.end}`);
      ring.push({ x: current.a.x, y: current.a.y });
      const candidates: Array<{
        a: HeartPoint;
        b: HeartPoint;
        start: string;
        end: string;
      }> = byStart.get(current.end) ?? [];
      current = candidates.find((candidate) => !used.has(`${candidate.start}>${candidate.end}`));
      guard += 1;
    }

    if (ring.length >= 3 && Math.abs(signedPolygonArea(ring)) > EPSILON) {
      rings.push(ensureCounterClockwise(ring));
    }
  }

  return rings;
}
