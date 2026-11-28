/**
 * Pure Bluesky post composition.
 *
 * Policy: one short, meaningful post plus the canonical Flow URL. Long
 * material is summarized; Bluesky never publishes a thread. All length
 * calculations use graphemes, and the Flow URL is appended after trimming so
 * it can never be cut at the limit.
 */

import {
  graphemeLength,
  graphemes,
  isTechnicalText,
  truncateGraphemes,
  type FlowContent,
} from './content';

export const BLUESKY_MAX_GRAPHEMES = 300;
export const BLUESKY_SUMMARY_MAX_GRAPHEMES = 180;
/** Above this length the public slug URL is swapped for the short Flow URL. */
export const BLUESKY_CANONICAL_URL_MAX_GRAPHEMES = 120;

/** Human-readable, localized destination labels. A raw URL is never used. */
export const BLUESKY_FLOW_LINK_LABELS: Record<'ru' | 'en', string> = {
  ru: 'Читать в Flow →',
  en: 'Read on Flow →',
};

export type BlueskyLinkFacet = {
  index: { byteStart: number; byteEnd: number };
  features: Array<{ $type: 'app.bsky.richtext.facet#link'; uri: string }>;
};

export type BlueskyPostInput = {
  title: string | null;
  bodyText: string;
  language: 'ru' | 'en';
  flowUrl: string;
  summary?: string | null;
  maxGraphemes?: number;
};

export type BlueskyPost = {
  text: string;
  body: string;
  usedSummary: boolean;
  truncated: boolean;
  linkLabel: string | null;
  facets: BlueskyLinkFacet[];
};

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Bluesky counts the whole post, including the link, against 300 graphemes.
 * Percent-encoded Cyrillic slugs can consume most of that budget. Keep short
 * canonical URLs, but use the stable `/flow/i/<id>` redirect for long ones.
 */
export function resolveBlueskyShareUrl(input: {
  canonicalUrl: string;
  id?: string | null;
  maxCanonicalGraphemes?: number;
}): string {
  const canonical = input.canonicalUrl.trim();
  const max = input.maxCanonicalGraphemes ?? BLUESKY_CANONICAL_URL_MAX_GRAPHEMES;

  if (!canonical || graphemeLength(canonical) <= max) return canonical;

  const id = input.id?.trim() || '';
  if (!UUID_PATTERN.test(id)) return canonical;

  try {
    const origin = new URL(canonical).origin;
    return `${origin}/flow/i/${id}`;
  } catch {
    return canonical;
  }
}

export function stripBlueskyUrls(value: string): string {
  return value.replace(URL_PATTERN, ' ').replace(/\s+/g, ' ').trim();
}

function stripUrls(value: string): string {
  return stripBlueskyUrls(value);
}

/** UTF-8 byte length, which is what AT Protocol facet indexes count. */
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function blueskyFlowLinkLabel(language: 'ru' | 'en'): string {
  return BLUESKY_FLOW_LINK_LABELS[language];
}

function linkFacet(text: string, label: string, url: string): BlueskyLinkFacet | null {
  if (!url.trim() || !label) return null;

  const byteStart = utf8ByteLength(text);
  return {
    index: {
      byteStart,
      byteEnd: byteStart + utf8ByteLength(label),
    },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
  };
}

/**
 * Append a short, human-readable link label instead of a naked URL. The
 * returned facet uses UTF-8 byte offsets so Cyrillic, emoji and other
 * multi-byte text remain correctly addressable by the AT Protocol client.
 */
export function appendBlueskyLinkLabel(input: {
  body: string;
  url: string;
  language: 'ru' | 'en';
  maxGraphemes?: number;
  label?: string;
  separator?: string;
  /**
   * Optional meaningful title that must survive truncation. It is placed
   * before the body, separated by a blank line, and only the body is shortened
   * when the post reaches the platform limit.
   */
  title?: string | null;
}): {
  text: string;
  body: string;
  title: string;
  label: string;
  facets: BlueskyLinkFacet[];
  truncated: boolean;
} {
  const max = input.maxGraphemes ?? BLUESKY_MAX_GRAPHEMES;
  const separator = input.separator ?? '\n\n';
  const rawLabel = input.label?.trim() || blueskyFlowLinkLabel(input.language);
  const label = graphemeLength(rawLabel) <= max ? rawLabel : truncateGraphemes(rawLabel, max, '');
  const cleanBody = input.body.trim();
  const rawTitle = input.title?.trim() ?? '';
  const baseAvailable = max - graphemeLength(label) - graphemeLength(separator);

  const titleAllowance = rawTitle
    ? Math.max(0, baseAvailable - graphemeLength(separator))
    : 0;
  const title =
    rawTitle && titleAllowance > 0
      ? graphemeLength(rawTitle) <= titleAllowance
        ? rawTitle
        : truncateAtWord(rawTitle, titleAllowance)
      : '';
  const available = baseAvailable - (title ? graphemeLength(title) + graphemeLength(separator) : 0);

  const body =
    cleanBody && available > 0
      ? graphemeLength(cleanBody) <= available
        ? cleanBody
        : truncateAtWord(cleanBody, available)
      : '';

  const content = [title, body].filter(Boolean).join(separator);
  const prefix = content ? `${content}${separator}` : '';
  const text = `${prefix}${label}`;
  const facet = linkFacet(prefix, label, input.url.trim());

  return {
    text,
    body: content,
    title,
    label,
    facets: facet ? [facet] : [],
    truncated:
      (Boolean(cleanBody) && body !== cleanBody) ||
      (Boolean(rawTitle) && title !== rawTitle),
  };
}

/** Fit card-only copy into the post limit without adding a text link. */
export function fitBlueskyPostText(
  body: string,
  max = BLUESKY_MAX_GRAPHEMES,
  title?: string | null
): { text: string; body: string; truncated: boolean } {
  const cleanTitle = title?.trim() ?? '';
  const separator = '\n\n';

  if (cleanTitle) {
    const titleAllowance = Math.max(0, max - graphemeLength(separator));
    const titleText =
      graphemeLength(cleanTitle) <= titleAllowance
        ? cleanTitle
        : truncateAtWord(cleanTitle, titleAllowance);
    const available =
      max - graphemeLength(titleText) - (titleText ? graphemeLength(separator) : 0);
    const cleanBody = body.trim();
    const bodyText =
      cleanBody && available > 0
        ? graphemeLength(cleanBody) <= available
          ? cleanBody
          : truncateAtWord(cleanBody, available)
        : '';
    const content = [titleText, bodyText].filter(Boolean).join(separator);

    return {
      text: content,
      body: content,
      truncated:
        (Boolean(cleanBody) && bodyText !== cleanBody) ||
        (Boolean(cleanTitle) && titleText !== cleanTitle),
    };
  }

  const clean = body.trim();
  if (!clean) return { text: '', body: '', truncated: false };
  if (graphemeLength(clean) <= max) {
    return { text: clean, body: clean, truncated: false };
  }

  const limited = truncateAtWord(clean, max);
  return { text: limited, body: limited, truncated: true };
}

export function truncateAtWord(value: string, max: number): string {
  if (graphemeLength(value) <= max) return value.trim();

  const parts = graphemes(value).slice(0, Math.max(1, max - 1));
  const candidate = parts.join('');
  const lastSpace = candidate.lastIndexOf(' ');
  const sentenceEnd = Math.max(
    candidate.lastIndexOf('. '),
    candidate.lastIndexOf('! '),
    candidate.lastIndexOf('? '),
    candidate.lastIndexOf('… ')
  );

  if (sentenceEnd >= Math.floor(max * 0.55)) {
    return `${candidate.slice(0, sentenceEnd + 1).trimEnd()}…`;
  }

  if (lastSpace >= Math.floor(max * 0.55)) {
    return `${candidate.slice(0, lastSpace).trimEnd()}…`;
  }

  return `${candidate.trimEnd()}…`;
}

/**
 * Safe local fallback: keep the opening thought rather than an arbitrary
 * character slice. It is only used when the summary provider is unavailable.
 */
export function fallbackBlueskySummary(value: string, max = BLUESKY_SUMMARY_MAX_GRAPHEMES): string {
  const clean = stripUrls(value.replace(/\s+/g, ' ').trim());
  if (!clean) return '';

  const sentences = clean.match(/[^.!?…]+[.!?…]+(?:["'»”)]*)?/g)?.map((part) => part.trim()) ?? [];

  let result = '';

  for (const sentence of sentences) {
    const candidate = result ? `${result} ${sentence}` : sentence;

    if (graphemeLength(candidate) > max) break;
    result = candidate;

    if (graphemeLength(result) >= Math.floor(max * 0.65)) break;
  }

  if (!result) result = clean;

  return truncateAtWord(result, max);
}

export function buildBlueskySummaryPrompt(
  content: Pick<FlowContent, 'title' | 'bodyText' | 'description' | 'language' | 'sourceUrl'>,
  max = BLUESKY_SUMMARY_MAX_GRAPHEMES
): string {
  const title = isTechnicalText(content.title) ? '' : content.title;
  const body = truncateGraphemes(content.bodyText, 3500);

  return `Write one concise Bluesky post in ${content.language === 'ru' ? 'Russian' : 'English'}.

TASK:
- Express the main point or argument of the material in 1–2 sentences.
- Maximum ${max} characters.
- Preserve the author's meaning and tone.
- Do not repeat the title verbatim and do not copy the opening sentence.
- Do not invent facts, quotes, dates, or descriptions of images/video.
- Do not add hashtags, emojis, calls to action, or a URL.
- No introductory phrases. Return only the post text.

MATERIAL:
TITLE: ${title || '(none)'}
DESCRIPTION: ${content.description || '(none)'}
TEXT: ${body || '(none)'}
SOURCE: ${content.sourceUrl || '(none)'}`;
}

/**
 * Compose the final Bluesky text. The Flow destination is mandatory, but it is
 * represented by a short localized label with a link facet rather than a naked
 * URL in the visible text.
 */
export function composeBlueskyPost(input: BlueskyPostInput): BlueskyPost {
  const max = input.maxGraphemes ?? BLUESKY_MAX_GRAPHEMES;
  const url = input.flowUrl.trim();
  const shortBody = stripUrls(input.bodyText).replace(/\s+/g, ' ').trim();
  const available =
    max - graphemeLength(blueskyFlowLinkLabel(input.language)) - graphemeLength('\n\n');

  const cleanTitle = input.title && !isTechnicalText(input.title) ? input.title.trim() : '';
  const shortCombined = [cleanTitle, shortBody].filter(Boolean).join('\n\n');

  let body = '';
  let usedSummary = false;

  if (input.summary?.trim()) {
    body = stripUrls(input.summary);
    usedSummary = true;
  } else if (available > 0 && graphemeLength(shortCombined) <= available) {
    body = shortCombined;
  } else {
    body = fallbackBlueskySummary(shortBody || cleanTitle, Math.max(1, available));
  }

  if (url && body.includes(url)) body = body.replace(url, '').trim();

  const linked = appendBlueskyLinkLabel({
    body,
    url,
    language: input.language,
    maxGraphemes: max,
  });

  return {
    text: linked.text,
    body: linked.body,
    usedSummary,
    truncated: linked.truncated,
    linkLabel: linked.label,
    facets: linked.facets,
  };
}

/**
 * Build a short fallback post from already-normalized content, used by tests
 * and by callers that do not need the async summary provider.
 */
export function composeBlueskyPostFromContent(
  content: FlowContent,
  summary?: string | null
): BlueskyPost {
  return composeBlueskyPost({
    title: content.showTitle ? content.title : null,
    bodyText: content.bodyText,
    language: content.language,
    flowUrl: content.canonicalUrl,
    summary,
  });
}
