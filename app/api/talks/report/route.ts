import { isUuid, isValidSeatId } from '@/lib/bar/logic';
import {
  barJson,
  barServiceClient,
  getActiveBan,
  getBarUser,
  logBarError,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/talks/report {targetSeatId?, messageId?, reason?}
 * Creates a bar_reports row and, when REPORT_WEBHOOK_URL is set, notifies the
 * owner. The webhook payload carries ids only — never replica bodies.
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as {
      targetSeatId?: unknown;
      messageId?: unknown;
      reason?: unknown;
    } | null;
    if (!payload) return barJson({ error: 'invalid' }, 400);

    const targetSeatId =
      payload.targetSeatId === undefined || payload.targetSeatId === null
        ? null
        : isValidSeatId(payload.targetSeatId)
          ? payload.targetSeatId
          : undefined;
    if (targetSeatId === undefined) {
      return barJson({ error: 'invalid_seat' }, 400);
    }

    const messageId =
      payload.messageId === undefined || payload.messageId === null
        ? null
        : isUuid(payload.messageId)
          ? payload.messageId
          : undefined;
    if (messageId === undefined) {
      return barJson({ error: 'invalid_message' }, 400);
    }

    if (targetSeatId === null && messageId === null) {
      return barJson({ error: 'invalid' }, 400);
    }

    const reason =
      typeof payload.reason === 'string' && payload.reason.trim()
        ? payload.reason.trim().slice(0, 500)
        : null;

    const supabase = barServiceClient();

    if (await getActiveBan(supabase, user.id)) {
      return barJson({ error: 'banned' }, 403);
    }

    let targetUserId: string | null = null;
    let resolvedMessageId: string | null = null;

    if (messageId) {
      const { data: message, error } = await supabase
        .from('bar_messages')
        .select('id, user_id')
        .eq('id', messageId)
        .maybeSingle();
      if (error) throw error;
      if (message) {
        resolvedMessageId = message.id as string;
        targetUserId = (message.user_id as string | null) ?? null;
      }
      // A replica that already faded/was wiped still yields a report row
      // (without the FK), so the complaint is never lost.
    }

    if (targetSeatId !== null && targetUserId === null) {
      const { data: seat, error } = await supabase
        .from('bar_seats')
        .select('user_id')
        .eq('id', targetSeatId)
        .maybeSingle();
      if (error) throw error;
      targetUserId = (seat?.user_id as string | null) ?? null;
    }

    const { data: report, error: insertError } = await supabase
      .from('bar_reports')
      .insert({
        reporter_id: user.id,
        target_user_id: targetUserId,
        target_seat_id: targetSeatId,
        message_id: resolvedMessageId,
        reason,
      })
      .select('id, created_at')
      .single();
    if (insertError) throw insertError;

    const webhookUrl = (process.env.REPORT_WEBHOOK_URL || '').trim();
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'bar_report',
            reportId: report.id,
            reporterId: user.id,
            targetUserId,
            targetSeatId,
            messageId: resolvedMessageId,
            reason,
            createdAt: report.created_at,
          }),
          signal: AbortSignal.timeout(3_000),
        });
      } catch (error) {
        // The report row is the source of truth; webhook failure is not fatal.
        logBarError('report-webhook', error);
      }
    }

    return barJson({ ok: true });
  } catch (error) {
    logBarError('report', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
