import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import {
  fetchChannelResource,
  fetchUploadsPage,
  fetchVideoDetails,
} from '@/lib/youtube/api';
import { getYouTubeDataApiKey } from '@/lib/youtube/config';
import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/heartandangel/videos');

/**
 * Public Heart & Angel video catalogue.
 *
 * Source of truth is the active youtube_project_bindings row for
 * project_slug='heart-and-angel' (the @heartandangel channel). Only the
 * channel id is read from the binding; OAuth tokens and connection rows are
 * never touched. Videos are fetched server-side with the YouTube Data API
 * key, so visitors need no OAuth and no secret reaches the browser.
 */

export type PublicVideo = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string;
  url: string;
};

export type VideosResult =
  | {
      ok: true;
      channelTitle: string | null;
      channelHandle: string | null;
      videos: PublicVideo[];
      nextPageToken: string | null;
    }
  | { ok: false; reason: 'unavailable' };

export const VIDEOS_PAGE_SIZE = 24;

function getSupabaseAdmin() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

async function resolveBoundChannel(): Promise<{
  channelId: string;
  uploadsPlaylistId: string | null;
  title: string | null;
  handle: string | null;
} | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data: binding, error: bindingError } = await supabase
    .from('youtube_project_bindings')
    .select('channel_id,channel_record_id')
    .eq('project_slug', 'heart-and-angel')
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (bindingError || !binding?.channel_id) return null;

  let uploadsPlaylistId: string | null = null;
  let title: string | null = null;
  let handle: string | null = null;

  if (binding.channel_record_id) {
    const { data: channel } = await supabase
      .from('youtube_channels')
      .select('title,handle,uploads_playlist_id')
      .eq('id', binding.channel_record_id)
      .maybeSingle();
    if (channel) {
      uploadsPlaylistId = channel.uploads_playlist_id ?? null;
      title = channel.title ?? null;
      handle = channel.handle ?? null;
    }
  }

  return {
    channelId: binding.channel_id,
    uploadsPlaylistId,
    title,
    handle,
  };
}

const readVideosPage = unstable_cache(
  async (pageToken: string | null): Promise<VideosResult> => {
    const apiKey = getYouTubeDataApiKey();
    if (!apiKey) return { ok: false, reason: 'unavailable' };

    const bound = await resolveBoundChannel();
    if (!bound) return { ok: false, reason: 'unavailable' };

    const auth = { apiKey };
    let uploadsPlaylistId = bound.uploadsPlaylistId;
    let channelTitle = bound.title;
    let channelHandle = bound.handle;

    if (!uploadsPlaylistId) {
      const resource = await fetchChannelResource(auth, bound.channelId);
      uploadsPlaylistId = resource.uploadsPlaylistId;
      channelTitle = channelTitle ?? resource.title;
      channelHandle = channelHandle ?? resource.handle;
    }
    if (!uploadsPlaylistId) return { ok: false, reason: 'unavailable' };

    const page = await fetchUploadsPage(auth, uploadsPlaylistId, {
      pageToken,
      maxResults: VIDEOS_PAGE_SIZE,
    });
    const details = await fetchVideoDetails(auth, page.videoIds);
    const byId = new Map(details.map((video) => [video.videoId, video]));

    const videos: PublicVideo[] = page.videoIds
      .map((videoId) => byId.get(videoId))
      .filter(
        (video): video is NonNullable<typeof video> =>
          Boolean(video) && video!.privacyStatus === 'public'
      )
      .map((video) => ({
        videoId: video.videoId,
        title: video.title,
        publishedAt: video.publishedAt,
        durationSeconds: video.durationSeconds,
        thumbnailUrl: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${video.videoId}`,
      }));

    return {
      ok: true,
      channelTitle,
      channelHandle,
      videos,
      nextPageToken: page.nextPageToken,
    };
  },
  ['heart-and-angel-videos'],
  { revalidate: 1800 }
);

export async function getVideosPage(
  pageToken?: string | null
): Promise<VideosResult> {
  try {
    return await readVideosPage(pageToken ?? null);
  } catch (error) {
    console.error('[videos] load error:', error);
    return { ok: false, reason: 'unavailable' };
  }
}

export async function getLatestVideo(): Promise<PublicVideo | null> {
  const result = await getVideosPage(null);
  return result.ok ? (result.videos[0] ?? null) : null;
}

export function formatDuration(totalSeconds: number | null): string | null {
  if (totalSeconds === null || !Number.isFinite(totalSeconds)) return null;
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  const ss = String(rest).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
