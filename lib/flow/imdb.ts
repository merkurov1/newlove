/**
 * IMDb is a first-class Flow reference, not a generic external link.
 *
 * This module contains only browser-safe URL recognition and shared types. The
 * metadata provider lives in `imdbMetadata.ts` so client components never pull
 * a server fetch into their bundle.
 */

export const IMDB_SITE_URL = 'https://www.imdb.com';

export type ImdbTitleType =
  | 'movie'
  | 'tvSeries'
  | 'tvMiniSeries'
  | 'tvEpisode'
  | 'tvSpecial'
  | 'tvMovie'
  | 'videoGame'
  | 'podcastSeries'
  | 'podcastEpisode'
  | 'short'
  | 'video'
  | 'other';

export type ImdbMetadata = {
  id: string;
  url: string;
  title: string | null;
  year: number | null;
  endYear: number | null;
  type: ImdbTitleType | null;
  typeLabel: string | null;
  rating: number | null;
  poster: string | null;
  description: string | null;
};

const IMDB_HOSTS = new Set(['imdb.com', 'www.imdb.com', 'm.imdb.com']);
const TITLE_ID_PATTERN = /^tt\d{7,10}$/;

export function imdbCanonicalUrl(id: string): string {
  return `${IMDB_SITE_URL}/title/${id}/`;
}

/**
 * Extracts a canonical IMDb title id from any supported title URL. The title
 * path is the only stable identifier: query strings, tracking parameters,
 * locale prefixes and trailing segments are ignored.
 */
export function imdbTitleIdFromUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./i, '');

    if (!IMDB_HOSTS.has(host)) return null;

    const match = url.pathname.match(/\/title\/(tt\d{7,10})(?:\/|$)/i);

    return match && TITLE_ID_PATTERN.test(match[1].toLowerCase())
      ? match[1].toLowerCase()
      : null;
  } catch {
    return null;
  }
}

export function isImdbTitleUrl(value: string | null | undefined): boolean {
  return Boolean(imdbTitleIdFromUrl(value));
}

const TYPE_LABELS: Record<ImdbTitleType, string> = {
  movie: 'Film',
  tvSeries: 'TV Series',
  tvMiniSeries: 'TV Mini Series',
  tvEpisode: 'TV Episode',
  tvSpecial: 'TV Special',
  tvMovie: 'TV Movie',
  videoGame: 'Video Game',
  podcastSeries: 'Podcast Series',
  podcastEpisode: 'Podcast Episode',
  short: 'Short',
  video: 'Video',
  other: 'Title',
};

export function imdbTypeFromProvider(value: unknown): ImdbTitleType | null {
  if (typeof value !== 'string') return null;

  const normalized = value.trim().toLowerCase();

  const aliases: Record<string, ImdbTitleType> = {
    movie: 'movie',
    feature: 'movie',
    film: 'movie',
    tvseries: 'tvSeries',
    'tv series': 'tvSeries',
    series: 'tvSeries',
    tvminiseries: 'tvMiniSeries',
    'tv mini series': 'tvMiniSeries',
    tvepisode: 'tvEpisode',
    'tv episode': 'tvEpisode',
    episode: 'tvEpisode',
    tvspecial: 'tvSpecial',
    'tv special': 'tvSpecial',
    tvmovie: 'tvMovie',
    'tv movie': 'tvMovie',
    videogame: 'videoGame',
    'video game': 'videoGame',
    game: 'videoGame',
    podcastseries: 'podcastSeries',
    'podcast series': 'podcastSeries',
    podcastepisode: 'podcastEpisode',
    'podcast episode': 'podcastEpisode',
    short: 'short',
    video: 'video',
  };

  return aliases[normalized] ?? null;
}

export function imdbTypeLabel(type: ImdbTitleType | null): string | null {
  return type ? TYPE_LABELS[type] : null;
}

export function normalizeImdbYear(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const year = Math.round(value);
    return year >= 1870 && year <= 2200 ? year : null;
  }

  if (typeof value !== 'string') return null;

  const match = value.match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/);
  return match ? Number(match[1]) : null;
}

export function normalizeImdbEndYear(value: unknown): number | null {
  if (typeof value !== 'string') return null;

  const years = value.match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/g);

  return years && years.length > 1 ? Number(years[years.length - 1]) : null;
}

/** Ratings are displayed only when they are a finite 0–10 score. */
export function normalizeImdbRating(value: unknown): number | null {
  const rating =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;

  return Number.isFinite(rating) && rating >= 0 && rating <= 10
    ? Math.round(rating * 10) / 10
    : null;
}
