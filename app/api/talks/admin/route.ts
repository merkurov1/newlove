import {
  BAR_SEAT_COUNT,
  PIERO_THINKING_TIMEOUT_MS,
  effectivePieroUsage,
  isBanActive,
  isFreshPresence,
  isUuid,
  pieroConfigFromEnv,
  pieroLimitStatus,
} from '@/lib/bar/logic';
import { isPieroModelConfigured } from '@/lib/bar/piero';
import {
  barJson,
  barServiceClient,
  logBarError,
  requireBarAdmin,
  safePublicName,
  type BarPieroStateRow,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Row = Record<string, unknown>;

function uniqueStrings(values: unknown[]): string[] {
  return Array.from(
    new Set(
      values.filter(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      )
    )
  );
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    const safe = safePublicName(value);
    if (safe) return safe;
  }
  return null;
}

/**
 * Admin only (ADMIN_USER_IDS or canonical public.users.role === 'ADMIN'):
 * GET  /api/talks/admin -> {reports, seats (occupied), bans, ops}
 * POST /api/talks/admin {action:'kick'|'ban'|'unban'|'resolve', ...}
 *
 * Report names and message context are resolved server-side. No email or
 * other private profile field is returned; only the public bar display name.
 */
export async function GET(req: Request) {
  try {
    const admin = await requireBarAdmin(req);
    if (!admin.ok) return barJson({ error: 'forbidden' }, 403);

    const supabase = barServiceClient();
    const [reportsResult, seatsResult, bansResult, pieroResult, recentResult] = await Promise.all([
      supabase.from('bar_reports').select('*').order('created_at', { ascending: false }).limit(100),
      supabase
        .from('bar_seats')
        .select('id, user_id, display_name, taken_at, last_seen_at')
        .not('user_id', 'is', null)
        .order('id', { ascending: true }),
      supabase.from('bar_bans').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('bar_piero_state').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('bar_messages')
        .select('id, kind, seat_id, display_name, body, created_at')
        .order('created_at', { ascending: false })
        .limit(12),
    ]);
    if (reportsResult.error) throw reportsResult.error;
    if (seatsResult.error) throw seatsResult.error;
    if (bansResult.error) throw bansResult.error;
    if (pieroResult.error) throw pieroResult.error;
    if (recentResult.error) logBarError('admin-recent', recentResult.error);

    const nowMs = Date.now();
    const reports = (reportsResult.data ?? []) as Row[];
    const seats = (seatsResult.data ?? []) as Row[];
    const bans = (bansResult.data ?? []) as Row[];
    const recentMessages = (recentResult.data ?? []) as Row[];
    const pieroState = (pieroResult.data ?? null) as BarPieroStateRow | null;

    const messageIds = uniqueStrings(reports.map((report) => report.message_id));
    const userIds = uniqueStrings([
      ...reports.map((report) => report.reporter_id),
      ...reports.map((report) => report.target_user_id),
      ...seats.map((seat) => seat.user_id),
      ...bans.map((ban) => ban.user_id),
    ]);

    const [messagesLookup, usersLookup] = await Promise.all([
      messageIds.length
        ? supabase
            .from('bar_messages')
            .select('id, user_id, seat_id, kind, display_name, body, created_at')
            .in('id', messageIds)
        : Promise.resolve({ data: [], error: null }),
      userIds.length
        ? supabase.from('users').select('id, name, username').in('id', userIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (messagesLookup.error) {
      logBarError('admin-report-messages', messagesLookup.error);
    }
    if (usersLookup.error) {
      logBarError('admin-report-users', usersLookup.error);
    }

    const reportMessageById = new Map<string, Row>();
    for (const row of (messagesLookup.data ?? []) as Row[]) {
      if (typeof row.id === 'string') reportMessageById.set(row.id, row);
    }

    const seatNameByUser = new Map<string, string>();
    for (const seat of seats) {
      if (typeof seat.user_id === 'string') {
        const name = safePublicName(seat.display_name);
        if (name) seatNameByUser.set(seat.user_id, name);
      }
    }
    const messageNameByUser = new Map<string, string>();
    for (const row of (messagesLookup.data ?? []) as Row[]) {
      if (typeof row.user_id === 'string') {
        const name = safePublicName(row.display_name);
        if (name && !messageNameByUser.has(row.user_id)) {
          messageNameByUser.set(row.user_id, name);
        }
      }
    }
    const userNameById = new Map<string, string>();
    for (const row of (usersLookup.data ?? []) as Row[]) {
      if (typeof row.id === 'string') {
        const name = safePublicName(row.name) ?? safePublicName(row.username);
        if (name) userNameById.set(row.id, name);
      }
    }

    const nameForUser = (userId: unknown): string | null => {
      if (typeof userId !== 'string') return null;
      return (
        seatNameByUser.get(userId) ??
        messageNameByUser.get(userId) ??
        userNameById.get(userId) ??
        null
      );
    };

    const formattedReports = reports.map((report) => {
      const message =
        typeof report.message_id === 'string'
          ? reportMessageById.get(report.message_id)
          : undefined;
      const reporterName = nameForUser(report.reporter_id);
      const targetName =
        nameForUser(report.target_user_id) ??
        firstString(report.message_display_name, message?.display_name);
      return {
        id: report.id,
        reporterId: report.reporter_id ?? null,
        reporterName,
        targetUserId: report.target_user_id ?? null,
        targetName,
        targetSeatId: report.target_seat_id ?? null,
        messageId: report.message_id ?? null,
        messageBody: firstString(report.message_body, message?.body),
        messageAuthorName:
          firstString(report.message_display_name, message?.display_name) ?? targetName,
        messageCreatedAt: report.message_created_at ?? message?.created_at ?? null,
        messageSeatId: message?.seat_id ?? report.target_seat_id ?? null,
        reason: report.reason ?? null,
        createdAt: report.created_at ?? null,
        resolvedAt: report.resolved_at ?? null,
        resolution: report.resolution ?? null,
      };
    });

    const formattedSeats = seats.map((seat) => {
      const userId = typeof seat.user_id === 'string' ? seat.user_id : null;
      return {
        id: seat.id,
        userId,
        name: nameForUser(userId),
        takenAt: seat.taken_at ?? null,
        lastSeenAt: seat.last_seen_at ?? null,
        fresh: isFreshPresence(
          typeof seat.last_seen_at === 'string' ? seat.last_seen_at : null,
          nowMs
        ),
      };
    });

    const formattedBans = bans.map((ban) => ({
      userId: ban.user_id,
      name: nameForUser(ban.user_id),
      until: ban.until ?? null,
      reason: ban.reason ?? null,
      createdAt: ban.created_at ?? null,
      active: isBanActive(typeof ban.until === 'string' ? ban.until : null, nowMs),
    }));

    const config = pieroConfigFromEnv(process.env);
    const effective = effectivePieroUsage(
      {
        callsThisHour: Number(pieroState?.calls_this_hour) || 0,
        hourStartedAtMs: pieroState?.hour_started_at
          ? Date.parse(pieroState.hour_started_at)
          : null,
        spentTodayUsd: Number(pieroState?.spent_today_usd) || 0,
        day: pieroState?.day ?? null,
      },
      nowMs
    );
    const limitStatus = pieroLimitStatus(
      {
        callsThisHour: Number(pieroState?.calls_this_hour) || 0,
        hourStartedAtMs: pieroState?.hour_started_at
          ? Date.parse(pieroState.hour_started_at)
          : null,
        spentTodayUsd: Number(pieroState?.spent_today_usd) || 0,
        day: pieroState?.day ?? null,
      },
      config,
      nowMs
    );
    const thinkingSinceMs = pieroState?.thinking_since
      ? Date.parse(pieroState.thinking_since)
      : NaN;
    const generating =
      pieroState?.thinking === true &&
      Number.isFinite(thinkingSinceMs) &&
      nowMs - thinkingSinceMs < PIERO_THINKING_TIMEOUT_MS;
    const occupiedFresh = formattedSeats.filter((seat) => seat.fresh).length;
    const awake = occupiedFresh > 0;

    return barJson({
      reports: formattedReports,
      seats: formattedSeats,
      bans: formattedBans,
      ops: {
        occupancy: {
          occupied: occupiedFresh,
          total: BAR_SEAT_COUNT,
        },
        sessions: {
          active: new Set(
            formattedSeats.filter((seat) => seat.fresh && seat.userId).map((seat) => seat.userId)
          ).size,
        },
        piero: {
          state: !awake
            ? 'sleeping'
            : limitStatus.limited
              ? 'limited'
              : generating
                ? 'thinking'
                : 'awake',
          awake,
          thinking: awake && !limitStatus.limited && generating,
          limited: awake && limitStatus.limited,
          limitedReason: limitStatus.reason,
          thinkingSince: pieroState?.thinking_since ?? null,
          lastSilenceAt: pieroState?.last_silence_at ?? null,
          callsThisHour: effective.callsThisHour,
          hourStartedAt: pieroState?.hour_started_at ?? null,
          spentTodayUsd: effective.spentTodayUsd,
          day: effective.day,
          limits: {
            model: config.model,
            maxCallsPerHour: config.maxCallsPerHour,
            dailyBudgetUsd: config.dailyBudgetUsd,
          },
          lastCallAt: pieroState?.last_call_at ?? null,
          lastSuccessAt: pieroState?.last_success_at ?? null,
          lastErrorAt: pieroState?.last_error_at ?? null,
          lastErrorCode: pieroState?.last_error_code ?? null,
          modelConfigured: isPieroModelConfigured(process.env),
        },
        moderation: {
          unresolvedReports: formattedReports.filter((report) => !report.resolvedAt).length,
          activeBans: formattedBans.filter((ban) => ban.active).length,
        },
        recentActivity: {
          messages: recentMessages.map((message) => ({
            id: message.id,
            kind: message.kind,
            seatId: message.seat_id ?? null,
            name: message.display_name ?? null,
            body: message.body ?? null,
            createdAt: message.created_at ?? null,
          })),
        },
      },
    });
  } catch (error) {
    logBarError('admin-get', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}

async function resolveReport(
  supabase: ReturnType<typeof barServiceClient>,
  reportId: string,
  adminId: string | null,
  resolution: string,
  strict: boolean
): Promise<boolean> {
  const { error } = await supabase
    .from('bar_reports')
    .update({
      resolved_at: new Date().toISOString(),
      resolved_by: adminId,
      resolution: resolution.slice(0, 40),
    })
    .eq('id', reportId);
  if (error) {
    if (strict) throw error;
    logBarError('admin-resolve-report', error);
    return false;
  }
  return true;
}

export async function POST(req: Request) {
  try {
    const admin = await requireBarAdmin(req);
    if (!admin.ok) return barJson({ error: 'forbidden' }, 403);

    const payload = (await req.json().catch(() => null)) as {
      action?: unknown;
      userId?: unknown;
      reportId?: unknown;
      until?: unknown;
      reason?: unknown;
      resolution?: unknown;
    } | null;

    const action = payload?.action;
    if (
      action !== 'kick' &&
      action !== 'ban' &&
      action !== 'unban' &&
      action !== 'resolve' &&
      action !== 'dismiss'
    ) {
      return barJson({ error: 'invalid_action' }, 400);
    }

    const reason =
      typeof payload?.reason === 'string' && payload.reason.trim()
        ? payload.reason.trim().slice(0, 500)
        : null;

    const supabase = barServiceClient();
    const adminId = admin.user?.id ?? null;

    if (action === 'resolve' || action === 'dismiss') {
      if (!isUuid(payload?.reportId)) {
        return barJson({ error: 'invalid_report' }, 400);
      }
      const resolution =
        typeof payload?.resolution === 'string' && payload.resolution.trim()
          ? payload.resolution.trim().slice(0, 40)
          : action === 'dismiss'
            ? 'dismissed'
            : 'resolved';
      await resolveReport(supabase, payload.reportId, adminId, resolution, true);
      return barJson({ ok: true });
    }

    if (!isUuid(payload?.userId)) {
      return barJson({ error: 'invalid_user' }, 400);
    }
    const userId = payload.userId;
    const reportId =
      typeof payload?.reportId === 'string' && isUuid(payload.reportId) ? payload.reportId : null;

    if (action === 'kick') {
      const { error } = await supabase.rpc('bar_release_seat', {
        p_user: userId,
      });
      if (error) throw error;
      if (reportId) {
        await resolveReport(supabase, reportId, adminId, 'kicked', false);
      }
      return barJson({ ok: true });
    }

    if (action === 'unban') {
      const { error } = await supabase.from('bar_bans').delete().eq('user_id', userId);
      if (error) throw error;
      return barJson({ ok: true });
    }

    // ban
    if (admin.user && admin.user.id === userId) {
      return barJson({ error: 'cannot_ban_self' }, 400);
    }
    let until: string | null = null;
    if (payload?.until !== undefined && payload.until !== null) {
      if (typeof payload.until !== 'string' || !Number.isFinite(Date.parse(payload.until))) {
        return barJson({ error: 'invalid_until' }, 400);
      }
      if (Date.parse(payload.until) <= Date.now()) {
        return barJson({ error: 'invalid_until' }, 400);
      }
      until = new Date(payload.until).toISOString();
    }

    const { error: banError } = await supabase.from('bar_bans').upsert(
      {
        user_id: userId,
        until,
        reason,
        created_by: admin.user && isUuid(admin.user.id) ? admin.user.id : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (banError) throw banError;

    const { error: releaseError } = await supabase.rpc('bar_release_seat', {
      p_user: userId,
    });
    if (releaseError) throw releaseError;

    if (reportId) {
      await resolveReport(supabase, reportId, adminId, 'banned', false);
    }

    return barJson({ ok: true });
  } catch (error) {
    logBarError('admin-post', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
