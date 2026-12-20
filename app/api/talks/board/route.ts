import {
  checkBoardPostRate,
  displayNameForUser,
  isFreshPresence,
  isUuid,
} from '@/lib/bar/logic';
import {
  barJson,
  barServiceClient,
  formatBoardPost,
  getActiveBan,
  getBarUser,
  getMySeat,
  isAdminUser,
  logBarError,
  type BarBoardRow,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOARD_BODY_MAX = 500;
const NOTICE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const NEWS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * POST /api/talks/board {kind:'news'|'notice', body}
 * News is the owner's; a notice may be hung by any seated, non-banned guest
 * and hangs for three days. DELETE {id} removes your own post (owner: any).
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as {
      kind?: unknown;
      body?: unknown;
    } | null;
    const kind = payload?.kind === 'news' ? 'news' : payload?.kind === 'notice' ? 'notice' : null;
    const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
    if (!kind || !body) return barJson({ error: 'empty' }, 400);
    if (Array.from(body).length > BOARD_BODY_MAX) {
      return barJson({ error: 'too_long' }, 400);
    }

    const supabase = barServiceClient();
    if (await getActiveBan(supabase, user.id)) {
      return barJson({ error: 'banned' }, 403);
    }

    const admin = await isAdminUser(supabase, user);
    if (kind === 'news' && !admin) {
      return barJson({ error: 'forbidden' }, 403);
    }
    if (kind === 'notice' && !admin) {
      const seat = await getMySeat(supabase, user.id);
      if (!seat || !isFreshPresence(seat.last_seen_at, Date.now())) {
        return barJson({ error: 'not_seated' }, 403);
      }
    }

    const now = Date.now();
    const { data: recentPosts, error: recentError } = await supabase
      .from('bar_board_posts')
      .select('created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (recentError) throw recentError;

    const rate = checkBoardPostRate(
      ((recentPosts ?? []) as Array<{ created_at?: string }>).map((row) =>
        Date.parse(String(row.created_at ?? ''))
      ),
      now
    );
    if (!rate.allowed) {
      return barJson({ error: 'rate_limited', retryAfterMs: rate.retryAfterMs }, 429);
    }

    const { data, error } = await supabase
      .from('bar_board_posts')
      .insert({
        user_id: user.id,
        display_name: displayNameForUser(user),
        kind,
        body,
        expires_at: new Date(now + (kind === 'news' ? NEWS_TTL_MS : NOTICE_TTL_MS)).toISOString(),
      })
      .select('id, user_id, display_name, kind, body, created_at, expires_at')
      .single();
    if (error) {
      if (String((error as { message?: unknown }).message ?? '').includes('rate_limited')) {
        return barJson({ error: 'rate_limited' }, 429);
      }
      throw error;
    }

    return barJson({ ok: true, post: formatBoardPost(data as BarBoardRow, user.id) });
  } catch (error) {
    logBarError('board', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as { id?: unknown } | null;
    if (!isUuid(payload?.id)) return barJson({ error: 'invalid_message' }, 400);

    const supabase = barServiceClient();
    const { data: existing, error: readError } = await supabase
      .from('bar_board_posts')
      .select('id, user_id')
      .eq('id', payload.id)
      .maybeSingle();
    if (readError) throw readError;
    if (!existing) return barJson({ ok: true });

    const admin = await isAdminUser(supabase, user);
    if (!admin && existing.user_id !== user.id) {
      return barJson({ error: 'forbidden' }, 403);
    }

    const { error } = await supabase.from('bar_board_posts').delete().eq('id', payload.id);
    if (error) throw error;
    return barJson({ ok: true });
  } catch (error) {
    logBarError('board-delete', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
