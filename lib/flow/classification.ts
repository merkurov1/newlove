import {
  normalizeFlowCategory,
  type FlowCategorySlug,
} from './categories';

/**
 * Independent editorial classification for Flow items.
 *
 * `metadata.category` (see categories.ts) says what a publication is about.
 * `metadata.project` and `metadata.format` are separate, optional axes used
 * by project archives (e.g. Heart & Angel Strips reads
 * project='heart-and-angel' + format='strip'). Changing one axis never
 * changes another, and old items without these fields stay valid.
 */

export const FLOW_PROJECTS = [
  { slug: 'heart-and-angel', label: 'Heart & Angel' },
  { slug: 'temple', label: 'Temple' },
  { slug: 'art-engine', label: 'Art Engine' },
  { slug: 'pierrot', label: 'Pierrot' },
  { slug: 'unframed', label: 'UNFRAMED' },
] as const;

export type FlowProjectSlug = (typeof FLOW_PROJECTS)[number]['slug'];

export const FLOW_FORMATS = [
  { slug: 'strip', label: 'Strip' },
  { slug: 'video', label: 'Video' },
  { slug: 'artwork', label: 'Artwork' },
  { slug: 'text', label: 'Text' },
  { slug: 'link', label: 'Link' },
  { slug: 'other', label: 'Other' },
] as const;

export type FlowFormatSlug = (typeof FLOW_FORMATS)[number]['slug'];

const PROJECT_SLUGS: ReadonlySet<string> = new Set(
  FLOW_PROJECTS.map((project) => project.slug)
);
const FORMAT_SLUGS: ReadonlySet<string> = new Set(
  FLOW_FORMATS.map((format) => format.slug)
);

export function normalizeFlowProject(value: unknown): FlowProjectSlug | null {
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase();
  return PROJECT_SLUGS.has(slug) ? (slug as FlowProjectSlug) : null;
}

export function normalizeFlowFormat(value: unknown): FlowFormatSlug | null {
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase();
  return FORMAT_SLUGS.has(slug) ? (slug as FlowFormatSlug) : null;
}

export type FlowClassification = {
  category: FlowCategorySlug | null;
  project: FlowProjectSlug | null;
  format: FlowFormatSlug | null;
};

export function readFlowClassification(
  metadata: unknown
): FlowClassification {
  const record =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {};
  return {
    category: normalizeFlowCategory(record.category),
    project: normalizeFlowProject(record.project),
    format: normalizeFlowFormat(record.format),
  };
}

/**
 * Validate an untrusted classification payload. Each axis may be a known
 * slug, `null` (reset) or absent (leave unchanged). Anything else is an
 * error so a typo can never silently clear a classification.
 */
export function parseClassificationInput(
  body: unknown
):
  | { ok: true; value: Partial<FlowClassification> }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.' };
  }
  const record = body as Record<string, unknown>;
  const value: Partial<FlowClassification> = {};

  const axes = [
    ['category', normalizeFlowCategory],
    ['project', normalizeFlowProject],
    ['format', normalizeFlowFormat],
  ] as const;

  for (const [key, normalize] of axes) {
    if (!(key in record) || record[key] === undefined) continue;
    if (record[key] === null || record[key] === '') {
      value[key] = null;
      continue;
    }
    const normalized = normalize(record[key]);
    if (!normalized) {
      return { ok: false, error: `Invalid ${key}.` };
    }
    value[key] = normalized as never;
  }

  return { ok: true, value };
}

/**
 * Apply a classification change to a metadata document, preserving every
 * other key. A `null` axis removes only that key.
 */
export function applyFlowClassification(
  metadata: unknown,
  change: Partial<FlowClassification>
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    ...(metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {}),
  };

  for (const key of ['category', 'project', 'format'] as const) {
    if (!(key in change)) continue;
    if (change[key] === null || change[key] === undefined) {
      delete next[key];
    } else {
      next[key] = change[key];
    }
  }

  return next;
}
