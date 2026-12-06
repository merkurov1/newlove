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

export type ImdbMetadata = {
  id: string;
  url: string;
  title: string | null;
  year: number | null;
  endYear: number | null;
  type: string | null;
  typeLabel: string | null;
  rating: number | null;
  poster: string | null;
  description: string | null;
};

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
