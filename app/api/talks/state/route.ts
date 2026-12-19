import { after } from 'next/server';

import {
  BAR_SEAT_COUNT,
  MESSAGE_RETENTION_MS,
  PIERO_THINKING_TIMEOUT_MS,
  POKE_VISIBLE_MS,
  isFreshPresence,
  isMessageVisible,
  pieroConfigFromEnv,
  pieroLimitStatus,
  shouldTriggerSilence,
} from '@/lib/bar/logic';
import { maybeTriggerSilencePiero } from '@/lib/bar/piero';
import {
  barJson,
  barServiceClient,
  displayNameForUser,
  formatBoardPost,
  formatMessage,
  formatSeat,
  formatTv,
  getActiveBan,
  getBarUser,
  isAdminUser,
  logBarError,
  opportunisticCleanup,
  type BarBoardRow,
  type BarMessageRow,
  type BarPieroStateRow,
  type BarSeatRow,
  type BarTvRow,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/talks/state — the polling contract for the bar front-end.
 * Unauthenticated: me=null, seats carry initials only (no names), no messages.
 * Banned: me.banned=true, no messages, no names.
 */
export async function GET(req: Request) {
  try {
    const supabase = barServiceClient();
    const user = await getBarUser(req);

    await opportunisticCleanup(supabase);

    const [seatsResult, pieroResult, ban] = await Promise.all([
      supabase
        .from('bar_seats')
        .select('id, user_id, display_name, taken_at, last_seen_at')
        .order('id', { ascending: true }),
      supabase.from('bar_piero_state').select('*').eq('id', 1).maybeSingle(),
      user ? getActiveBan(supabase, user.id) : Promise.resolve(null),
    ]);
    if (seatsResult.error) throw seatsResult.error;
    if (pieroResult.error) throw pieroResult.error;

    const nowMs = Date.now();
    const seats = (seatsResult.data ?? []) as BarSeatRow[];
    // Never expose a seat whose heartbeat already expired, even if the cleanup
    // RPC has not run yet. Treat stale rows as free for this snapshot.
    const effectiveSeats = seats.map((seat) =>
      seat.user_id !== null && !isFreshPresence(seat.last_seen_at, nowMs)
        ? {
            ...seat,
            user_id: null,
            display_name: null,
            taken_at: null,
            last_seen_at: null,
          }
        : seat
    );
    const pieroState = (pieroResult.data ?? null) as BarPieroStateRow | null;
    const occupied = effectiveSeats.filter((seat) => seat.user_id !== null);
    const banned = ban !== null;
    const revealNames = user !== null && !banned;
    const mySeat = user ? (effectiveSeats.find((seat) => seat.user_id === user.id) ?? null) : null;

    let messages: ReturnType<typeof formatMessage>[] = [];
    let lastMessageAtMs: number | null = null;
    const retentionSinceIso = new Date(nowMs - MESSAGE_RETENTION_MS).toISOString();
    if (revealNames) {
      const { data, error } = await supabase
        .from('bar_messages')
        .select('id, user_id, seat_id, kind, display_name, body, created_at')
        .gte('created_at', retentionSinceIso)
        .order('created_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      const rows = ((data ?? []) as BarMessageRow[]).reverse();
      const last = rows[rows.length - 1];
      const parsedLast = last ? Date.parse(last.created_at) : NaN;
      lastMessageAtMs = Number.isFinite(parsedLast) ? parsedLast : null;
      // Public replicas live for one minute. Older rows stay in the database
      // only as moderation context and must not leak back into the room.
      messages = rows.filter((row) => isMessageVisible(row.created_at, nowMs)).map(formatMessage);
    } else if (occupied.length > 0) {
      // Silence detection still needs the last replica time even when the
      // caller may not see replicas; fetch only the timestamp.
      const { data } = await supabase
        .from('bar_messages')
        .select('created_at')
        .gte('created_at', retentionSinceIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const parsedLast = data ? Date.parse(data.created_at) : NaN;
      lastMessageAtMs = Number.isFinite(parsedLast) ? parsedLast : null;
    }

    let pokes: Array<{ id: string; fromName: string; createdAt: string }> = [];
    if (user && !banned && mySeat) {
      const sinceIso = new Date(nowMs - POKE_VISIBLE_MS).toISOString();
      const { data, error } = await supabase
        .from('bar_pokes')
        .select('id, from_name, created_at')
        .eq('to_user_id', user.id)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: true })
        .limit(10);
      if (error) throw error;
      pokes = (data ?? []).map((poke) => ({
        id: poke.id as string,
        fromName: (poke.from_name as string | null) ?? 'Гость',
        createdAt: poke.created_at as string,
      }));
    }

    const config = pieroConfigFromEnv(process.env);
    const limited = pieroState
      ? pieroLimitStatus(
          {
            callsThisHour: pieroState.calls_this_hour,
            hourStartedAtMs: pieroState.hour_started_at
              ? Date.parse(pieroState.hour_started_at)
              : null,
            spentTodayUsd: Number(pieroState.spent_today_usd) || 0,
            day: pieroState.day,
          },
          config,
          nowMs
        ).limited
      : false;
    const thinkingSinceMs = pieroState?.thinking_since
      ? Date.parse(pieroState.thinking_since)
      : NaN;
    const generating =
      pieroState?.thinking === true &&
      Number.isFinite(thinkingSinceMs) &&
      nowMs - thinkingSinceMs < PIERO_THINKING_TIMEOUT_MS;

    // Silence replica check (throttled inside; runs after the response).
    const hallSinceMs = occupied.reduce<number | null>((earliest, seat) => {
      if (!seat.taken_at) return earliest;
      const taken = Date.parse(seat.taken_at);
      if (!Number.isFinite(taken)) return earliest;
      return earliest === null || taken < earliest ? taken : earliest;
    }, null);
    const lastSilenceAtMs = pieroState?.last_silence_at
      ? Date.parse(pieroState.last_silence_at)
      : null;
    if (
      shouldTriggerSilence({
        occupiedCount: occupied.length,
        lastMessageAtMs,
        hallSinceMs,
        lastSilenceAtMs,
        nowMs,
      })
    ) {
      const lastSilenceAtIso = pieroState?.last_silence_at ?? null;
      after(async () => {
        await maybeTriggerSilencePiero({
          occupiedCount: occupied.length,
          lastMessageAtMs,
          hallSinceMs,
          lastSilenceAtIso,
        });
      });
    }

    // TV wall + news/notice board. Tolerant by design: if the migration has
    // not been applied yet, the bar keeps working with an empty wall/board
    // instead of failing the whole state poll.
    let tv: ReturnType<typeof formatTv> = null;
    let board: ReturnType<typeof formatBoardPost>[] = [];
    try {
      const { data: tvRow, error: tvError } = await supabase
        .from('bar_tv_state')
        .select('id, kind, video_id, playlist_id, source_url, updated_at')
        .eq('id', 1)
        .maybeSingle();
      if (tvError) throw tvError;
      tv = formatTv((tvRow ?? null) as BarTvRow | null);
    } catch (error) {
      logBarError('state-tv', error);
    }
    if (revealNames) {
      try {
        const { data: boardRows, error: boardError } = await supabase
          .from('bar_board_posts')
          .select('id, user_id, display_name, kind, body, created_at, expires_at')
          .gte('expires_at', new Date(nowMs).toISOString())
          .order('created_at', { ascending: false })
          .limit(30);
        if (boardError) throw boardError;
        board = ((boardRows ?? []) as BarBoardRow[]).map((row) =>
          formatBoardPost(row, user?.id ?? null)
        );
      } catch (error) {
        logBarError('state-board', error);
      }
    }

    const awake = occupied.length > 0;
    return barJson({
      me: user
        ? {
            id: user.id,
            name: displayNameForUser(user),
            seatId: mySeat?.id ?? null,
            isAdmin: await isAdminUser(supabase, user),
            banned,
          }
        : null,
      seats: effectiveSeats.map((seat) => formatSeat(seat, user?.id ?? null, revealNames)),
      messages,
      piero: {
        awake,
        thinking: awake && !limited && generating,
        limited: awake && limited,
      },
      pokes,
      tv,
      board,
      full: seats.length > 0 ? occupied.length >= seats.length : occupied.length >= BAR_SEAT_COUNT,
    });
  } catch (error) {
    logBarError('state', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
