import { NextResponse } from 'next/server';

import {
  getServerSupabaseClient,
  isAuthenticationError,
  requireAdminFromRequest,
  type AuthenticatedUser,
} from '@/lib/serverAuth';
import { isNotificationOwner } from '@/lib/telegram/notifications';
import { updateEditorialSetting } from '@/lib/telegram/ecosystem/editorial/service.server';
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
 * POST — owner-only pause switch. `editorial_enabled=false` stops generation
 * immediately without a deploy. `manual_day=true` suppresses automation while
 * the owner runs the channel manually.
 */
export async function POST(req: Request) {
  const auth = await authorize(req);
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown>;

  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: 'JSON body required' },
      { status: 400, headers: NO_STORE }
    );
  }

  const key = body.key;
  const value = body.value;

  if ((key !== 'editorial_enabled' && key !== 'manual_day') || typeof value !== 'boolean') {
    return NextResponse.json(
      { ok: false, error: 'key must be editorial_enabled or manual_day and value must be boolean' },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const store = createEditorialStore(supabase);

    await updateEditorialSetting(store, key, value);

    return NextResponse.json(
      { ok: true, mode: 'review', key, value, published: false, publicSend: false },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial settings failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}
