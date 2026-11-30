import {
  HEART_COORDINATE_PRECISION,
  HEART_FRAGMENT_TOTAL,
  HEART_LAYOUT_VERSION,
  HEART_VIEWBOX_ATTR,
} from './constants';
import { roundCoordinate, type HeartPoint, type HeartPolygon } from './geometry';
import type { HeartCell, HeartLayout } from './layout';
import { HEART_PALETTE, HEART_STYLES, heartFragmentStyle } from './palette';
import { pattern, renderHeartPattern } from './patterns';
import { createSeededRandom } from './prng';

export type HeartSvgOptions = {
  /** 0..100. Values are clamped; the server aggregate remains authoritative. */
  fragments?: number;
  /**
   * Actual server-side occupied cells. When omitted the renderer falls back to
   * the deterministic aesthetic fill order so storybook/demo states stay stable.
   */
  filledIndices?: readonly number[];
  /** Last awarded cell; receives a `data-latest` marker and the highlight class. */
  latestFragmentIndex?: number | null;
  title?: string;
  ariaLabel?: string;
  className?: string;
  includePatterns?: boolean;
  includeContour?: boolean;
};

function formatNumber(value: number): string {
  const rounded = roundCoordinate(value, HEART_COORDINATE_PRECISION);
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pathData(polygon: HeartPolygon): string {
  if (polygon.length === 0) return '';

  return `${polygon
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${formatNumber(point.x)} ${formatNumber(point.y)}`
    )
    .join(' ')} Z`;
}

function cellPathData(cell: HeartCell): string {
  const parts = cell.parts.length > 0 ? cell.parts : [cell.polygon];
  return parts
    .map((part) => pathData(part))
    .filter(Boolean)
    .join(' ');
}

export function clampHeartFragments(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(numeric)) return 0;

  return Math.max(0, Math.min(HEART_FRAGMENT_TOTAL, Math.floor(numeric)));
}

/** Deterministic fill order so the same seed always reveals the same cells. */
export function heartFragmentFillOrder(layout: Pick<HeartLayout, 'seed' | 'cells'>): number[] {
  const indices = layout.cells.map((cell) => cell.index);
  return createSeededRandom(`${layout.seed}::fragment-order`).shuffle(indices);
}

function defaultAriaLabel(fragments: number): string {
  return `Heart: ${fragments} of ${HEART_FRAGMENT_TOTAL} fragments`;
}

/**
 * Render the complete standalone heart SVG. The output uses only inline SVG
 * primitives: no canvas, no external assets and no scripts.
 */
function normalizeFilledIndices(value: readonly number[] | undefined): Set<number> | null {
  // An empty array means "no slot data supplied", not "force an empty heart":
  // the summary count remains authoritative and the renderer falls back to the
  // deterministic fill order.
  if (!Array.isArray(value) || value.length === 0) return null;

  return new Set(
    value
      .map((index) => Number(index))
      .filter((index) => Number.isInteger(index) && index >= 0 && index < HEART_FRAGMENT_TOTAL)
  );
}

function normalizeLatestIndex(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;

  return value >= 0 && value < HEART_FRAGMENT_TOTAL ? value : null;
}

export function renderHeartSvg(layout: HeartLayout, options: HeartSvgOptions = {}): string {
  const occupied = normalizeFilledIndices(options.filledIndices);
  const explicitFragments = clampHeartFragments(options.fragments ?? 0);
  const fillOrder = heartFragmentFillOrder(layout);
  const fragments = occupied ? Math.min(HEART_FRAGMENT_TOTAL, occupied.size) : explicitFragments;
  const complete = fragments >= HEART_FRAGMENT_TOTAL;
  const filled = occupied ?? new Set(fillOrder.slice(0, fragments));
  const latestFragmentIndex = normalizeLatestIndex(options.latestFragmentIndex);
  const includePatterns = options.includePatterns ?? true;
  const includeContour = options.includeContour ?? true;
  const ariaLabel = options.ariaLabel ?? defaultAriaLabel(fragments);
  const title = options.title ?? ariaLabel;
  const className = options.className ? ` class="${escapeAttribute(options.className)}"` : '';

  const clipPaths = layout.cells
    .map(
      (cell) =>
        `<clipPath id="heart-cell-${cell.index}" clipPathUnits="userSpaceOnUse"><path d="${escapeAttribute(cellPathData(cell))}" /></clipPath>`
    )
    .join('');

  const cellMarkup = layout.cells
    .map((cell) => {
      const isFilled = filled.has(cell.index);
      const isLatest = isFilled && latestFragmentIndex === cell.index;
      const style = heartFragmentStyle(isFilled, complete);
      const highlight = isLatest ? ' class="heart-fragment-latest" data-latest="true"' : '';
      const basePath = `<path d="${escapeAttribute(cellPathData(cell))}" fill="${style.fill}" fill-opacity="${formatNumber(style.fillOpacity)}" stroke="${style.stroke}" stroke-width="${formatNumber(style.strokeWidth)}" stroke-opacity="${formatNumber(style.strokeOpacity)}" />`;
      const patternMarkup = includePatterns
        ? renderHeartPattern(
            pattern(layout.seed, cell.index, cell.anchor),
            `heart-cell-${cell.index}`
          )
        : '';

      return `<g data-cell-index="${cell.index}" data-fragment-index="${cell.index}" data-filled="${isFilled ? 'true' : 'false'}" data-cell-area="${formatNumber(cell.area)}"${highlight}><title>Fragment ${cell.index + 1}${isFilled ? ', filled' : ''}${isLatest ? ', latest' : ''}</title>${basePath}${patternMarkup}</g>`;
    })
    .join('');

  const contourMarkup = includeContour
    ? `<path data-heart-contour="true" d="${escapeAttribute(layout.contour_path)}" fill="${HEART_STYLES.contour.fill}" stroke="${HEART_STYLES.contour.stroke}" stroke-width="${formatNumber(HEART_STYLES.contour.strokeWidth)}" stroke-opacity="${formatNumber(HEART_STYLES.contour.strokeOpacity)}" stroke-linejoin="round" />`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${HEART_VIEWBOX_ATTR}" role="img" aria-label="${escapeAttribute(ariaLabel)}" data-layout-version="${HEART_LAYOUT_VERSION}" data-fragments="${fragments}" data-total="${HEART_FRAGMENT_TOTAL}" preserveAspectRatio="xMidYMid meet"${className}><title>${escapeAttribute(title)}</title><defs>${clipPaths}</defs>${cellMarkup}${contourMarkup}</svg>`;
}

export const buildHeartSvg = renderHeartSvg;
export const renderSvg = renderHeartSvg;

/** Stable serialization used by cache keys, gzip measurements and tests. */
export function serializeHeartLayout(layout: HeartLayout, space?: number): string {
  return JSON.stringify(layout, null, space);
}

/**
 * Return a small debug summary for logs. Never include user data here; the
 * layout contains generated geometry only.
 */
export function summarizeHeartLayout(layout: HeartLayout): string {
  return [
    `seed=${layout.seed}`,
    `version=${layout.layout_version}`,
    `cells=${layout.cells.length}`,
    `areaRatio=${layout.metrics.areaRatio}`,
    `edges=${layout.metrics.adjacencyEdgeCount}`,
  ].join(' ');
}

export const HEART_SVG_BACKGROUND = HEART_PALETTE.night;

export type { HeartPoint };
