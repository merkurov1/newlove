/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { parseYouTubeUrl, youTubeEmbedUrl } from '../youtube';

describe('parseYouTubeUrl', () => {
  it('recognises a plain video in every link shape', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?t=42',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'youtube.com/watch?v=dQw4w9WgXcQ',
    ]) {
      expect(parseYouTubeUrl(link)).toEqual({
        kind: 'video',
        videoId: 'dQw4w9WgXcQ',
        playlistId: null,
      });
    }
  });

  it('recognises a live stream link', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/live/abcDEF123_-')).toEqual({
      kind: 'live',
      videoId: 'abcDEF123_-',
      playlistId: null,
    });
  });

  it('recognises playlists, with or without a starting video', () => {
    expect(
      parseYouTubeUrl('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')
    ).toEqual({
      kind: 'playlist',
      videoId: null,
      playlistId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
    });
    expect(
      parseYouTubeUrl(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'
      )?.kind
    ).toBe('playlist');
  });

  it('ignores radio/mix lists and rejects non-YouTube links', () => {
    expect(
      parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')
    ).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ', playlistId: null });
    expect(parseYouTubeUrl('https://vimeo.com/12345')).toBeNull();
    expect(parseYouTubeUrl('not a link')).toBeNull();
    expect(parseYouTubeUrl('')).toBeNull();
    expect(parseYouTubeUrl(null)).toBeNull();
  });
});

describe('youTubeEmbedUrl', () => {
  it('starts muted, controls only when the owner enabled them', () => {
    const source = { kind: 'video' as const, videoId: 'dQw4w9WgXcQ', playlistId: null };
    expect(youTubeEmbedUrl(source, { controls: false })).toContain('mute=1');
    expect(youTubeEmbedUrl(source, { controls: false })).toContain('controls=0');
    expect(youTubeEmbedUrl(source, { controls: true })).toContain('controls=1');
  });

  it('embeds a playlist without a video id', () => {
    const url = youTubeEmbedUrl(
      { kind: 'playlist', videoId: null, playlistId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' },
      { controls: false }
    );
    expect(url).toContain('listType=playlist');
    expect(url).toContain('list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  });
});
