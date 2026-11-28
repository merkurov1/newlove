/**
 * Single Content Metadata Resolver for Flow.
 *
 * `generateMetadata`, the Open Graph image route, Twitter cards, Telegram,
 * Bluesky and both feeds read image/title/description decisions from here.
 */

import {
  FLOW_SITE_URL,
  truncateGraphemes,
  type FlowContent,
} from './content';

export type FlowSocialMetadata = {
  title: string;
  description: string;
  canonicalUrl: string;
  flowUrl: string;
  /** Explicit editorial cover only. `null` means the page has no cover. */
  coverImage: string | null;
  /** Social/card preview, with the existing fallbacks preserved. */
  previewImage: string;
  cardImage: string | null;
  imageAlt: string;
  imageWidth: number | null;
  imageHeight: number | null;
  imageType: string | null;
  isGeneratedCard: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
  contentType: FlowContent['contentType'];
  language: FlowContent['language'];
  version: string;
};

function generatedCardUrl(content: FlowContent): string {
  if (content.slug) {
    return `${FLOW_SITE_URL}/flow/${encodeURIComponent(
      content.slug
    )}/og?v=${encodeURIComponent(content.version)}`;
  }

  return `${FLOW_SITE_URL}/og?${new URLSearchParams({
    title: content.title,
    subtitle: 'Flow — Anton Merkurov',
  }).toString()}`;
}

type SelectedImage = {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  mime: string | null;
};

/**
 * Image priority:
 *   1. explicit editorial cover (never inferred from a gallery position)
 *   2. attached main image (metadata.images / media / legacy image fields)
 *   3. YouTube thumbnail when the publication is a video
 *   4. link-preview image
 *   5. branded generated card
 *
 * The first three stages may feed the social card. Only stage 1 may become the
 * Instant View cover/image_url.
 */
function selectImage(content: FlowContent): SelectedImage | null {
  const cover = content.cover;
  if (cover) {
    return {
      url: cover.url,
      alt: cover.alt ?? cover.caption,
      width: cover.width,
      height: cover.height,
      mime: cover.mime,
    };
  }

  const firstImage = content.images[0];
  if (firstImage) {
    return {
      url: firstImage.url,
      alt: firstImage.alt ?? firstImage.caption,
      width: firstImage.width,
      height: firstImage.height,
      mime: firstImage.mime,
    };
  }

  const firstVideo = content.videos[0];
  if (firstVideo?.thumbnail) {
    return {
      url: firstVideo.thumbnail,
      alt: firstVideo.title,
      width: firstVideo.thumbnailWidth,
      height: firstVideo.thumbnailHeight,
      mime: 'image/jpeg',
    };
  }

  const linkImage = content.links.find((link) => link.image)?.image;
  if (linkImage) {
    const matchingLink = content.links.find((link) => link.image === linkImage);
    return {
      url: linkImage,
      alt: matchingLink?.title ?? content.title,
      width: null,
      height: null,
      mime: null,
    };
  }

  return null;
}

export function resolveFlowMetadataFromContent(
  content: FlowContent
): FlowSocialMetadata {
  const selected = selectImage(content);
  const generated = generatedCardUrl(content);
  const coverImage = content.cover?.url ?? null;

  const previewImage = selected?.url ?? generated;
  const isGeneratedCard = !selected;
  const description = truncateGraphemes(content.description, 160).trim();

  return {
    title: truncateGraphemes(content.title, 160).trim(),
    description,
    canonicalUrl: content.canonicalUrl,
    flowUrl: content.canonicalUrl,
    coverImage,
    previewImage,
    cardImage: selected?.url ?? null,
    imageAlt: truncateGraphemes(
      selected?.alt ?? content.imageAlt ?? content.title,
      200
    ).trim(),
    imageWidth: isGeneratedCard ? 1200 : selected?.width ?? null,
    imageHeight: isGeneratedCard ? 630 : selected?.height ?? null,
    imageType: isGeneratedCard ? 'image/png' : selected?.mime ?? null,
    isGeneratedCard,
    publishedAt: content.publishedAt,
    updatedAt: content.updatedAt,
    contentType: content.contentType,
    language: content.language,
    version: content.version,
  };
}
