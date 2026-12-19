import { parseYouTubeUrl } from '@/lib/bar/youtube';
import {
  barJson,
  barServiceClient,
  formatTv,
  getBarUser,
  isAdminUser,
  logBarError,
  type BarTvRow,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/talks/tv {url} | {clear:true} — owner only.
 * One pasted YouTube link: stream, video or playlist; kind is derived.
 * Guests never reach this route's write path and never see controls.
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const supabase = barServiceClient();
    if (!(await isAdminUser(supabase, user))) {
      return barJson({ error: 'forbidden' }, 403);
    }

    const payload = (await req.json().catch(() => null)) as {
      url?: unknown;
      clear?: unknown;
    } | null;

    const clear = payload?.clear === true;
    const source = clear ? null : parseYouTubeUrl(payload?.url);
    if (!clear && !source) {
      return barJson({ error: 'invalid_tv_url' }, 400);
    }

    const { data, error } = await supabase
      .from('bar_tv_state')
      .upsert({
        id: 1,
        kind: source?.kind ?? null,
        video_id: source?.videoId ?? null,
        playlist_id: source?.playlistId ?? null,
        source_url:
          !clear && typeof payload?.url === 'string' ? payload.url.trim().slice(0, 500) : null,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .select('id, kind, video_id, playlist_id, source_url, updated_at')
      .single();
    if (error) throw error;

    return barJson({ ok: true, tv: formatTv(data as BarTvRow) });
  } catch (error) {
    logBarError('tv', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
