import { NextResponse } from 'next/server';

import {
  getServerSupabaseClient,
  isAuthenticationError,
  requireAdminFromRequest,
  type AuthenticatedUser,
} from '@/lib/serverAuth';
import { getNotificationOwnerId, isNotificationOwner } from '@/lib/telegram/notifications';
import { markStoredEventCovered } from '@/lib/telegram/ecosystem/editorial/service.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

type AuthorizationResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

async function authorize(req: Request): Promise<AuthorizationResult> {
  let user: AuthenticatedUser;

  try {
    user = await requireAdminFromRequest(req);
  } catch (error) {
    if (isAuthenticationError(error)) {
      return {
        ok: false,
        response: NextResponse.json(
          { ok: false, error: 'Unauthorized' },
          { status: 401, headers: NO_STORE }
        ),
      };
    }

    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Authorization unavailable' },
        { status: 503, headers: NO_STORE }
      ),
    };
  }

  const telegramId = Number(user.profile?.telegram_id);

  if (Number.isSafeInteger(telegramId) && telegramId > 0 && !isNotificationOwner(telegramId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Owner access required' },
        { status: 403, headers: NO_STORE }
      ),
    };
  }

  return { ok: true, user };
}

/**
 * POST — owner-only "already covered" control.
 *
 * The body may contain only `eventId` and an optional `reason`. Any supplied
 * user/chat/owner id is ignored; the owner is resolved on the server.
 */
export async function POST(req: Request) {
  const auth = await authorize(req);
  if (!auth.ok) return auth.response;

  const ownerId = getNotificationOwnerId();

  if (ownerId === null) {
    return NextResponse.json(
      { ok: false, error: 'Owner Telegram id is not configured' },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: Record<string, unknown>;

  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: 'JSON body required' },
      { status: 400, headers: NO_STORE }
    );
  }

  const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : undefined;

  if (!eventId) {
    return NextResponse.json(
      { ok: false, error: 'eventId required' },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const store = createEditorialStore(supabase);
    const result = await markStoredEventCovered(store, {
      eventId,
      ownerId,
      actorUserId: ownerId,
      reason,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.code ?? 'could_not_mark_covered' },
        { status: result.code === 'event_not_found' ? 404 : 403, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        published: false,
        publicSend: false,
        covered: result.covered,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial covered control failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}
