import { after } from 'next/server';

import {
  MESSAGE_RETENTION_MS,
  pieroConfigFromEnv,
  pieroLimitStatus,
  shouldTriggerSilence,
} from '@/lib/bar/logic';
import { maybeTriggerSilencePiero } from '@/lib/bar/piero';
import {
  barJson,
  barServiceClient,
  displayNameForUser,
  formatMessage,
  formatSeat,
  getActiveBan,
  getBarUser,
  isAdminUser,
  logBarError,
  opportunisticCleanup,
  type BarMessageRow,
  type BarPieroStateRow,
  type BarSeatRow,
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

    const seats = (seatsResult.data ?? []) as BarSeatRow[];
    const pieroState = (pieroResult.data ?? null) as BarPieroStateRow | null;
    const occupied = seats.filter((seat) => seat.user_id !== null);
    const banned = ban !== null;
    const revealNames = user !== null && !banned;
    const mySeat = user
      ? (seats.find((seat) => seat.user_id === user.id) ?? null)
      : null;

    let messages: ReturnType<typeof formatMessage>[] = [];
    let lastMessageAtMs: number | null = null;
    if (revealNames) {
      const sinceIso = new Date(Date.now() - MESSAGE_RETENTION_MS).toISOString();
      const { data, error } = await supabase
        .from('bar_messages')
        .select('id, user_id, seat_id, kind, display_name, body, created_at')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      const rows = ((data ?? []) as BarMessageRow[]).reverse();
      messages = rows.map(formatMessage);
      const last = rows[rows.length - 1];
      lastMessageAtMs = last ? Date.parse(last.created_at) : null;
    } else if (occupied.length > 0) {
      // Silence detection still needs the last replica time even when the
      // caller may not see replicas; fetch only the timestamp.
      const { data } = await supabase
        .from('bar_messages')
        .select('created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      lastMessageAtMs = data ? Date.parse(data.created_at) : null;
    }

    let pokes: Array<{ id: string; fromName: string; createdAt: string }> = [];
    if (user && !banned && mySeat) {
      const sinceIso = new Date(Date.now() - 90_000).toISOString();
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

    const nowMs = Date.now();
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
          nowMs,
        ).limited
      : false;
    const generating =
      pieroState?.thinking === true &&
      pieroState.thinking_since !== null &&
      nowMs - Date.parse(pieroState.thinking_since) < 120_000;

    // Silence replica check (throttled inside; runs after the response).
    const hallSinceMs = occupied.reduce<number | null>((earliest, seat) => {
      if (!seat.taken_at) return earliest;
      const taken = Date.parse(seat.taken_at);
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
      seats: seats.map((seat) => formatSeat(seat, user?.id ?? null, revealNames)),
      messages,
      piero: {
        awake: occupied.length > 0,
        thinking: occupied.length > 0 && (limited || generating),
      },
      pokes,
      full: occupied.length >= seats.length && seats.length > 0,
    });
  } catch (error) {
    logBarError('state', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
