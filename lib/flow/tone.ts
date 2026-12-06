/**
 * A deterministic, dependency-free tint for a Flow publication.
 *
 * The final background is composed in CSS as a very small `color-mix` of this
 * colour into the paper (light) or the night paper (dark). The palette is
 * deliberately muted: the tint should be felt, not noticed.
 *
 * A DB column is not required. The seed is the publication id plus its cover
 * URL, so the same post always receives the same tone while a changed cover
 * gets a new one. Posts without a cover receive no tint at all.
 */
export const FLOW_TONES = [
  '#a56b4e',
  '#63775b',
  '#596f7d',
  '#866b7b',
  '#8e7a4f',
  '#6d7481',
  '#8a5d5d',
  '#5b7a73',
] as const;

export type FlowToneSource = {
  id?: string | null;
  slug?: string | null;
  images?: ReadonlyArray<{ url?: string | null }> | null;
  videos?: ReadonlyArray<{ thumbnail?: string | null }> | null;
  links?: ReadonlyArray<{ image?: string | null }> | null;
};

export function flowToneFor(seed: string | null | undefined): string | null {
  const value = seed?.trim();
  if (!value) return null;

  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return FLOW_TONES[(hash >>> 0) % FLOW_TONES.length];
}

export function flowCoverFor(item: FlowToneSource): string | null {
  return (
    item.images?.find((image) => Boolean(image.url))?.url ??
    item.videos?.find((video) => Boolean(video.thumbnail))?.thumbnail ??
    item.links?.find((link) => Boolean(link.image))?.image ??
    null
  );
}

/**
 * Returns a tone only when the publication actually has a cover. Without one
 * the stream keeps the plain paper background.
 */
export function flowToneForItem(item: FlowToneSource): string | null {
  const cover = flowCoverFor(item);
  if (!cover) return null;

  return flowToneFor([item.id, item.slug, cover].filter(Boolean).join('|'));
}
