import { HEART_PATTERN_STROKES, HEART_PALETTE, HEART_STYLES } from './palette';
import { createSeededRandom, normalizeHeartSeed, type HeartSeed } from './prng';
import { roundCoordinate, type HeartPoint } from './geometry';

export const HEART_PATTERN_FAMILIES = [
  'snowflake',
  'branch-lsystem',
  'rosette',
  'koch-star',
] as const;

export type HeartPatternFamily = (typeof HEART_PATTERN_FAMILIES)[number];

export type HeartPatternAnchor = HeartPoint & {
  /** Radius of the largest inscribed circle of the owning cell. */
  radius: number;
};

export type HeartPatternPath = {
  d: string;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  fillOpacity?: number;
};

export type HeartPatternVariation = {
  variant: number;
  arms?: number;
  depth?: number;
  branches?: number;
  petals?: number;
  points?: number;
  iterations?: number;
  angle?: number;
};

export type HeartPattern = {
  family: HeartPatternFamily;
  variant: number;
  seed: string;
  index: number;
  anchor: HeartPatternAnchor;
  variation: HeartPatternVariation;
  style: {
    stroke: string;
    secondaryStroke: string;
    strokeWidth: number;
    strokeOpacity: number;
    linecap: 'round';
    linejoin: 'round';
  };
  paths: HeartPatternPath[];
  /** The renderer clips every path group with the owning cell clip path. */
  clip: 'cell';
};

const TAU = Math.PI * 2;

function formatNumber(value: number): string {
  const rounded = roundCoordinate(value, 2);

  if (Object.is(rounded, -0) || Math.abs(rounded) < 0.0005) return '0';

  return String(rounded);
}

function pointAt(center: HeartPoint, angle: number, distance: number): HeartPoint {
  return {
    x: center.x + Math.cos(angle) * distance,
    y: center.y + Math.sin(angle) * distance,
  };
}

function linePath(points: readonly HeartPoint[], close = false): string {
  if (points.length === 0) return '';

  const commands = points.map((point, index) => {
    const command = index === 0 ? 'M' : 'L';
    return `${command}${formatNumber(point.x)} ${formatNumber(point.y)}`;
  });

  return `${commands.join(' ')}${close ? ' Z' : ''}`;
}

function circlePath(center: HeartPoint, radius: number): string {
  const r = Math.max(0.001, radius);
  const left = `${formatNumber(center.x - r)} ${formatNumber(center.y)}`;
  const right = `${formatNumber(center.x + r)} ${formatNumber(center.y)}`;
  const arc = `${formatNumber(r)} ${formatNumber(r)} 0 1 0`;

  return `M${left} A${arc} ${right} A${arc} ${left} Z`;
}

function safeRadius(anchor: HeartPatternAnchor): number {
  if (!Number.isFinite(anchor.radius) || anchor.radius <= 0) return 1;

  return Math.max(0.5, anchor.radius);
}

function createSnowflake(
  rng: ReturnType<typeof createSeededRandom>,
  anchor: HeartPatternAnchor,
  variant: number,
  accent: string,
  secondary: string
): { paths: HeartPatternPath[]; variation: HeartPatternVariation } {
  const radius = safeRadius(anchor);
  const armOptions = variant === 0 ? [6, 6, 7] : variant === 1 ? [5, 8, 9] : [6, 7, 10];
  const arms = armOptions[rng.int(armOptions.length)];
  const depth = 1 + variant;
  const branchAngle = 0.5 + variant * 0.08 + rng.float(-0.04, 0.04);
  const startAngle = rng.float(0, TAU);
  const segments: string[] = [];

  for (let arm = 0; arm < arms; arm += 1) {
    const angle = startAngle + (arm / arms) * TAU;
    const tip = pointAt(anchor, angle, radius * 0.92);
    segments.push(
      `M${formatNumber(anchor.x)} ${formatNumber(anchor.y)}L${formatNumber(tip.x)} ${formatNumber(tip.y)}`
    );

    for (let level = 0; level < depth + 1; level += 1) {
      const along = radius * (0.28 + level * 0.18);
      const base = pointAt(anchor, angle, along);
      const length = radius * (0.26 - level * 0.025) * rng.float(0.8, 1.15);

      for (const sign of [-1, 1] as const) {
        const branch = pointAt(base, angle + sign * branchAngle, length);
        segments.push(
          `M${formatNumber(base.x)} ${formatNumber(base.y)}L${formatNumber(branch.x)} ${formatNumber(branch.y)}`
        );
      }
    }

    if (variant === 2) {
      const forkBase = pointAt(anchor, angle, radius * 0.72);
      for (const sign of [-1, 1] as const) {
        const fork = pointAt(forkBase, angle + sign * 0.22, radius * 0.18);
        segments.push(
          `M${formatNumber(forkBase.x)} ${formatNumber(forkBase.y)}L${formatNumber(fork.x)} ${formatNumber(fork.y)}`
        );
      }
    }
  }

  const paths: HeartPatternPath[] = [
    {
      d: segments.join(' '),
      stroke: accent,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth,
    },
    {
      d: circlePath(anchor, radius * 0.11),
      fill: secondary,
      stroke: 'none',
      fillOpacity: 0.72,
    },
  ];

  if (variant > 0) {
    paths.push({
      d: circlePath(anchor, radius * 0.48),
      stroke: secondary,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth * 0.7,
      strokeOpacity: 0.5,
    });
  }

  return {
    paths,
    variation: { variant, arms, depth, branches: depth + 1 },
  };
}

function expandLSystem(axiom: string, rule: string, iterations: number): string {
  let current = axiom;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    let next = '';

    for (const character of current) {
      next += character === 'F' ? rule : character;
    }

    current = next;
  }

  return current;
}

function turtlePath(
  commands: string,
  angleStep: number
): { segments: Array<[HeartPoint, HeartPoint]>; tips: HeartPoint[] } {
  const segments: Array<[HeartPoint, HeartPoint]> = [];
  const stack: Array<{ x: number; y: number; angle: number }> = [];
  let x = 0;
  let y = 0;
  let angle = -Math.PI / 2;

  for (const command of commands) {
    if (command === 'F') {
      const nextX = x + Math.cos(angle);
      const nextY = y + Math.sin(angle);
      segments.push([
        { x, y },
        { x: nextX, y: nextY },
      ]);
      x = nextX;
      y = nextY;
    } else if (command === '+') {
      angle += angleStep;
    } else if (command === '-') {
      angle -= angleStep;
    } else if (command === '[') {
      stack.push({ x, y, angle });
    } else if (command === ']') {
      const previous = stack.pop();
      if (previous) {
        x = previous.x;
        y = previous.y;
        angle = previous.angle;
      }
    }
  }

  const startKeys = new Set(
    segments.map(([start]) => `${Math.round(start.x * 1e6)},${Math.round(start.y * 1e6)}`)
  );
  const tips: HeartPoint[] = [];

  for (const [, end] of segments) {
    const key = `${Math.round(end.x * 1e6)},${Math.round(end.y * 1e6)}`;
    if (!startKeys.has(key)) tips.push(end);
  }

  return { segments, tips };
}
function createBranchLSystem(
  rng: ReturnType<typeof createSeededRandom>,
  anchor: HeartPatternAnchor,
  variant: number,
  accent: string,
  secondary: string
): { paths: HeartPatternPath[]; variation: HeartPatternVariation } {
  const radius = safeRadius(anchor);
  const rules = ['F[+F]F[-F]F', 'F[+F]F[-F][F]', 'FF+[+F-F-F]-[-F+F+F]'];
  const rule = rules[variant];
  const iterations = variant === 2 ? 2 : 3;
  const angleStep = (variant === 0 ? 25 : variant === 1 ? 30 : 22) * (Math.PI / 180);
  const commands = expandLSystem('F', rule, iterations);
  const { segments, tips } = turtlePath(commands, angleStep);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [start, end] of segments) {
    for (const point of [start, end]) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
  }

  const width = Math.max(1e-6, maxX - minX);
  const height = Math.max(1e-6, maxY - minY);
  const scale = (radius * 1.86) / Math.max(width, height);
  const offsetX = anchor.x - ((minX + maxX) / 2) * scale;
  const offsetY = anchor.y - ((minY + maxY) / 2) * scale;
  const transform = (point: HeartPoint): HeartPoint => ({
    x: offsetX + point.x * scale,
    y: offsetY + point.y * scale,
  });

  const branchSegments = segments.map(
    ([start, end]) => `${linePath([transform(start), transform(end)])}`
  );
  const paths: HeartPatternPath[] = [
    {
      d: branchSegments.join(' '),
      stroke: accent,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth,
    },
  ];

  if (variant !== 1) {
    const leafPaths = tips.slice(0, 18).map((tip) => {
      const transformed = transform(tip);
      return circlePath(transformed, Math.max(0.08, radius * 0.035));
    });

    if (leafPaths.length > 0) {
      paths.push({
        d: leafPaths.join(' '),
        fill: secondary,
        stroke: 'none',
        fillOpacity: 0.7,
      });
    }
  }

  return {
    paths,
    variation: { variant, iterations, angle: roundCoordinate(angleStep, 4) },
  };
}

function createRosette(
  rng: ReturnType<typeof createSeededRandom>,
  anchor: HeartPatternAnchor,
  variant: number,
  accent: string,
  secondary: string
): { paths: HeartPatternPath[]; variation: HeartPatternVariation } {
  const radius = safeRadius(anchor);
  const petalOptions = variant === 0 ? [6, 7, 8] : variant === 1 ? [5, 8, 10] : [7, 9, 12];
  const petals = petalOptions[rng.int(petalOptions.length)];
  const rotation = rng.float(0, TAU);
  const outer = radius * 0.92;
  const spread = 0.28 + variant * 0.04;
  const petalPaths: string[] = [];

  for (let petal = 0; petal < petals; petal += 1) {
    const angle = rotation + (petal / petals) * TAU;
    const tip = pointAt(anchor, angle, outer);
    const controlOne = pointAt(anchor, angle - spread, outer * 0.62);
    const controlTwo = pointAt(anchor, angle + spread, outer * 0.62);
    const start = `${formatNumber(anchor.x)} ${formatNumber(anchor.y)}`;
    const end = `${formatNumber(tip.x)} ${formatNumber(tip.y)}`;
    const c1 = `${formatNumber(controlOne.x)} ${formatNumber(controlOne.y)}`;
    const c2 = `${formatNumber(controlTwo.x)} ${formatNumber(controlTwo.y)}`;
    petalPaths.push(`M${start} C${c1} ${c2} ${end} C${c2} ${c1} ${start} Z`);
  }

  const paths: HeartPatternPath[] = [
    {
      d: petalPaths.join(' '),
      stroke: accent,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth,
    },
    {
      d: circlePath(anchor, radius * 0.12),
      fill: secondary,
      stroke: 'none',
      fillOpacity: 0.72,
    },
  ];

  if (variant === 1) {
    paths.push({
      d: circlePath(anchor, radius * 0.55),
      stroke: secondary,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth * 0.7,
      strokeOpacity: 0.45,
    });
  } else if (variant === 2) {
    const innerPetals = petalPaths.length;
    const rotated: string[] = [];

    for (let petal = 0; petal < innerPetals; petal += 1) {
      const angle = rotation + ((petal + 0.5) / petals) * TAU;
      const tip = pointAt(anchor, angle, outer * 0.54);
      rotated.push(
        `M${formatNumber(anchor.x)} ${formatNumber(anchor.y)}L${formatNumber(tip.x)} ${formatNumber(tip.y)}`
      );
    }

    paths.push({
      d: rotated.join(' '),
      stroke: secondary,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth * 0.65,
      strokeOpacity: 0.5,
    });
  }

  return {
    paths,
    variation: { variant, petals },
  };
}

function rotateVector(x: number, y: number, angle: number): HeartPoint {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);

  return {
    x: x * cosine - y * sine,
    y: x * sine + y * cosine,
  };
}

function kochSubdivide(points: readonly HeartPoint[], depth: number, flip: boolean): HeartPoint[] {
  let current = points.slice();

  for (let level = 0; level < depth; level += 1) {
    const next: HeartPoint[] = [];

    for (let index = 0; index < current.length; index += 1) {
      const start = current[index];
      const end = current[(index + 1) % current.length];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const first = { x: start.x + dx / 3, y: start.y + dy / 3 };
      const second = { x: start.x + (dx * 2) / 3, y: start.y + (dy * 2) / 3 };
      const peakVector = rotateVector(dx / 3, dy / 3, flip ? Math.PI / 3 : -Math.PI / 3);
      const peak = { x: first.x + peakVector.x, y: first.y + peakVector.y };
      next.push(start, first, peak, second);
    }

    current = next;
  }

  return current;
}

function createKochStar(
  rng: ReturnType<typeof createSeededRandom>,
  anchor: HeartPatternAnchor,
  variant: number,
  accent: string,
  secondary: string
): { paths: HeartPatternPath[]; variation: HeartPatternVariation } {
  const radius = safeRadius(anchor);
  const pointOptions = variant === 0 ? [5, 6] : variant === 1 ? [6, 7, 8] : [5, 8, 9];
  const points = pointOptions[rng.int(pointOptions.length)];
  const innerRatio = 0.42 + variant * 0.06;
  const rotation = rng.float(0, TAU);
  const star: HeartPoint[] = [];

  for (let index = 0; index < points * 2; index += 1) {
    const angle = rotation + (index / (points * 2)) * TAU;
    const distance = index % 2 === 0 ? radius * 0.92 : radius * 0.92 * innerRatio;
    star.push(pointAt(anchor, angle, distance));
  }

  const depth = variant === 2 ? 2 : 1;
  const flipped = variant === 1;
  const subdivided = kochSubdivide(star, depth, flipped);
  const outerPath = linePath(subdivided, true);
  const paths: HeartPatternPath[] = [
    {
      d: outerPath,
      stroke: accent,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth,
    },
  ];

  if (variant > 0) {
    const innerStar = star.map((point) => ({
      x: anchor.x + (point.x - anchor.x) * 0.52,
      y: anchor.y + (point.y - anchor.y) * 0.52,
    }));
    paths.push({
      d: linePath(innerStar, true),
      stroke: secondary,
      fill: 'none',
      strokeWidth: HEART_STYLES.pattern.strokeWidth * 0.65,
      strokeOpacity: 0.5,
    });
  }

  return {
    paths,
    variation: { variant, points, depth },
  };
}

/**
 * Deterministically build one clipped decorative pattern for a heart cell.
 *
 * `idx` is the stable fragment index (0..99) and `anchor` is the centre of the
 * cell's largest inscribed circle. The same arguments always return the same
 * path data, family and variation.
 */
export function pattern(seed: HeartSeed, idx: number, anchor: HeartPatternAnchor): HeartPattern {
  const normalizedSeed = normalizeHeartSeed(seed);
  const index = Math.max(0, Math.floor(Number.isFinite(idx) ? idx : 0));
  const rng = createSeededRandom(`${normalizedSeed}::pattern::${index}`);
  const familyOffset = rng.int(HEART_PATTERN_FAMILIES.length);
  const family = HEART_PATTERN_FAMILIES[(index + familyOffset) % HEART_PATTERN_FAMILIES.length];
  const variant = rng.int(3);
  const accent = rng.pick(HEART_PATTERN_STROKES);
  const secondary =
    HEART_PATTERN_STROKES[
      (HEART_PATTERN_STROKES.indexOf(accent) + 2) % HEART_PATTERN_STROKES.length
    ];
  const safeAnchor: HeartPatternAnchor = {
    x: roundCoordinate(Number.isFinite(anchor.x) ? anchor.x : 0, 3),
    y: roundCoordinate(Number.isFinite(anchor.y) ? anchor.y : 0, 3),
    radius: roundCoordinate(Number.isFinite(anchor.radius) ? Math.max(0, anchor.radius) : 0, 3),
  };

  const built =
    family === 'snowflake'
      ? createSnowflake(rng, safeAnchor, variant, accent, secondary)
      : family === 'branch-lsystem'
        ? createBranchLSystem(rng, safeAnchor, variant, accent, secondary)
        : family === 'rosette'
          ? createRosette(rng, safeAnchor, variant, accent, secondary)
          : createKochStar(rng, safeAnchor, variant, accent, secondary);

  return {
    family,
    variant,
    seed: normalizedSeed,
    index,
    anchor: safeAnchor,
    variation: built.variation,
    style: {
      stroke: accent,
      secondaryStroke: secondary,
      strokeWidth: roundCoordinate(rng.float(0.13, 0.19), 3),
      strokeOpacity: roundCoordinate(rng.float(0.42, 0.62), 3),
      linecap: 'round',
      linejoin: 'round',
    },
    paths: built.paths,
    clip: 'cell',
  };
}

export const generateHeartPattern = pattern;

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Render one pattern as an SVG group, clipped by the owning cell. */
export function renderHeartPattern(value: HeartPattern, clipPathId?: string): string {
  const clip = clipPathId ? ` clip-path="url(#${escapeAttribute(clipPathId)})"` : '';
  const paths = value.paths
    .map((path) => {
      const attributes = [
        `d="${escapeAttribute(path.d)}"`,
        `fill="${escapeAttribute(path.fill ?? 'none')}"`,
        `stroke="${escapeAttribute(path.stroke ?? value.style.stroke)}"`,
        `stroke-width="${formatNumber(path.strokeWidth ?? value.style.strokeWidth)}"`,
        `stroke-opacity="${formatNumber(path.strokeOpacity ?? value.style.strokeOpacity)}"`,
        `stroke-linecap="${value.style.linecap}"`,
        `stroke-linejoin="${value.style.linejoin}"`,
      ];

      if (path.fill !== 'none' && path.fillOpacity !== undefined) {
        attributes.push(`fill-opacity="${formatNumber(path.fillOpacity)}"`);
      }

      return `<path ${attributes.join(' ')} />`;
    })
    .join('');

  return `<g${clip} data-pattern-family="${value.family}" data-pattern-variant="${value.variant}" data-pattern-index="${value.index}">${paths}</g>`;
}

/** Base fill used behind a pattern when a cell is empty or filled. */
export const HEART_PATTERN_BACKGROUND = HEART_PALETTE.night;
