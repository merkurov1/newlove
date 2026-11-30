/**
 * Independent heart artwork engine.
 *
 * Scope of this phase:
 * - deterministic 100-cell centroidal Voronoi/Lloyd layout inside the heart;
 * - cell polygon simplification, maximum-inscribed-circle anchors and
 *   adjacency;
 * - deterministic decorative patterns clipped to each cell;
 * - a standalone SVG renderer and serialization helpers.
 *
 * No database access, ritual integration, auth changes or `/temple` UI changes
 * are part of this module.
 */

export * from './constants';
export * from './prng';
export * from './geometry';
export * from './palette';
export * from './layout';
export * from './patterns';
export * from './svg';
export { buildHeartSummary, heartStateForFragments } from './state';
export type { HeartState, HeartSummary, HeartSummaryResult } from './state';
export * from './awards';
export * from './limits';
export * from './profileSections';
