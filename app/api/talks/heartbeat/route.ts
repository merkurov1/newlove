import {
  barJson,
  barServiceClient,
  getBarUser,
  logBarError,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/talks/heartbeat — presence signal (front-end: every ~30s).
 * Returns the caller's seat, or null when not seated / kicked / banned.
 * A seat with no heartbeat for 3 minutes is released by cleanup.
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const supabase = barServiceClient();
    const { data, error } = await supabase.rpc('bar_touch_seat', {
      p_user: user.id,
    });
    if (error) throw error;

    return barJson({
      ok: true,
      seatId: typeof data === 'number' ? data : null,
    });
  } catch (error) {
    logBarError('heartbeat', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
