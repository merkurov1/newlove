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

export type LinkPreviewStatus = "complete" | "partial" | "unavailable";

export type LinkPreview = {
  url?: string;
  title?: string;
  description?: string;
  image?: string;
  site_name?: string;
  favicon?: string;
  domain?: string;
  canonical_url?: string;
  preview_status?: LinkPreviewStatus;
};

export type FlowImageAttachment = {
  id: string;
  url: string;
  name: string;
  file?: File;
};

export type FlowLinkAttachment = {
  id: string;
  url: string;
  preview: LinkPreview;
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
