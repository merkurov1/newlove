/** @jest-environment node */

import { originalFlowMedia } from '../ingest.server';

const PHOTO = 'https://cdn.merkurov.love/media/original.jpg';
const SECOND = 'https://cdn.merkurov.love/media/second.jpg';

describe('Flow ingestion of original media', () => {
  it('keeps attached photos and their alt text', () => {
    expect(
      originalFlowMedia({
        images: [PHOTO, { url: SECOND, alt: 'Второй кадр' }],
        media: [{ url: 'https://cdn.merkurov.love/media/third.jpg', kind: 'photo' }],
      })
    ).toEqual([
      { kind: 'photo', url: 'https://cdn.merkurov.love/media/third.jpg' },
      { kind: 'photo', url: PHOTO },
      { kind: 'photo', url: SECOND, alt: 'Второй кадр' },
    ]);
  });

  it('reads legacy attached image fields once', () => {
    expect(
      originalFlowMedia({
        image: PHOTO,
        images: [PHOTO, SECOND],
      })
    ).toEqual([
      { kind: 'photo', url: PHOTO },
      { kind: 'photo', url: SECOND },
    ]);
    expect(originalFlowMedia({ public_url: SECOND })).toEqual([{ kind: 'photo', url: SECOND }]);
  });

  it('rejects generated cards, placeholders, videos and unsafe URLs', () => {
    expect(
      originalFlowMedia({
        images: [
          { url: 'https://cdn.merkurov.love/generated.png', generated: true },
          { url: 'https://cdn.merkurov.love/og-card.png', isGeneratedCard: true },
          { url: 'https://cdn.merkurov.love/placeholder.png', placeholder: true },
          { url: 'https://cdn.merkurov.love/video.mp4', kind: 'video' },
          { url: 'https://cdn.merkurov.love/clip.mov' },
          'https://cdn.merkurov.love/audio.mp3',
          { url: 'https://cdn.merkurov.love/trailer.mp4', mime: 'video/mp4' },
          { url: 'javascript:alert(1)' },
          { url: PHOTO },
        ],
        og_image: 'https://cdn.merkurov.love/generated-og.png',
        previewImage: 'https://cdn.merkurov.love/preview.png',
      })
    ).toEqual([{ kind: 'photo', url: PHOTO }]);
  });

  it('keeps an explicit image MIME type even when the extension is unusual', () => {
    expect(
      originalFlowMedia({
        images: [{ url: 'https://cdn.merkurov.love/rendered.jpg', mime: 'image/jpeg' }],
      })
    ).toEqual([{ kind: 'photo', url: 'https://cdn.merkurov.love/rendered.jpg' }]);
  });

  it('returns no media for a missing or malformed metadata object', () => {
    expect(originalFlowMedia(null)).toEqual([]);
    expect(originalFlowMedia('not metadata')).toEqual([]);
    expect(originalFlowMedia({ images: 'not an array' })).toEqual([]);
  });
});
