import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { loadEditorialDashboardSnapshot } from '@/lib/telegram/ecosystem/editorial/dashboard.server';
import { refreshEditorialSources } from '@/lib/telegram/ecosystem/editorial/refresh.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';
import { EDITORIAL_RUN_LOCK_TTL_SECONDS } from '@/lib/telegram/ecosystem/editorial/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST — owner-only source refresh.
 *
 * One operation loads Flow, Journal and Temple independently, persists the
 * successful events and recalculates the room snapshot. It never creates
 * drafts, sends Telegram messages or publishes anything.
 */
export async function POST(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  const runToken = randomUUID();
  const startedAt = new Date().toISOString();
  let supabase: ReturnType<typeof getServerSupabaseClient>;
  let store: ReturnType<typeof createEditorialStore>;

  try {
    supabase = getServerSupabaseClient({ useServiceRole: true });
    store = createEditorialStore(supabase);
  } catch (error) {
    console.error(
      'Telegram editorial refresh storage failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const acquired = await store.tryAcquireRunLock({
      token: runToken,
      now: startedAt,
      ttlSeconds: EDITORIAL_RUN_LOCK_TTL_SECONDS,
    });

    if (!acquired) {
      return NextResponse.json(
        {
          ok: false,
          error: 'run_in_progress',
          message: 'An editorial run is already in progress.',
          retryAfterSeconds: 15,
          mode: 'review',
          publicSend: false,
          published: false,
        },
        { status: 409, headers: NO_STORE }
      );
    }
  } catch (error) {
    console.error(
      'Telegram editorial refresh lock failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial lock unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }

  let outcome: Awaited<ReturnType<typeof refreshEditorialSources>>;

  try {
    const actorTelegramId = Number(auth.user.profile?.telegram_id);

    outcome = await refreshEditorialSources(store, supabase, {
      now: startedAt,
      actorTelegramId: Number.isSafeInteger(actorTelegramId) ? actorTelegramId : null,
    });
  } catch (error) {
    console.error(
      'Telegram editorial refresh failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      {
        ok: false,
        error: 'editorial storage unavailable',
        mode: 'review',
        sent: false,
        publicSend: false,
        published: false,
      },
      { status: 503, headers: NO_STORE }
    );
  } finally {
    await store.releaseRunLock(runToken).catch(() => undefined);
  }

  try {
    const snapshot = await loadEditorialDashboardSnapshot(store);
    const failed = outcome.record.status === 'failed';

    return NextResponse.json(
      {
        ok: !failed,
        mode: 'review',
        dryRun: false,
        sent: false,
        publicSend: false,
        published: false,
        refresh: outcome.record,
        sources: outcome.record.sources,
        ingest: {
          eventCount: outcome.record.eventCount,
          storedEventCount: outcome.storedEventCount,
          duplicates: outcome.duplicates,
          rejected: outcome.rejected,
        },
        snapshot,
        ...(failed ? { error: 'source_refresh_failed' } : {}),
      },
      { status: failed ? 502 : 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial refresh snapshot failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      {
        ok: false,
        error: 'editorial storage unavailable',
        mode: 'review',
        sent: false,
        publicSend: false,
        published: false,
        refresh: outcome.record,
      },
      { status: 503, headers: NO_STORE }
    );
  }
}
