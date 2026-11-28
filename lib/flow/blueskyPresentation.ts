/**
 * One deterministic editorial representation for a Flow → Bluesky post.
 *
 * The post text, external-card copy, destination, image and ALT are resolved
 * together so each element can be checked against the others before anything
 * is uploaded or published. This module is pure: it performs no network or
 * database work and is shared by publication, tests and previews.
 */

import {
  FLOW_SITE_URL,
  graphemeLength,
  isTechnicalText,
  truncateGraphemes,
  type FlowContent,
  type FlowContentType,
  type FlowImage,
  type FlowLanguage,
  type FlowLink,
} from './content';
import {
  appendBlueskyLinkLabel,
  BLUESKY_MAX_GRAPHEMES,
  fallbackBlueskySummary,
  fitBlueskyPostText,
  resolveBlueskyShareUrl,
  stripBlueskyUrls,
  type BlueskyLinkFacet,
} from './blueskyPost';
import { resolveFlowMetadataFromContent } from './metadata';

export type BlueskyPresentationMode = 'note' | 'article' | 'visual' | 'link';
export type BlueskyEmbedType = 'external' | 'images';

export type BlueskyNativeImage = {
  url: string;
  alt: string;
};

export type BlueskyPresentation = {
  postText: string;
  postBody: string;
  /** Link facets for labels only. Card destinations are carried by the embed. */
  linkFacets: BlueskyLinkFacet[];
  /** Localized label used by the visible text link, if one was needed. */
  linkLabel: string | null;
  cardTitle: string;
  cardDescription: string | null;
  cardImage: string | null;
  imageAlt: string | null;
  destinationUrl: string;
  flowUrl: string;
  sourceUrl: string | null;
  contentType: FlowContentType;
  language: FlowLanguage;
  presentationMode: BlueskyPresentationMode;
  embedType: BlueskyEmbedType;
  /** First native image, kept for callers that only need one visual. */
  nativeImageUrl: string | null;
  /** Native images with their ALT text (at most four, the Bluesky limit). */
  nativeImages: BlueskyNativeImage[];
  cardImageSource:
    | 'content-image'
    | 'video-thumbnail'
    | 'link-preview'
    | 'generated-flow-card'
    | null;
  usedSummary: boolean;
  truncated: boolean;
};

export type BlueskyValidationIssue = {
  code: string;
  message: string;
};

export type BlueskyPresentationInput = {
  content: FlowContent;
  summary?: string | null;
  flowUrl?: string | null;
  maxGraphemes?: number;
};

const MAX_CARD_TITLE = 200;
const MAX_CARD_DESCRIPTION = 300;
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const MARKDOWN_PATTERN = /(?:\*\*|__|##|`|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\))/;

const TYPE_LABELS: Record<BlueskyPresentationMode, Record<FlowLanguage, string>> = {
  note: { ru: 'Заметка', en: 'Note' },
  article: { ru: 'Статья', en: 'Article' },
  visual: { ru: 'Фото', en: 'Photo' },
  link: { ru: 'Ссылка', en: 'Link' },
};

const PLACEHOLDER_ALT =
  /^(?:alt|image|photo|picture|img|thumbnail|фото|изображение|картинка|flow image|flow photo)(?:\s*[#-]?\d+)?$/i;

const GENERIC_FALLBACK_DESCRIPTIONS = new Set([
  'заметка антона меркурова в flow.',
  'a note by anton merkurov on flow.',
  'публикация антона меркурова в flow.',
  'a publication by anton merkurov on flow.',
  'ссылка, отобранная антоном меркуровым.',
  'a link selected by anton merkurov.',
  'фотография антона меркурова в flow.',
  'a photograph by anton merkurov on flow.',
  'видео в flow антона меркурова.',
  'a video on anton merkurov’s flow.',
  'цитата в flow антона меркурова.',
  'a quote on anton merkurov’s flow.',
]);

const ALLOWED_CARD_LABELS = new Set([
  ...Object.values(TYPE_LABELS).flatMap((labels) => [labels.ru, labels.en]),
  'Видео',
  'Video',
  'Цитата',
  'Quote',
]);

function isPlaceholderCardTitle(value: string): boolean {
  const title = oneLine(value);
  if (!title) return true;
  if (ALLOWED_CARD_LABELS.has(title)) return false;
  return isHttpUrl(title) || isTechnicalText(title);
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Remove Markdown/HTML artifacts while preserving readable paragraphs. */
export function cleanBlueskyText(value: string | null | undefined): string {
  if (!value) return '';

  return value
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_~`]+/g, '')
    .replace(URL_PATTERN, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeForComparison(value: string): string {
  return stripBlueskyUrls(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordSet(value: string): Set<string> {
  return new Set(normalizeForComparison(value).split(' ').filter(Boolean));
}

function normalizedStartsWith(value: string, prefix: string): boolean {
  const a = normalizeForComparison(prefix);
  const b = normalizeForComparison(value);
  if (!a || !b) return false;
  return b === a || b.startsWith(`${a} `);
}

/** Exact and deterministic near-duplicate detection for presentation text. */
export function isBlueskyDuplicate(first: string, second: string): boolean {
  const a = normalizeForComparison(first);
  const b = normalizeForComparison(second);

  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 24 && b.length >= 24 && (a.includes(b) || b.includes(a))) {
    return true;
  }

  const left = wordSet(first);
  const right = wordSet(second);
  if (left.size < 5 || right.size < 5) return false;

  let overlap = 0;
  for (const word of left) {
    if (right.has(word)) overlap += 1;
  }

  return overlap / Math.min(left.size, right.size) >= 0.8;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function containsRawUrl(value: string): boolean {
  return /(?:https?:\/\/|www\.)[^\s<>"']+/i.test(value);
}

function isFlowUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    const flowHost = new URL(FLOW_SITE_URL).hostname.replace(/^www\./i, '').toLowerCase();
    return host === flowHost && /^\/flow(?:\/|$)/.test(url.pathname);
  } catch {
    return false;
  }
}

function meaningfulTitle(value: string | null | undefined): string {
  const candidate = oneLine(cleanBlueskyText(value));
  return candidate && !isTechnicalText(candidate) && !isHttpUrl(candidate) ? candidate : '';
}

/**
 * A title may be used as post copy only when it was chosen by the author or a
 * real source. Generated/body/fallback titles stay in the card and never
 * become invented post text.
 */
function bodyTitle(content: FlowContent): string {
  if (!content.showTitle) return '';
  return meaningfulTitle(content.title);
}

function isMeaningfulAlt(value: string | null | undefined): value is string {
  const candidate = oneLine(cleanBlueskyText(value));
  if (!candidate) return false;
  if (PLACEHOLDER_ALT.test(candidate)) return false;
  if (isTechnicalText(candidate)) return false;
  if (isHttpUrl(candidate)) return false;
  if (/^(?:storage|media|uploads?)\//i.test(candidate)) return false;
  return candidate.length >= 3;
}

function resolveImageAlt(
  content: FlowContent,
  image: FlowImage | null,
  options: { includeContentMetadata?: boolean } = {}
): string | null {
  if (!image) return null;

  const metadata = content.metadata;
  const candidates = [
    image.alt,
    image.caption,
    ...(options.includeContentMetadata === false
      ? []
      : [
          textValue(metadata.image_alt),
          textValue(metadata.imageAlt),
          textValue(metadata.alt),
          textValue(metadata.caption),
        ]),
  ];

  for (const candidate of candidates) {
    if (isMeaningfulAlt(candidate)) {
      return truncateGraphemes(oneLine(candidate), 200).trim();
    }
  }

  return null;
}

/** Resolve up to four native images, each with its own real ALT text. */
export function resolveBlueskyNativeImages(content: FlowContent): BlueskyNativeImage[] {
  const images: BlueskyNativeImage[] = [];
  const seen = new Set<string>();

  for (const [index, image] of content.images.entries()) {
    if (images.length >= 4) break;
    if (!image.url || seen.has(image.url)) continue;

    const alt = resolveImageAlt(content, image, {
      includeContentMetadata: index === 0,
    });

    if (!alt) continue;

    seen.add(image.url);
    images.push({ url: image.url, alt });
  }

  return images;
}

export function resolveBlueskyPresentationMode(content: FlowContent): BlueskyPresentationMode {
  // A publication explicitly authored as a photo stays a photo even when its
  // caption is long enough for the generic resolver to treat it as an article.
  if (content.rawType === 'photo' && content.images.length > 0) {
    return 'visual';
  }
  if (content.contentType === 'photo' || content.contentType === 'video') {
    return 'visual';
  }
  if (content.contentType === 'link' || content.contentType === 'quote') {
    return 'link';
  }
  if (content.contentType === 'article') return 'article';
  if (content.contentType === 'note') return 'note';

  if (content.videos.length > 0) return 'visual';

  const hasExternalLink = content.links.some((link) => !link.inBody && !isFlowUrl(link.url));
  if (content.images.length > 0 && !hasExternalLink && content.bodyText.trim().length <= 350) {
    return 'visual';
  }

  if (hasExternalLink) return 'link';
  if (content.bodyText.trim().length > 350) return 'article';
  return 'note';
}

function typeLabel(mode: BlueskyPresentationMode, language: FlowLanguage): string {
  return TYPE_LABELS[mode][language];
}

function visualLabel(content: FlowContent): string {
  if (content.contentType === 'video' || content.videos.length > 0) {
    return content.language === 'ru' ? 'Видео' : 'Video';
  }
  return content.language === 'ru' ? 'Фото' : 'Photo';
}

function linkLabel(content: FlowContent, link: FlowLink | null): string {
  if (content.contentType === 'quote') {
    return content.language === 'ru' ? 'Цитата' : 'Quote';
  }

  const site = oneLine(link?.siteName || link?.domain || '');
  return site && !isTechnicalText(site) ? site : typeLabel('link', content.language);
}

function resolveCardTitle(input: {
  preferred: string | null | undefined;
  fallback: string;
  postBody: string;
}): string {
  const preferred = oneLine(cleanBlueskyText(input.preferred));

  if (
    preferred &&
    !isTechnicalText(preferred) &&
    !isHttpUrl(preferred) &&
    !isBlueskyDuplicate(preferred, input.postBody) &&
    !normalizedStartsWith(input.postBody, preferred)
  ) {
    return truncateGraphemes(preferred, MAX_CARD_TITLE).trim();
  }

  return truncateGraphemes(oneLine(input.fallback), MAX_CARD_TITLE).trim();
}

function resolveCardDescription(input: {
  candidates: Array<string | null | undefined>;
  postBody: string;
  cardTitle: string;
}): string | null {
  for (const raw of input.candidates) {
    const candidate = oneLine(cleanBlueskyText(raw));
    if (!candidate || isHttpUrl(candidate) || isTechnicalText(candidate)) continue;
    if (GENERIC_FALLBACK_DESCRIPTIONS.has(candidate.toLowerCase())) continue;
    if (isBlueskyDuplicate(candidate, input.postBody)) continue;
    if (isBlueskyDuplicate(candidate, input.cardTitle)) continue;
    return truncateGraphemes(candidate, MAX_CARD_DESCRIPTION).trim();
  }

  return null;
}

function sentenceParts(value: string): string[] {
  const matches = value.match(/[^.!?…]+[.!?…]+(?:["'»”)]*)?/g);
  return (matches ?? [value]).map((part) => part.trim()).filter(Boolean);
}

function removeTitleSentences(value: string, title: string): string {
  if (!value || !title) return value;

  const kept = sentenceParts(value).filter((sentence) => !isBlueskyDuplicate(sentence, title));

  return kept.join(' ').trim();
}

function prepareSummary(summary: string | null | undefined, title: string): string {
  const clean = oneLine(cleanBlueskyText(summary));
  if (!clean) return '';
  return removeTitleSentences(clean, title);
}

function articleBody(content: FlowContent, summary: string | null | undefined): string {
  const title = meaningfulTitle(content.title);
  const cleanedSummary = prepareSummary(summary, title);
  if (cleanedSummary) return cleanedSummary;

  const body = removeTitleSentences(cleanBlueskyText(content.bodyText), title);
  if (body) {
    return graphemeLength(body) <= 220 ? body : fallbackBlueskySummary(body, 220);
  }

  const description = oneLine(cleanBlueskyText(content.description));
  if (description && !isBlueskyDuplicate(description, title)) return description;

  return bodyTitle(content);
}

function noteOrVisualBody(
  content: FlowContent,
  image: FlowImage | null,
  summary: string | null | undefined
): string {
  const body = cleanBlueskyText(content.bodyText);
  if (body) {
    return graphemeLength(body) <= 260
      ? body
      : prepareSummary(summary, '') || fallbackBlueskySummary(body, 220);
  }

  const caption = oneLine(cleanBlueskyText(image?.caption));
  if (caption) return caption;

  const title = bodyTitle(content);
  return title && !ALLOWED_CARD_LABELS.has(oneLine(title)) ? title : '';
}

function authoredTitle(content: FlowContent): string {
  if (!content.showTitle) return '';
  if (content.titleSource !== 'manual' && content.titleSource !== 'heading') return '';
  return meaningfulTitle(content.title);
}

function linkBody(content: FlowContent, link: FlowLink | null): string {
  const body = cleanBlueskyText(content.bodyText);
  if (body) {
    return graphemeLength(body) <= 260 ? body : fallbackBlueskySummary(body, 220);
  }

  // Source titles belong to the native card. Only an authored title that the
  // card will not show is allowed to become post text.
  const title = authoredTitle(content);
  const sourceTitle = meaningfulTitle(link?.title);

  return title && !isBlueskyDuplicate(title, sourceTitle) ? title : '';
}

function buildPostText(input: {
  body: string;
  flowUrl: string;
  language: FlowLanguage;
  max: number;
  includeTextLink: boolean;
  title?: string | null;
}): {
  text: string;
  body: string;
  linkLabel: string | null;
  linkFacets: BlueskyLinkFacet[];
  truncated: boolean;
} {
  if (input.includeTextLink) {
    const linked = appendBlueskyLinkLabel({
      body: input.body,
      title: input.title,
      url: input.flowUrl,
      language: input.language,
      maxGraphemes: input.max,
    });

    return {
      text: linked.text,
      body: linked.body,
      linkLabel: linked.label,
      linkFacets: linked.facets,
      truncated: linked.truncated,
    };
  }

  const fitted = fitBlueskyPostText(input.body, input.max, input.title);
  return {
    text: fitted.text,
    body: fitted.body,
    linkLabel: null,
    linkFacets: [],
    truncated: fitted.truncated,
  };
}

function externalSource(
  content: FlowContent,
  flowUrl: string
): { link: FlowLink | null; url: string | null } {
  const links = content.links.filter(
    (link) => link.url && !isFlowUrl(link.url) && link.url !== flowUrl
  );
  const link = links.find((entry) => !entry.inBody) ?? links[0] ?? null;
  const sourceUrl =
    link?.url ?? (content.sourceUrl && !isFlowUrl(content.sourceUrl) ? content.sourceUrl : null);

  return { link, url: sourceUrl };
}

function generatedCardUrl(content: FlowContent): string | null {
  const metadata = resolveFlowMetadataFromContent(content);
  return metadata.isGeneratedCard ? metadata.previewImage : null;
}

function firstLinkImage(content: FlowContent): string | null {
  return content.links.find((link) => link.image)?.image ?? null;
}

/**
 * Build the complete final Bluesky presentation. Deterministic for identical
 * content, summary and URL.
 */
export function buildBlueskyPresentation(input: BlueskyPresentationInput): BlueskyPresentation {
  const content = input.content;
  const max = input.maxGraphemes ?? BLUESKY_MAX_GRAPHEMES;
  const flowUrl =
    input.flowUrl?.trim() ||
    resolveBlueskyShareUrl({
      canonicalUrl: content.canonicalUrl,
      id: content.id,
    });
  const mode = resolveBlueskyPresentationMode(content);
  const firstImage = content.images[0] ?? null;
  const firstVideo = content.videos[0] ?? null;
  const generatedCard = generatedCardUrl(content);
  const source = mode === 'link' ? externalSource(content, flowUrl) : null;

  const nativeImages =
    mode === 'visual' && content.contentType !== 'video' && content.videos.length === 0
      ? resolveBlueskyNativeImages(content)
      : [];
  const useNativeImage = nativeImages.length > 0;
  const imageAlt = nativeImages[0]?.alt ?? null;

  let postBody = '';
  let titleForText: string | null = null;
  let preferredCardTitle = '';
  let cardTitleFallback = '';
  let cardDescriptionCandidates: Array<string | null | undefined> = [];
  let cardImage: string | null = null;
  let cardImageSource: BlueskyPresentation['cardImageSource'] = null;
  let destinationUrl = flowUrl;
  let sourceUrl = content.sourceUrl;
  let usedSummary = false;

  if (mode === 'link') {
    destinationUrl = source?.url ?? flowUrl;
    sourceUrl = source?.url ?? content.sourceUrl;
    postBody = linkBody(content, source?.link ?? null);
    preferredCardTitle = source?.link?.title ?? content.title;
    cardTitleFallback = linkLabel(content, source?.link ?? null);
    cardDescriptionCandidates = [source?.link?.description, content.description];
    cardImage = source?.link?.image ?? null;
    cardImageSource = cardImage ? 'link-preview' : null;
  } else if (mode === 'article') {
    const preparedSummary = prepareSummary(input.summary, meaningfulTitle(content.title));
    usedSummary = Boolean(preparedSummary);
    postBody = articleBody(content, input.summary);
    preferredCardTitle = content.title;
    cardTitleFallback = typeLabel('article', content.language);
    cardDescriptionCandidates = [content.description];
    cardImage = firstImage?.url ?? firstLinkImage(content) ?? generatedCard;
    cardImageSource = firstImage?.url
      ? 'content-image'
      : firstLinkImage(content)
        ? 'link-preview'
        : generatedCard
          ? 'generated-flow-card'
          : null;
  } else if (mode === 'visual') {
    postBody = noteOrVisualBody(content, firstImage, input.summary);

    // A native image/video embed does not render the external card. When the
    // post chose an image embed, a title that is not already in the body must
    // become the first line of the text instead of disappearing with the card.
    if (useNativeImage) {
      const title = authoredTitle(content);
      if (title && !isBlueskyDuplicate(title, postBody)) {
        titleForText = title;
      }
    }

    preferredCardTitle = firstVideo?.title ?? content.title;
    cardTitleFallback = visualLabel(content);
    cardDescriptionCandidates = [content.description];

    if (content.contentType === 'video' || content.videos.length > 0) {
      cardImage = firstVideo?.thumbnail ?? generatedCard;
      cardImageSource = firstVideo?.thumbnail
        ? 'video-thumbnail'
        : generatedCard
          ? 'generated-flow-card'
          : null;
    } else {
      cardImage = firstImage?.url ?? generatedCard;
      cardImageSource = firstImage?.url
        ? 'content-image'
        : generatedCard
          ? 'generated-flow-card'
          : null;
    }
  } else {
    postBody = noteOrVisualBody(content, firstImage, input.summary);
    preferredCardTitle = content.title;
    cardTitleFallback = typeLabel('note', content.language);
    cardDescriptionCandidates = [content.description];
    cardImage = firstImage?.url ?? generatedCard;
    cardImageSource = firstImage?.url
      ? 'content-image'
      : generatedCard
        ? 'generated-flow-card'
        : null;
  }

  // The external card already links to the Flow item in normal card mode. A
  // visible label is only needed when the card points elsewhere (link posts)
  // or when there is no external card (native image embeds / empty text).
  const includeTextLink =
    (mode === 'link' && destinationUrl !== flowUrl) ||
    useNativeImage ||
    (!postBody.trim() && !titleForText);
  const text = buildPostText({
    body: postBody,
    title: titleForText,
    flowUrl,
    language: content.language,
    max,
    includeTextLink,
  });

  // Card copy is resolved against the final visible body, after title
  // insertion and truncation, so the title cannot appear twice and a truncated
  // body cannot produce stale duplicate checks. A native-image post has no
  // external card, so the title lives in the text and the unused card label
  // stays generic instead of repeating it.
  const cardTitle = useNativeImage
    ? cardTitleFallback
    : resolveCardTitle({
        preferred: preferredCardTitle,
        fallback: cardTitleFallback,
        postBody: text.body,
      });
  const cardDescription = resolveCardDescription({
    candidates: cardDescriptionCandidates,
    postBody: text.body,
    cardTitle,
  });

  return {
    postText: text.text,
    postBody: text.body,
    linkFacets: text.linkFacets,
    linkLabel: text.linkLabel,
    cardTitle,
    cardDescription,
    cardImage,
    imageAlt,
    destinationUrl,
    flowUrl,
    sourceUrl,
    contentType: content.contentType,
    language: content.language,
    presentationMode: mode,
    embedType: useNativeImage ? 'images' : 'external',
    nativeImageUrl: nativeImages[0]?.url ?? null,
    nativeImages,
    cardImageSource,
    usedSummary,
    truncated: text.truncated,
  };
}

/**
 * Pre-publication validation. A caller must refuse to publish when this
 * returns any issue.
 */
export function validateBlueskyPresentation(
  presentation: BlueskyPresentation,
  options: { maxGraphemes?: number } = {}
): BlueskyValidationIssue[] {
  const issues: BlueskyValidationIssue[] = [];
  const max = options.maxGraphemes ?? BLUESKY_MAX_GRAPHEMES;

  if (!presentation.postText.trim()) {
    issues.push({ code: 'empty_post', message: 'Bluesky post text is empty.' });
  }

  if (graphemeLength(presentation.postText) > max) {
    issues.push({
      code: 'text_too_long',
      message: `Bluesky post is ${graphemeLength(presentation.postText)} graphemes; maximum is ${max}.`,
    });
  }

  if (MARKDOWN_PATTERN.test(presentation.postText)) {
    issues.push({
      code: 'literal_markdown',
      message: 'Bluesky post text contains literal Markdown markers.',
    });
  }

  if (containsRawUrl(presentation.postText)) {
    issues.push({
      code: 'raw_url_in_text',
      message: 'Bluesky post text must not contain a naked http(s) URL.',
    });
  }

  const linkFacets = presentation.linkFacets ?? [];
  const label = presentation.linkLabel?.trim() ?? '';
  const requiresTextLink =
    presentation.embedType === 'images' ||
    (presentation.presentationMode === 'link' &&
      presentation.destinationUrl !== presentation.flowUrl);

  if (label && linkFacets.length === 0) {
    issues.push({
      code: 'missing_link_facet',
      message: `Bluesky link label "${label}" has no link facet.`,
    });
  }

  if (!label && linkFacets.length > 0) {
    issues.push({
      code: 'missing_link_label',
      message: 'Bluesky link facets exist without a visible label.',
    });
  }

  if (label && graphemeLength(label) > max) {
    issues.push({
      code: 'link_label_too_long',
      message: `Bluesky link label is ${graphemeLength(label)} graphemes; maximum is ${max}.`,
    });
  }

  if (linkFacets.length > 0) {
    const bytes = new TextEncoder().encode(presentation.postText);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const sorted = [...linkFacets].sort((a, b) => a.index.byteStart - b.index.byteStart);
    let previousEnd = -1;

    for (const facet of sorted) {
      const start = facet?.index?.byteStart;
      const end = facet?.index?.byteEnd;

      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end > bytes.length ||
        start >= end
      ) {
        issues.push({
          code: 'invalid_link_facet_index',
          message: 'Bluesky link facet index is outside the UTF-8 post text.',
        });
        continue;
      }

      if (start < previousEnd) {
        issues.push({
          code: 'overlapping_link_facets',
          message: 'Bluesky link facets overlap.',
        });
      }
      previousEnd = Math.max(previousEnd, end);

      let visible = '';
      try {
        visible = decoder.decode(bytes.subarray(start, end));
      } catch {
        issues.push({
          code: 'invalid_link_facet_boundary',
          message: 'Bluesky link facet splits a UTF-8 character.',
        });
        continue;
      }

      if (label && visible !== label) {
        issues.push({
          code: 'link_facet_label_mismatch',
          message: `Bluesky link facet shows "${visible}" instead of "${label}".`,
        });
      }

      if (!visible.trim() || containsRawUrl(visible)) {
        issues.push({
          code: 'invalid_link_facet_label',
          message: 'Bluesky link facet must show a readable label, not a URL.',
        });
      }

      const links = (Array.isArray(facet.features) ? facet.features : []).filter(
        (feature) => feature?.$type === 'app.bsky.richtext.facet#link'
      );

      if (links.length === 0) {
        issues.push({
          code: 'missing_link_feature',
          message: 'Bluesky link facet has no link feature.',
        });
        continue;
      }

      for (const feature of links) {
        if (!isHttpUrl(feature.uri)) {
          issues.push({
            code: 'invalid_link_facet_uri',
            message: `Bluesky link facet URI is invalid: ${feature.uri}`,
          });
        } else if (feature.uri !== presentation.flowUrl) {
          issues.push({
            code: 'wrong_link_facet_destination',
            message: `Bluesky link facet points to ${feature.uri}, expected ${presentation.flowUrl}.`,
          });
        }
      }
    }

    if (
      requiresTextLink &&
      !linkFacets.some((facet) =>
        facet.features.some(
          (feature) =>
            feature.$type === 'app.bsky.richtext.facet#link' && feature.uri === presentation.flowUrl
        )
      )
    ) {
      issues.push({
        code: 'missing_flow_link',
        message: 'This presentation needs a visible link to the exact Flow item.',
      });
    }
  } else if (requiresTextLink) {
    issues.push({
      code: 'missing_flow_link',
      message: 'This presentation needs a visible link to the exact Flow item.',
    });
  }

  if (!isHttpUrl(presentation.destinationUrl)) {
    issues.push({
      code: 'invalid_destination_url',
      message: `Bluesky destination URL is invalid: ${presentation.destinationUrl}`,
    });
  }

  if (!isHttpUrl(presentation.flowUrl)) {
    issues.push({
      code: 'invalid_flow_url',
      message: `Flow URL is invalid: ${presentation.flowUrl}`,
    });
  }

  if (!presentation.cardTitle.trim()) {
    issues.push({
      code: 'missing_card_title',
      message: 'Bluesky external card has no title.',
    });
  }

  if (presentation.cardTitle && isPlaceholderCardTitle(presentation.cardTitle)) {
    issues.push({
      code: 'technical_card_title',
      message: `Bluesky card title is a technical placeholder: ${presentation.cardTitle}`,
    });
  }

  if (presentation.cardTitle && isBlueskyDuplicate(presentation.postBody, presentation.cardTitle)) {
    issues.push({
      code: 'duplicate_post_card_title',
      message: 'Bluesky post text duplicates the card title.',
    });
  }

  if (
    presentation.cardDescription &&
    isBlueskyDuplicate(presentation.postBody, presentation.cardDescription)
  ) {
    issues.push({
      code: 'duplicate_post_card_description',
      message: 'Bluesky post text duplicates the card description.',
    });
  }

  if (
    presentation.cardDescription &&
    isBlueskyDuplicate(presentation.cardTitle, presentation.cardDescription)
  ) {
    issues.push({
      code: 'duplicate_card_title_description',
      message: 'Bluesky card title duplicates the card description.',
    });
  }

  if (presentation.cardDescription && MARKDOWN_PATTERN.test(presentation.cardDescription)) {
    issues.push({
      code: 'literal_markdown_in_card',
      message: 'Bluesky card description contains literal Markdown markers.',
    });
  }

  if (presentation.embedType === 'images') {
    const images = presentation.nativeImages ?? [];

    if (images.length === 0) {
      issues.push({
        code: 'missing_native_image',
        message: 'Native-image mode has no image.',
      });
    }

    if (images.length > 4) {
      issues.push({
        code: 'too_many_native_images',
        message: 'Bluesky supports at most four images per embed.',
      });
    }

    for (const image of images) {
      if (!image.url || !isHttpUrl(image.url)) {
        issues.push({
          code: 'missing_native_image',
          message: 'Native-image mode has no valid image URL.',
        });
      }
      if (!image.alt?.trim()) {
        issues.push({
          code: 'missing_native_image_alt',
          message: 'Native-image mode has no meaningful ALT text.',
        });
      }
    }

    if (!presentation.imageAlt?.trim()) {
      issues.push({
        code: 'missing_native_image_alt',
        message: 'Native-image mode has no meaningful ALT text.',
      });
    }
  }

  if (presentation.cardImage && !isHttpUrl(presentation.cardImage)) {
    issues.push({
      code: 'invalid_card_image',
      message: `Bluesky card image URL is invalid: ${presentation.cardImage}`,
    });
  }

  if (presentation.imageAlt && PLACEHOLDER_ALT.test(presentation.imageAlt)) {
    issues.push({
      code: 'technical_image_alt',
      message: `Bluesky image ALT is a technical placeholder: ${presentation.imageAlt}`,
    });
  }

  return issues;
}
