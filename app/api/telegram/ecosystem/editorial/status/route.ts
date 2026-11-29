import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { loadEditorialDashboardSnapshot } from '@/lib/telegram/ecosystem/editorial/dashboard.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET — owner-only read of the same snapshot the workspace page renders.
 * Read-only: no ingest, no draft insert, no Telegram call.
 */
export async function GET(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
    const snapshot = await loadEditorialDashboardSnapshot(store);

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        sent: false,
        publicSend: false,
        published: false,
        snapshot,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial status failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}
