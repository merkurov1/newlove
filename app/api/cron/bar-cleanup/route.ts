import { isCronAuthorized } from '@/lib/knowledge/brain/cronAuth';
import {
  barJson,
  barServiceClient,
  logBarError,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET/POST /api/cron/bar-cleanup — scheduled bar cleanup (bar_cleanup RPC):
 * stale seats (>3 min without heartbeat) released, replicas older than 3h
 * deleted, empty hall wiped and Piero put to sleep.
 *
 * Auth follows the existing cron pattern: Authorization: Bearer <CRON_SECRET>
 * (Vercel Cron sends it automatically when CRON_SECRET is configured).
 * Suggested schedule: every 10 minutes. Opportunistic cleanup in
 * GET /api/talks/state covers the gaps between cron runs.
 */
async function handle(request: Request) {
  if (!isCronAuthorized(request)) {
    return barJson({ error: 'Unauthorized' }, 401);
  }

  try {
    const supabase = barServiceClient();
    const { data, error } = await supabase.rpc('bar_cleanup');
    if (error) throw error;
    return barJson({ ok: true, result: data });
  } catch (error) {
    logBarError('cron-cleanup', error);
    return barJson({ ok: false, error: 'bar_cleanup_failed' }, 500);
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
