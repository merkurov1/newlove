import { after } from 'next/server';

import { isValidSeatId } from '@/lib/bar/logic';
import { triggerPiero } from '@/lib/bar/piero';
import {
  barJson,
  barServiceClient,
  displayNameForUser,
  getBarUser,
  logBarError,
} from '@/lib/bar/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/talks/seat {seatId} — atomic claim via bar_claim_seat RPC.
 * DELETE /api/talks/seat — «Встать» (idempotent).
 */
export async function POST(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const payload = (await req.json().catch(() => null)) as {
      seatId?: unknown;
    } | null;
    if (!payload || !isValidSeatId(payload.seatId)) {
      return barJson({ error: 'invalid_seat' }, 400);
    }

    const supabase = barServiceClient();
    const name = displayNameForUser(user);
    const { data, error } = await supabase.rpc('bar_claim_seat', {
      p_seat: payload.seatId,
      p_user: user.id,
      p_name: name,
    });
    if (error) throw error;

    const result = (data ?? {}) as {
      status?: string;
      seat_id?: number;
      first_guest?: boolean;
    };

    if (result.status === 'ok') {
      if (result.first_guest) {
        after(async () => {
          await triggerPiero('greeting', {
            guestName: name,
            targetUserId: user.id,
          });
        });
      }
      return barJson({ ok: true, seatId: result.seat_id ?? payload.seatId });
    }

    if (
      result.status === 'seat_taken' ||
      result.status === 'already_seated' ||
      result.status === 'banned' ||
      result.status === 'full'
    ) {
      return barJson({ error: result.status }, 409);
    }

    return barJson({ error: 'invalid_seat' }, 400);
  } catch (error) {
    logBarError('seat-claim', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getBarUser(req);
    if (!user) return barJson({ error: 'unauthorized' }, 401);

    const supabase = barServiceClient();
    const { error } = await supabase.rpc('bar_release_seat', {
      p_user: user.id,
    });
    if (error) throw error;

    return barJson({ ok: true });
  } catch (error) {
    logBarError('seat-release', error);
    return barJson({ error: 'bar_unavailable' }, 500);
  }
}
