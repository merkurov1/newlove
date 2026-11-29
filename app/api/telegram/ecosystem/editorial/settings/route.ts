import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { updateEditorialSetting } from '@/lib/telegram/ecosystem/editorial/service.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET — owner-only persisted settings. It reads the same two keys the pipeline
 * consumes; there are no client-side defaults pretending to be saved state.
 */
export async function GET(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
    const [settings, lastRun] = await Promise.all([store.getSettings(), store.getLastRun()]);

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        publicSend: false,
        published: false,
        settings,
        lastRun,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial settings read failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}

/**
 * POST — owner-only pause switch. `editorial_enabled=false` stops generation
 * immediately without a deploy. `manual_day=true` suppresses automation while
 * the owner runs the channel manually.
 */
export async function POST(req: Request) {
  const auth = await authorizeEditorialRequest(req);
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
