/** @jest-environment jsdom */

import { generateHeartLayout } from '@/lib/heart/layout';
import {
  HEART_FRAGMENT_TOTAL,
  HEART_LAYOUT_VERSION,
  HEART_VIEWBOX_ATTR,
} from '@/lib/heart/constants';
import {
  buildHeartSvg,
  clampHeartFragments,
  heartFragmentFillOrder,
  renderHeartSvg,
  serializeHeartLayout,
  summarizeHeartLayout,
} from '@/lib/heart/svg';

jest.setTimeout(60_000);

const layout = generateHeartLayout('svg-layout-seed');

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('heart SVG renderer', () => {
  it('renders a valid standalone SVG with the fixed viewBox', () => {
    const svg = renderHeartSvg(layout, { fragments: 38 });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');

    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.documentElement.tagName.toLowerCase()).toBe('svg');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain(`viewBox="${HEART_VIEWBOX_ATTR}"`);
    expect(svg).toContain(`data-layout-version="${HEART_LAYOUT_VERSION}"`);
    expect(svg).toContain(`data-total="${HEART_FRAGMENT_TOTAL}"`);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('marks exactly the requested number of fragments as filled', () => {
    for (const fragments of [0, 3, 38, 100]) {
      const svg = renderHeartSvg(layout, { fragments, includePatterns: false });

      expect(count(svg, 'data-filled="true"')).toBe(fragments);
      expect(count(svg, 'data-filled="false"')).toBe(100 - fragments);
      expect(svg).toContain(`data-fragments="${fragments}"`);
      expect(svg).toContain(
        `aria-label="Heart: ${fragments} of ${HEART_FRAGMENT_TOTAL} fragments"`
      );
    }
  });

  it('keeps the stored count when no slot data is supplied', () => {
    const svg = renderHeartSvg(layout, { fragments: 38, filledIndices: [] });

    expect(count(svg, 'data-filled="true"')).toBe(38);
    expect(svg).toContain('data-fragments="38"');
  });

  it('honours actual occupied cells and marks the latest highlight', () => {
    const filledIndices = heartFragmentFillOrder(layout).slice(0, 38);
    const latest = filledIndices[filledIndices.length - 1];
    const svg = renderHeartSvg(layout, {
      fragments: 38,
      filledIndices,
      latestFragmentIndex: latest,
      includePatterns: false,
    });

    expect(count(svg, 'data-filled="true"')).toBe(38);
    expect(count(svg, 'data-latest="true"')).toBe(1);
    expect(svg).toContain(`data-latest="true"`);
    expect(svg).toContain('heart-fragment-latest');
    expect(svg).toContain(`data-fragments="38"`);
  });

  it('renders 100 cells and 100 unique cell clip paths', () => {
    const svg = renderHeartSvg(layout, { fragments: 38 });
    const ids = Array.from(svg.matchAll(/<clipPath id="heart-cell-(\d+)"/g)).map((match) =>
      Number(match[1])
    );

    expect(count(svg, 'data-cell-index=')).toBe(HEART_FRAGMENT_TOTAL);
    expect(ids).toHaveLength(HEART_FRAGMENT_TOTAL);
    expect(new Set(ids).size).toBe(HEART_FRAGMENT_TOTAL);
    expect(Math.min(...ids)).toBe(0);
    expect(Math.max(...ids)).toBe(HEART_FRAGMENT_TOTAL - 1);

    for (const match of svg.matchAll(/clip-path="url\(#heart-cell-(\d+)\)"/g)) {
      expect(ids).toContain(Number(match[1]));
    }
  });

  it('uses all pattern families and clips each pattern to its cell', () => {
    const svg = renderHeartSvg(layout, { fragments: 38 });
    const families = new Set(
      Array.from(svg.matchAll(/data-pattern-family="([^"]+)"/g)).map((match) => match[1])
    );

    expect(families.size).toBe(4);
    expect(count(svg, 'clip-path="url(#heart-cell-')).toBe(HEART_FRAGMENT_TOTAL);
    expect(svg).toContain('data-heart-contour="true"');
  });

  it('can omit decorative patterns and the contour', () => {
    const svg = renderHeartSvg(layout, {
      fragments: 3,
      includePatterns: false,
      includeContour: false,
    });

    expect(svg).not.toContain('data-pattern-family');
    expect(svg).not.toContain('data-heart-contour');
    expect(count(svg, 'data-cell-index=')).toBe(100);
  });

  it('clamps fragment values and validates the fill order', () => {
    expect(clampHeartFragments(-5)).toBe(0);
    expect(clampHeartFragments(0)).toBe(0);
    expect(clampHeartFragments(3)).toBe(3);
    expect(clampHeartFragments(38)).toBe(38);
    expect(clampHeartFragments(100)).toBe(100);
    expect(clampHeartFragments(101)).toBe(100);
    expect(clampHeartFragments(Number.NaN)).toBe(0);

    const order = heartFragmentFillOrder(layout);
    expect(order).toHaveLength(100);
    expect(new Set(order).size).toBe(100);
    expect(order).toEqual(heartFragmentFillOrder(layout));
    expect(renderHeartSvg(layout, { fragments: 0 })).toBe(renderHeartSvg(layout, { fragments: 0 }));
  });

  it('serializes and summarizes without exposing non-finite data', () => {
    const json = serializeHeartLayout(layout);
    const summary = summarizeHeartLayout(layout);

    expect(json).toContain('"layout_version":"heart-layout-v1"');
    expect(summary).toContain('cells=100');
    expect(summary).not.toMatch(/NaN|Infinity/);
    expect(buildHeartSvg).toBe(renderHeartSvg);
  });
});
