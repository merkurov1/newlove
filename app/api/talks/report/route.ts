import { checkReportRate, isUuid, isValidSeatId } from '@/lib/bar/logic';
import { barJson, barServiceClient, getActiveBan, getBarUser, logBarError } from '@/lib/bar/server';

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

    const { data: recentReports, error: recentError } = await supabase
      .from('bar_reports')
      .select('created_at')
      .eq('reporter_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (recentError) throw recentError;
    const rate = checkReportRate(
      ((recentReports ?? []) as Array<{ created_at?: string }>).map((row) =>
        Date.parse(String(row.created_at ?? ''))
      ),
      Date.now()
    );
    if (!rate.allowed) {
      return barJson({ error: 'rate_limited', retryAfterMs: rate.retryAfterMs }, 429);
    }

    let targetUserId: string | null = null;
    let resolvedMessageId: string | null = null;
    const snapshot: {
      message_body?: string;
      message_display_name?: string;
      message_created_at?: string;
    } = {};

    if (messageId) {
      const { data: message, error } = await supabase
        .from('bar_messages')
        .select('id, user_id, seat_id, kind, display_name, body, created_at')
        .eq('id', messageId)
        .maybeSingle();
      if (error) throw error;
      if (message) {
        if (message.kind && message.kind !== 'guest') {
          return barJson({ error: 'invalid_message' }, 400);
        }
        resolvedMessageId = message.id as string;
        targetUserId = (message.user_id as string | null) ?? null;
        if (typeof message.body === 'string') {
          snapshot.message_body = message.body.slice(0, 500);
        }
        if (typeof message.display_name === 'string') {
          snapshot.message_display_name = message.display_name.slice(0, 80);
        }
        if (typeof message.created_at === 'string') {
          snapshot.message_created_at = message.created_at;
        }
      }
      // A replica that already faded/was wiped still yields a report row
      // (without the FK), so the complaint is never lost.
    }

    if (messageId === null && targetSeatId !== null) {
      const { data: seat, error } = await supabase
        .from('bar_seats')
        .select('user_id')
        .eq('id', targetSeatId)
        .maybeSingle();
      if (error) throw error;
      targetUserId = (seat?.user_id as string | null) ?? null;
      if (!targetUserId) return barJson({ error: 'seat_empty' }, 404);
    }

    const reportInsert: Record<string, unknown> = {
      reporter_id: user.id,
      target_user_id: targetUserId,
      target_seat_id: targetSeatId,
      message_id: resolvedMessageId,
      reason,
      ...snapshot,
    };

    let { data: report, error: insertError } = await supabase
      .from('bar_reports')
      .insert(reportInsert)
      .select('id, created_at')
      .single();
    if (
      insertError &&
      Object.keys(snapshot).length > 0 &&
      /message_body|message_display_name|message_created_at|schema cache|column/i.test(
        String((insertError as { message?: unknown }).message ?? insertError)
      )
    ) {
      // Tolerate an older deployed schema until the additive migration runs:
      // the report itself must never be lost because a snapshot column is absent.
      const fallbackInsert = {
        reporter_id: user.id,
        target_user_id: targetUserId,
        target_seat_id: targetSeatId,
        message_id: resolvedMessageId,
        reason,
      };
      const retry = await supabase
        .from('bar_reports')
        .insert(fallbackInsert)
        .select('id, created_at')
        .single();
      report = retry.data;
      insertError = retry.error;
    }
    if (insertError) {
      if (String((insertError as { message?: unknown }).message ?? '').includes('rate_limited')) {
        return barJson({ error: 'rate_limited' }, 429);
      }
      throw insertError;
    }
    if (!report) throw new Error('report_insert_empty');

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
