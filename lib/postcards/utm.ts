export type PostcardUtm = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
};

const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
] as const;

/** Stripe metadata values are capped at 500 chars; keep UTM short and clean. */
export function sanitizeUtmValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
  return clean || undefined;
}

export function parseUtmFromSearch(search: string): PostcardUtm {
  const params = new URLSearchParams(search);
  const utm: PostcardUtm = {};
  for (const key of UTM_KEYS) {
    const value = sanitizeUtmValue(params.get(key));
    if (value) utm[key] = value;
  }
  return utm;
}

export function sanitizeUtm(input: unknown): PostcardUtm {
  if (!input || typeof input !== 'object') return {};
  const record = input as Record<string, unknown>;
  const utm: PostcardUtm = {};
  for (const key of UTM_KEYS) {
    const value = sanitizeUtmValue(record[key]);
    if (value) utm[key] = value;
  }
  return utm;
}
