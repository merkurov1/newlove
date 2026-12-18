import { SITE_URL } from '@/lib/seo';
import {
  TALKS_DESCRIPTION,
  TALKS_IMAGE_ALT,
  TALKS_METADATA,
  TALKS_TITLE,
} from '../metadata';

describe('Pierrot bar metadata', () => {
  it('uses a bar-specific social card instead of the generic site preview', () => {
    const openGraph = TALKS_METADATA.openGraph;
    const image = Array.isArray(openGraph?.images) ? openGraph.images[0] : null;
    const imageUrl = typeof image === 'string' ? image : image?.url;

    expect(TALKS_METADATA.title).toEqual({ absolute: TALKS_TITLE });
    expect(openGraph).toMatchObject({
      title: TALKS_TITLE,
      description: TALKS_DESCRIPTION,
      url: `${SITE_URL}/talks`,
      siteName: 'Anton Merkurov',
      locale: 'ru_RU',
      type: 'website',
    });
    expect(image).toMatchObject({
      width: 1200,
      height: 630,
      alt: TALKS_IMAGE_ALT,
    });
    expect(imageUrl).toContain(`${SITE_URL}/og?`);
    expect(imageUrl).toContain('title=Pierrot');
    expect(TALKS_METADATA.twitter).toMatchObject({
      card: 'summary_large_image',
      title: TALKS_TITLE,
      description: TALKS_DESCRIPTION,
      images: [imageUrl],
    });
    expect(TALKS_METADATA.alternates?.canonical).toBe(`${SITE_URL}/talks`);
    expect(TALKS_METADATA.robots).toEqual({ index: false, follow: false });
  });
});
