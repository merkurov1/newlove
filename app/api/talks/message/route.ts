import { after } from 'next/server';

import {
  checkMessageRate,
  displayNameForUser,
  isPieroAddressed,
  validateGuestMessage,
} from '@/lib/bar/logic';
import { triggerPiero } from '@/lib/bar/piero';
import {
  barJson,
  barServiceClient,
  formatMessage,
  getActiveBan,
  getBarUser,
  getMySeat,
  logBarError,
  type BarMessageRow,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/talks/message {body} — a replica over the caller's seat.
 * ≤240 chars, burst ≤5 then 1 per 1.5s (429), seated non-banned only (403).
 * Addressing «Пьеро»/@Пьеро schedules his reply after the response.
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as {
      body?: unknown;
    } | null;
    const validation = validateGuestMessage(payload?.body);
    if (!validation.ok) {
      return barJson({ error: validation.error }, 400);
    }

    const supabase = barServiceClient();

    if (await getActiveBan(supabase, user.id)) {
      return barJson({ error: 'banned' }, 403);
    }

    const seat = await getMySeat(supabase, user.id);
    if (!seat) return barJson({ error: 'not_seated' }, 403);

    const { data: recent, error: recentError } = await supabase
      .from('bar_messages')
      .select('created_at')
      .eq('user_id', user.id)
      .eq('kind', 'guest')
      .order('created_at', { ascending: false })
      .limit(20);
    if (recentError) throw recentError;

    const rate = checkMessageRate(
      (recent ?? []).map((row) => Date.parse(row.created_at as string)),
      Date.now(),
    );
    if (!rate.allowed) {
      return barJson(
        { error: 'rate_limited', retryAfterMs: rate.retryAfterMs },
        429,
      );
    }

    const { data: inserted, error: insertError } = await supabase
      .from('bar_messages')
      .insert({
        user_id: user.id,
        seat_id: seat.id,
        kind: 'guest',
        display_name: seat.display_name ?? displayNameForUser(user),
        body: validation.body,
      })
      .select('id, user_id, seat_id, kind, display_name, body, created_at')
      .single();
    if (insertError) throw insertError;

    // Speaking counts as presence.
    const { error: touchError } = await supabase.rpc('bar_touch_seat', {
      p_user: user.id,
    });
    if (touchError) logBarError('message-touch', touchError);

    if (isPieroAddressed(validation.body)) {
      after(async () => {
        await triggerPiero('reply', { targetUserId: user.id });
      });
    }

    return barJson({
      ok: true,
      message: formatMessage(inserted as BarMessageRow),
    });
  } catch (error) {
    logBarError('message', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
