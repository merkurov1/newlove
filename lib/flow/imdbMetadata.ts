/**
 * IMDb metadata provider for Flow link previews.
 *
 * IMDb blocks ordinary server-side page requests with a WAF challenge. The
 * suggestion service used by IMDb's own search remains a stable, structured
 * JSON source for the canonical title, year, type and poster. An optional OMDb
 * key adds the rating and a short plot without making either field a
 * requirement. No values are inferred or invented.
 */

import {
  imdbCanonicalUrl,
  imdbTypeFromProvider,
  imdbTypeLabel,
  normalizeImdbEndYear,
  normalizeImdbRating,
  normalizeImdbYear,
  type ImdbMetadata,
  type ImdbTitleType,
} from './imdb';

const SUGGESTION_ENDPOINT = 'https://v2.sg.media-imdb.com/suggestion/t';
const OMDB_ENDPOINT = 'https://www.omdbapi.com/';
const PROVIDER_TIMEOUT_MS = 5_000;
const MAX_PROVIDER_BYTES = 256_000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

type SuggestionImage = {
  imageUrl?: unknown;
  width?: unknown;
  height?: unknown;
};

type SuggestionItem = {
  id?: unknown;
  l?: unknown;
  q?: unknown;
  qid?: unknown;
  y?: unknown;
  yr?: unknown;
  i?: SuggestionImage;
};

type SuggestionResponse = {
  d?: SuggestionItem[];
};

type OmdbResponse = {
  Response?: unknown;
  Title?: unknown;
  Year?: unknown;
  Type?: unknown;
  imdbRating?: unknown;
  Plot?: unknown;
  Poster?: unknown;
};

type CacheEntry = {
  expiresAt: number;
  value: ImdbMetadata | null;
};

const metadataCache = new Map<string, CacheEntry>();

function stringValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'n/a' ? trimmed : null;
}

function httpUrl(value: unknown): string | null {
  const raw = stringValue(value);
  if (!raw) return null;

  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

async function readJson(response: Response): Promise<unknown> {
  const contentType = response.headers?.get?.('content-type') ?? '';

  if (contentType && !/json/i.test(contentType)) {
    throw new Error('Unexpected metadata content type.');
  }

  const declared = Number(response.headers?.get?.('content-length') || 0);

  if (Number.isFinite(declared) && declared > MAX_PROVIDER_BYTES) {
    throw new Error('Metadata response is too large.');
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return JSON.parse(text.slice(0, MAX_PROVIDER_BYTES));
  }

  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;

      if (total > MAX_PROVIDER_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Metadata response is too large.');
      }

      parts.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(bytes));
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent':
        'Mozilla/5.0 (compatible; merkurov.love Flow preview; +https://www.merkurov.love/flow)',
    },
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Metadata provider returned ${response.status}.`);
  }

  return readJson(response);
}

function suggestionItem(response: unknown, id: string): SuggestionItem | null {
  const items = (response as SuggestionResponse | null)?.d;

  if (!Array.isArray(items)) return null;

  return (
    items.find(
      (item) =>
        typeof item?.id === 'string' &&
        item.id.toLowerCase() === id.toLowerCase()
    ) ?? null
  );
}

function omdbFields(response: unknown): {
  title: string | null;
  year: number | null;
  type: ImdbTitleType | null;
  rating: number | null;
  description: string | null;
  poster: string | null;
} {
  const record = response && typeof response === 'object' ? (response as OmdbResponse) : null;

  if (!record || record.Response === 'False') {
    return {
      title: null,
      year: null,
      type: null,
      rating: null,
      description: null,
      poster: null,
    };
  }

  return {
    title: stringValue(record.Title),
    year: normalizeImdbYear(record.Year),
    type: imdbTypeFromProvider(record.Type),
    rating: normalizeImdbRating(record.imdbRating),
    description: stringValue(record.Plot)?.slice(0, 420) ?? null,
    poster: httpUrl(record.Poster),
  };
}

async function resolveUncached(id: string): Promise<ImdbMetadata | null> {
  const canonical = imdbCanonicalUrl(id);
  const apiKey =
    process.env.OMDB_API_KEY?.trim() ||
    process.env.OMDB_KEY?.trim() ||
    '';

  const suggestionPromise = fetchJson(
    `${SUGGESTION_ENDPOINT}/${encodeURIComponent(id)}.json`
  ).catch(() => null);

  const omdbPromise = apiKey
    ? fetchJson(
        `${OMDB_ENDPOINT}?${new URLSearchParams({
          i: id,
          apikey: apiKey,
          plot: 'short',
          r: 'json',
        }).toString()}`
      ).catch(() => null)
    : Promise.resolve(null);

  const [suggestionResponse, omdbResponse] = await Promise.all([
    suggestionPromise,
    omdbPromise,
  ]);

  const suggestion = suggestionItem(suggestionResponse, id);
  const omdb = omdbFields(omdbResponse);

  if (!suggestion && !omdb.title) return null;

  const type =
    imdbTypeFromProvider(suggestion?.qid) ??
    imdbTypeFromProvider(suggestion?.q) ??
    omdb.type;

  const title = stringValue(suggestion?.l) ?? omdb.title;
  const poster =
    httpUrl(suggestion?.i?.imageUrl) ??
    omdb.poster;

  return {
    id,
    url: canonical,
    title,
    year: normalizeImdbYear(suggestion?.y) ?? omdb.year,
    endYear: normalizeImdbEndYear(suggestion?.yr),
    type,
    typeLabel: imdbTypeLabel(type),
    rating: omdb.rating,
    poster,
    description: omdb.description,
  };
}

/**
 * Resolve an IMDb title from its canonical id. Provider failures always return
 * `null`; the caller then keeps the ordinary link card and the original URL.
 */
export async function resolveImdbMetadata(id: string): Promise<ImdbMetadata | null> {
  const normalized = id.trim().toLowerCase();

  if (!/^tt\d{7,10}$/.test(normalized)) return null;

  const cached = metadataCache.get(normalized);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let value: ImdbMetadata | null = null;

  try {
    value = await resolveUncached(normalized);
  } catch {
    value = null;
  }

  if (metadataCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = metadataCache.keys().next().value;

    if (oldest) metadataCache.delete(oldest);
  }

  metadataCache.set(normalized, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value,
  });

  return value;
}
