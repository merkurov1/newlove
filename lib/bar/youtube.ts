/**
 * YouTube link handling for the bar TV. The owner pastes one link — a stream,
 * a video or a playlist — and the bar figures out what it is. Pure functions,
 * no network: a `live` path is recognised from the URL shape only.
 */

export type BarTvKind = 'video' | 'live' | 'playlist';

export type BarTvSource = {
  kind: BarTvKind;
  videoId: string | null;
  playlistId: string | null;
};

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

function cleanVideoId(value: string | null | undefined): string | null {
  if (!value) return null;
  const id = value.trim();
  return VIDEO_ID.test(id) ? id : null;
}

function cleanPlaylistId(value: string | null | undefined): string | null {
  if (!value) return null;
  const id = value.trim();
  return PLAYLIST_ID.test(id) ? id : null;
}

/**
 * Parse any YouTube link the owner might paste:
 * watch?v=, youtu.be/, /live/, /embed/, /shorts/, playlist?list=,
 * watch?v=&list= (playlist wins when both are present and list is a real
 * playlist; a video with a radio/mix list stays a video).
 */
export function parseYouTubeUrl(input: unknown): BarTvSource | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '');
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const listParam = cleanPlaylistId(url.searchParams.get('list'));
  // Radio/mix lists (RD…) are generated per viewer; treat them as no playlist.
  const playlistId = listParam && !listParam.startsWith('RD') ? listParam : null;

  if (host === 'youtu.be') {
    const videoId = cleanVideoId(segments[0]);
    if (videoId) return { kind: 'video', videoId, playlistId };
    return playlistId ? { kind: 'playlist', videoId: null, playlistId } : null;
  }

  const [head, second] = segments;

  if (head === 'live') {
    const videoId = cleanVideoId(second);
    return videoId ? { kind: 'live', videoId, playlistId: null } : null;
  }
  if (head === 'embed' && second === 'live_stream') {
    return null; // channel live embed needs a channel id we do not store
  }
  if (head === 'embed' || head === 'shorts' || head === 'v') {
    const videoId = cleanVideoId(second);
    if (videoId) return { kind: 'video', videoId, playlistId };
    return playlistId ? { kind: 'playlist', videoId: null, playlistId } : null;
  }
  if (head === 'playlist') {
    return playlistId ? { kind: 'playlist', videoId: null, playlistId } : null;
  }
  if (head === 'watch') {
    const videoId = cleanVideoId(url.searchParams.get('v'));
    if (playlistId && !videoId) return { kind: 'playlist', videoId: null, playlistId };
    if (videoId && playlistId) return { kind: 'playlist', videoId, playlistId };
    if (videoId) return { kind: 'video', videoId, playlistId: null };
    return null;
  }

  return playlistId ? { kind: 'playlist', videoId: null, playlistId } : null;
}

/**
 * Embed URL for the TV wall. Always starts muted (autoplay policy and bar
 * etiquette); controls only when the owner explicitly enabled them.
 */
export function youTubeEmbedUrl(
  source: BarTvSource,
  options: { controls: boolean }
): string | null {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1',
    controls: options.controls ? '1' : '0',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    iv_load_policy: '3',
  });
  if (source.playlistId) {
    params.set('list', source.playlistId);
    if (source.videoId) {
      return `https://www.youtube-nocookie.com/embed/${source.videoId}?${params.toString()}`;
    }
    params.set('listType', 'playlist');
    return `https://www.youtube-nocookie.com/embed?${params.toString()}`;
  }
  if (!source.videoId) return null;
  return `https://www.youtube-nocookie.com/embed/${source.videoId}?${params.toString()}`;
}
