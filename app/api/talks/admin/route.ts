import { isUuid } from '@/lib/bar/logic';
import {
  barJson,
  barServiceClient,
  logBarError,
  requireBarAdmin,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin only (ADMIN_USER_IDS, profile role ADMIN, or the requireAdmin chain):
 * GET  /api/talks/admin -> {reports, seats (occupied), bans}
 * POST /api/talks/admin {action:'kick'|'ban'|'unban', userId, until?, reason?}
 * Kick/ban release the seat immediately; the guest's next state/heartbeat
 * poll shows them outside the bar.
 */
export async function GET(req: Request) {
  try {
    const admin = await requireBarAdmin(req);
    if (!admin.ok) return barJson({ error: 'forbidden' }, 403);

    const supabase = barServiceClient();
    const [reportsResult, seatsResult, bansResult] = await Promise.all([
      supabase
        .from('bar_reports')
        .select(
          'id, reporter_id, target_user_id, target_seat_id, message_id, reason, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('bar_seats')
        .select('id, user_id, display_name')
        .not('user_id', 'is', null)
        .order('id', { ascending: true }),
      supabase
        .from('bar_bans')
        .select('user_id, until, reason, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (reportsResult.error) throw reportsResult.error;
    if (seatsResult.error) throw seatsResult.error;
    if (bansResult.error) throw bansResult.error;

    return barJson({
      reports: (reportsResult.data ?? []).map((report) => ({
        id: report.id,
        reporterId: report.reporter_id,
        targetUserId: report.target_user_id,
        targetSeatId: report.target_seat_id,
        messageId: report.message_id,
        reason: report.reason,
        createdAt: report.created_at,
      })),
      seats: (seatsResult.data ?? []).map((seat) => ({
        id: seat.id,
        userId: seat.user_id,
        name: seat.display_name,
      })),
      bans: (bansResult.data ?? []).map((ban) => ({
        userId: ban.user_id,
        until: ban.until,
        reason: ban.reason,
        createdAt: ban.created_at,
      })),
    });
  } catch (error) {
    logBarError('admin-get', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireBarAdmin(req);
    if (!admin.ok) return barJson({ error: 'forbidden' }, 403);

    const payload = (await req.json().catch(() => null)) as {
      action?: unknown;
      userId?: unknown;
      until?: unknown;
      reason?: unknown;
    } | null;

    const action = payload?.action;
    if (action !== 'kick' && action !== 'ban' && action !== 'unban') {
      return barJson({ error: 'invalid_action' }, 400);
    }
    if (!isUuid(payload?.userId)) {
      return barJson({ error: 'invalid_user' }, 400);
    }
    const userId = payload.userId;

    const reason =
      typeof payload.reason === 'string' && payload.reason.trim()
        ? payload.reason.trim().slice(0, 500)
        : null;

    const supabase = barServiceClient();

    if (action === 'kick') {
      const { error } = await supabase.rpc('bar_release_seat', {
        p_user: userId,
      });
      if (error) throw error;
      return barJson({ ok: true });
    }

    if (action === 'unban') {
      const { error } = await supabase
        .from('bar_bans')
        .delete()
        .eq('user_id', userId);
      if (error) throw error;
      return barJson({ ok: true });
    }

    // ban
    if (admin.user && admin.user.id === userId) {
      return barJson({ error: 'cannot_ban_self' }, 400);
    }
    let until: string | null = null;
    if (payload.until !== undefined && payload.until !== null) {
      if (
        typeof payload.until !== 'string' ||
        !Number.isFinite(Date.parse(payload.until))
      ) {
        return barJson({ error: 'invalid_until' }, 400);
      }
      until = new Date(payload.until).toISOString();
    }

    const { error: banError } = await supabase.from('bar_bans').upsert(
      {
        user_id: userId,
        until,
        reason,
        created_by:
          admin.user && isUuid(admin.user.id) ? admin.user.id : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    if (banError) throw banError;

    const { error: releaseError } = await supabase.rpc('bar_release_seat', {
      p_user: userId,
    });
    if (releaseError) throw releaseError;

    return barJson({ ok: true });
  } catch (error) {
    logBarError('admin-post', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
