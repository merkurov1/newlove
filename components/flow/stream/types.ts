export type FlowImage = {
  url: string;
  alt: string | null;
  caption: string | null;
  width: number | null;
  height: number | null;
};

export type FlowVideo = {
  url: string;
  provider: 'youtube' | 'other';
  videoId: string | null;
  title: string | null;
  thumbnail: string | null;
  author: string | null;
};

export type FlowLink = {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  domain: string | null;
  inBody: boolean;
  /** Present on normalized feed payloads; absent on older fixtures. */
  provider?: 'youtube' | 'imdb' | 'web';
  imdb?: import('@/lib/flow/imdb').ImdbMetadata | null;
  favicon?: string | null;
};

export type FlowItem = {
  id: string;
  title: string;
  slug: string | null;
  lang: string;
  type: string;
  contentType: string;
  /** Validated `metadata.category` slug from the server, or `null`. */
  category?: string | null;
  status: string;
  visibility: string;
  body_md?: string | null;
  bodyText?: string;
  bodyExcerpt?: string;
  bodyTruncated?: boolean;
  showTitle?: boolean;
  description?: string;
  source_url?: string | null;
  canonicalUrl?: string;
  sourceName?: string;
  images?: FlowImage[];
  videos?: FlowVideo[];
  links?: FlowLink[];
  published_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  bluesky_uri?: string | null;
  telegram_message_id?: string | number | null;
  metadata?: Record<string, unknown> | null;
};

export type FlowResponse = {
  items?: FlowItem[];
  hasMore?: boolean;
  total?: number;
  error?: string;
};

export type FlowPostKind =
  | 'note'
  | 'essay'
  | 'photo'
  | 'link'
  | 'mixed'
  | 'video';

export type FlowPostProps = {
  item: FlowItem;
  index: number;
  admin: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

/** Thresholds live here so the feed and the reader cannot drift apart. */
export const FLOW_KIND = {
  noteMaxChars: 480,
  essayMinChars: 900,
  essayMinParagraphs: 3,
  essayExcerptParagraphs: 2,
} as const;

export function flowItemHref(item: FlowItem): string {
  return item.slug ? `/flow/${encodeURIComponent(item.slug)}` : '/flow';
}

export function flowItemDate(item: FlowItem): string | null {
  const value = item.published_at || item.created_at;
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function flowItemDayKey(item: FlowItem): string {
  const value = item.published_at || item.created_at;
  if (!value) return 'undated';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'undated';

  return date.toISOString().slice(0, 10);
}

export function flowItemDayLabel(item: FlowItem): string {
  const value = item.published_at || item.created_at;
  if (!value) return 'Undated';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Undated';

  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function flowTypeLabel(item: FlowItem, kind: FlowPostKind): string {
  const labels: Record<FlowPostKind, string> = {
    note: 'Note',
    essay: 'Essay',
    photo: 'Photo',
    link: 'Link',
    mixed: 'Mixed',
    video: 'Video',
  };

  return labels[kind] ?? (item.contentType || 'Post');
}

/**
 * Derive the visual kind from the existing normalised content. No database
 * field is introduced; `contentType` remains the source of truth and the
 * length/attachment thresholds only choose the layout.
 */
export function flowPostKind(item: FlowItem): FlowPostKind {
  const body = (item.bodyText || item.bodyExcerpt || '').trim();
  const title = (item.title || '').trim();
  const bodyIsTitle =
    Boolean(body && title) &&
    body.toLocaleLowerCase() === title.toLocaleLowerCase();
  const meaningfulBody = Boolean(body) && !bodyIsTitle;
  const images = item.images?.length ?? 0;
  const videos = item.videos?.length ?? 0;
  const links = item.links?.filter((link) => !link.inBody).length ?? 0;
  const paragraphs = body.split(/\n{2,}/).filter((part) => part.trim()).length;
  const hasTitle = Boolean(item.showTitle && item.title);

  if (item.contentType === 'photo' && images > 0) {
    return meaningfulBody ? 'mixed' : 'photo';
  }
  if (item.contentType === 'video' || videos > 0) return 'video';
  if (item.contentType === 'link' && links > 0) return 'link';

  if (images > 0) {
    return meaningfulBody || hasTitle ? 'mixed' : 'photo';
  }

  if (links > 0) {
    return meaningfulBody || hasTitle ? 'mixed' : 'link';
  }

  if (
    item.contentType === 'article' ||
    body.length >= FLOW_KIND.essayMinChars ||
    paragraphs >= FLOW_KIND.essayMinParagraphs
  ) {
    return 'essay';
  }

  return 'note';
}
