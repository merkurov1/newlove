/**
 * Canonical Flow categories.
 *
 * The slug lives in `items.metadata.category` (English, kebab-case); this
 * module is the single allowlist every consumer validates against — the
 * content resolver, the public API filter, reader preferences and the
 * settings UI — so a category can never exist in one place and be unknown
 * in another. Adding a category is a one-line change here plus the data.
 */

export const FLOW_CATEGORIES = [
  { slug: 'pierrot-ai', label: 'Pierrot / AI' },
  { slug: 'personal', label: 'Personal' },
  { slug: 'links', label: 'Links' },
  { slug: 'heart-and-angel', label: 'Heart & Angel' },
  { slug: 'temple', label: 'Temple' },
  { slug: 'flow-platform', label: 'Flow Platform' },
  { slug: 'diary', label: 'Diary' },
  { slug: 'heritage', label: 'Heritage' },
  { slug: 'unframed', label: 'UNFRAMED' },
  { slug: 'art-market', label: 'Art Market' },
] as const;

export type FlowCategorySlug = (typeof FLOW_CATEGORIES)[number]['slug'];

const FLOW_CATEGORY_SLUGS: ReadonlySet<string> = new Set(
  FLOW_CATEGORIES.map((category) => category.slug)
);

/**
 * Validate an untrusted category value (JSONB metadata, a query parameter,
 * stored preferences). Only a known slug survives; anything else — missing,
 * mistyped, unknown — becomes `null`, meaning "no category".
 */
export function normalizeFlowCategory(value: unknown): FlowCategorySlug | null {
  if (typeof value !== 'string') return null;

  const slug = value.trim().toLowerCase();

  return FLOW_CATEGORY_SLUGS.has(slug) ? (slug as FlowCategorySlug) : null;
}

export function flowCategoryLabel(slug: FlowCategorySlug | null | undefined): string | null {
  if (!slug) return null;

  return FLOW_CATEGORIES.find((category) => category.slug === slug)?.label ?? null;
}
