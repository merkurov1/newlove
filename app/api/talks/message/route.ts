import { after } from 'next/server';

import {
  checkMessageRate,
  displayNameForUser,
  isFreshPresence,
  isPieroAddressed,
  validateGuestMessage,
} from '@/lib/bar/logic';
import { triggerPiero } from '@/lib/bar/piero';
import { broadcastBarMessage } from '@/lib/bar/broadcast';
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

function insertErrorResponse(error: unknown): Response | null {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : String(error ?? '');
  if (message.includes('rate_limited')) {
    return barJson({ error: 'rate_limited' }, 429);
  }
  if (message.includes('banned')) {
    return barJson({ error: 'banned' }, 403);
  }
  if (message.includes('not_seated')) {
    return barJson({ error: 'not_seated' }, 403);
  }
  if (message.includes('message_too_long')) {
    return barJson({ error: 'too_long' }, 400);
  }
  if (message.includes('empty_message')) {
    return barJson({ error: 'empty' }, 400);
  }
  return null;
}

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
    if (!seat || !isFreshPresence(seat.last_seen_at, Date.now())) {
      return barJson({ error: 'not_seated' }, 403);
    }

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
      Date.now()
    );
    if (!rate.allowed) {
      return barJson({ error: 'rate_limited', retryAfterMs: rate.retryAfterMs }, 429);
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
    if (insertError) {
      const mapped = insertErrorResponse(insertError);
      if (mapped) return mapped;
      throw insertError;
    }

    // Speaking counts as presence.
    const { error: touchError } = await supabase.rpc('bar_touch_seat', {
      p_user: user.id,
    });
    if (touchError) logBarError('message-touch', touchError);

    const message = formatMessage(inserted as BarMessageRow);
    if (isPieroAddressed(validation.body)) {
      after(async () => {
        const broadcast = broadcastBarMessage(supabase, message);
        await triggerPiero('reply', { targetUserId: user.id });
        await broadcast;
      });
    } else {
      after(async () => {
        await broadcastBarMessage(supabase, message);
      });
    }

    return barJson({
      ok: true,
      message,
    });
  } catch (error) {
    logBarError('message', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
