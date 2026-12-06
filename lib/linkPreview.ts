import { parseUrl } from '@/lib/flow/parseUrl';

export interface LinkPreview {
  url: string;
  canonical_url?: string;
  title?: string;
  description?: string;
  image?: string;
  site_name?: string;
  provider?: 'youtube' | 'imdb' | 'web';
  imdb?: import('./flow/imdb').ImdbMetadata | null;
}

export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  try {
    const data = await parseUrl(url);
    if (!data) return null;
    return {
      url: data.url,
      canonical_url: data.canonical_url,
      title: data.title ?? undefined,
      description: data.description ?? undefined,
      image: data.image ?? undefined,
      site_name: data.site_name ?? undefined,
      provider: data.provider,
      imdb: data.imdb ?? null,
    };
  } catch (e) {
    return null;
  }
}
