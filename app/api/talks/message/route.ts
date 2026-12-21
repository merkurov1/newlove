import { after } from 'next/server';

import {
  checkMessageRate,
  displayNameForUser,
  isFreshPresence,
  isPieroAddressed,
  isUuid,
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

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; message?: unknown };
  return (
    record.code === '23505' ||
    String(record.message ?? '').toLowerCase().includes('duplicate key')
  );
}

const MESSAGE_COLUMNS = 'id, user_id, seat_id, kind, display_name, body, created_at';

/**
 * Return an already-persisted guest message for an idempotent client retry.
 * The message id doubles as the idempotency key: the same clientId always maps
 * to the same row, so a lost HTTP response cannot create a duplicate.
 */
function respondWithExistingMessage(
  row: BarMessageRow,
  userId: string,
  body: string
): Response {
  if (row.user_id !== userId || row.kind !== 'guest' || row.body !== body) {
    return barJson({ error: 'client_id_conflict' }, 409);
  }
  return barJson({ ok: true, message: formatMessage(row) });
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
      clientId?: unknown;
    } | null;
    const validation = validateGuestMessage(payload?.body);
    if (!validation.ok) {
      return barJson({ error: validation.error }, 400);
    }
    let clientId: string | null = null;
    if (payload?.clientId !== undefined && payload?.clientId !== null && payload.clientId !== '') {
      if (!isUuid(payload.clientId)) {
        return barJson({ error: 'invalid_client_id' }, 400);
      }
      clientId = payload.clientId;
    }

    const supabase = barServiceClient();

    if (await getActiveBan(supabase, user.id)) {
      return barJson({ error: 'banned' }, 403);
    }

    const seat = await getMySeat(supabase, user.id);
    if (!seat || !isFreshPresence(seat.last_seen_at, Date.now())) {
      return barJson({ error: 'not_seated' }, 403);
    }

    // Idempotent retry check happens before rate limiting: retrying a message
    // whose response was lost must return the saved row, not consume quota.
    if (clientId) {
      const { data: existing, error: existingError } = await supabase
        .from('bar_messages')
        .select(MESSAGE_COLUMNS)
        .eq('id', clientId)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existing) {
        return respondWithExistingMessage(existing as BarMessageRow, user.id, validation.body);
      }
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
        ...(clientId ? { id: clientId } : {}),
        user_id: user.id,
        seat_id: seat.id,
        kind: 'guest',
        display_name: seat.display_name ?? displayNameForUser(user),
        body: validation.body,
      })
      .select(MESSAGE_COLUMNS)
      .single();
    if (insertError) {
      if (clientId && isDuplicateKeyError(insertError)) {
        const { data: raced, error: racedError } = await supabase
          .from('bar_messages')
          .select(MESSAGE_COLUMNS)
          .eq('id', clientId)
          .maybeSingle();
        if (racedError) throw racedError;
        if (raced) {
          return respondWithExistingMessage(raced as BarMessageRow, user.id, validation.body);
        }
      }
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
