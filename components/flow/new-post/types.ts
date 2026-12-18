export type YouTubeMetadata = {
  video_id?: string;
  title?: string;
  author_name?: string | null;
  author_url?: string | null;
  thumbnail_url?: string;
  thumbnail_width?: number | null;
  thumbnail_height?: number | null;
  provider_name?: string;
};

export type LinkPreviewProvider = "youtube" | "imdb" | "web";

/** Same shape the parse-url API returns; shared with the link card. */
export type ImdbMetadata = import("@/lib/flow/imdb").ImdbMetadata;

export type LinkPreview = {
  url?: string;
  canonical_url?: string;
  title?: string;
  description?: string;
  image?: string;
  image_width?: number | null;
  image_height?: number | null;
  site_name?: string;
  favicon?: string;
  domain?: string;
  provider?: LinkPreviewProvider;
  imdb?: ImdbMetadata | null;
};

export type FlowImageAttachment = {
  id: string;
  url: string;
  name: string;
  file?: File;
};

/**
 * How far link-preview parsing got for one attachment. This is composer-only
 * state: it is never serialized into `metadata.link_preview(s)`.
 *
 * - `loading` — request scheduled (debounced) or in flight; skeleton shown.
 * - `ready` — the parser returned real metadata (title/description/image).
 * - `partial` — the parser answered, but the page gave up nothing beyond its
 *   domain (the API's own fallback shape), so the card is mostly empty.
 * - `error` — the preview request itself failed; the URL is still attached.
 * - `fallback` — the author accepted publishing the bare link as-is.
 */
export type LinkPreviewStatus =
  | "loading"
  | "ready"
  | "partial"
  | "error"
  | "fallback";

export type FlowLinkAttachment = {
  id: string;
  url: string;
  preview: LinkPreview;
  status?: LinkPreviewStatus;
  /** Human-readable parser failure, shown only in the `error` state. */
  error?: string | null;
};

export type Item = {
  id: string;
  type: string;
  status: string;
  visibility: string;
  lang: string;
  slug: string | null;
  title: string | null;
  body_md: string | null;
  source_url?: string | null;
  ai_allowed?: boolean;
  rag_allowed?: boolean;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
  published_at?: string | null;
};

export type NewPostModalProps = {
  open: boolean;
  onClose: () => void;
  onCreated?: (item: Item, crosspost?: unknown) => void;
  itemId?: string | null;
  /** Language of the edition that opened the composer (EN/RU). */
  lang?: string | null;
};

export type SaveState =
  | "idle"
  | "creating"
  | "loading"
  | "saving"
  | "saved"
  | "publishing"
  | "clearing"
  | "error";
