import { checkPokeRate, isFreshPresence, isValidSeatId } from '@/lib/bar/logic';
import {
  barJson,
  barServiceClient,
  displayNameForUser,
  getActiveBan,
  getBarUser,
  getMySeat,
  logBarError,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/talks/poke {seatId} — «тронуть за плечо»: no text, the recipient
 * sees it in GET /api/talks/state. At most once per 30s per ordered pair.
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as {
      seatId?: unknown;
    } | null;
    if (!payload || !isValidSeatId(payload.seatId)) {
      return barJson({ error: 'invalid_seat' }, 400);
    }

    const supabase = barServiceClient();

    if (await getActiveBan(supabase, user.id)) {
      return barJson({ error: 'banned' }, 403);
    }

    const mySeat = await getMySeat(supabase, user.id);
    if (!mySeat || !isFreshPresence(mySeat.last_seen_at, Date.now())) {
      return barJson({ error: 'not_seated' }, 403);
    }
    if (mySeat.id === payload.seatId) {
      return barJson({ error: 'self_poke' }, 400);
    }

    const { data: targetSeat, error: targetError } = await supabase
      .from('bar_seats')
      .select('id, user_id, last_seen_at')
      .eq('id', payload.seatId)
      .maybeSingle();
    if (targetError) throw targetError;
    if (
      !targetSeat?.user_id ||
      !isFreshPresence(targetSeat.last_seen_at as string | null, Date.now())
    ) {
      return barJson({ error: 'seat_empty' }, 404);
    }

    const { data: lastPoke, error: lastPokeError } = await supabase
      .from('bar_pokes')
      .select('created_at')
      .eq('from_user_id', user.id)
      .eq('to_user_id', targetSeat.user_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastPokeError) throw lastPokeError;

    const rate = checkPokeRate(
      lastPoke ? Date.parse(lastPoke.created_at as string) : null,
      Date.now()
    );
    if (!rate.allowed) {
      return barJson({ error: 'rate_limited', retryAfterMs: rate.retryAfterMs }, 429);
    }

    const { error: insertError } = await supabase.from('bar_pokes').insert({
      from_user_id: user.id,
      to_user_id: targetSeat.user_id,
      from_name: mySeat.display_name ?? displayNameForUser(user),
      to_seat_id: payload.seatId,
    });
    if (insertError) {
      const message =
        insertError && typeof insertError === 'object' && 'message' in insertError
          ? String((insertError as { message?: unknown }).message ?? '')
          : '';
      if (message.includes('rate_limited')) {
        return barJson({ error: 'rate_limited' }, 429);
      }
      throw insertError;
    }

    return barJson({ ok: true });
  } catch (error) {
    logBarError('poke', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
