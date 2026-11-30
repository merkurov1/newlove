import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import {
  generateEditorialDrafts,
  persistEditorialGeneration,
} from '@/lib/telegram/ecosystem/editorial/service.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';
import {
  EDITORIAL_RUN_LOCK_TTL_SECONDS,
  type EditorialRunRecord,
} from '@/lib/telegram/ecosystem/editorial/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function draftSummary(draft: { id: string; format: string; status: string; sourceKeys: string[] }) {
  return {
    id: draft.id,
    format: draft.format,
    status: draft.status,
    sourceKeys: draft.sourceKeys,
  };
}

/**
 * GET — owner-only, read-only preview of stored events. It never ingests,
 * persists, sends or writes anything.
 */
export async function GET(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  const generatedAt = new Date().toISOString();

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const store = createEditorialStore(supabase);
    const generated = await generateEditorialDrafts(store, {
      now: generatedAt,
    });

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        dryRun: true,
        sent: false,
        publicSend: false,
        published: false,
        generatedAt,
        drafts: generated.pipeline.drafts.map(draftSummary),
        blocked: generated.pipeline.blocked.map((entry) => ({
          format: entry.format,
          reason: entry.reason,
          violations: entry.violations,
        })),
        skipped: generated.pipeline.skipped,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial preview failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}

/**
 * POST — owner-triggered draft generation from already-stored events.
 *
 * It never refreshes Flow, Journal or Temple, never sends anything to Telegram
 * and never publishes. Source refresh is the separate `/refresh` endpoint;
 * owner review delivery is a separate explicit action.
 */
export async function POST(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  const runToken = randomUUID();
  const startedAt = new Date().toISOString();
  let store: ReturnType<typeof createEditorialStore> | null = null;

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    store = createEditorialStore(supabase);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'editorial storage unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }

  if (!store) {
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
      'Telegram editorial lock failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial lock unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const now = new Date().toISOString();
    const generated = await generateEditorialDrafts(store, { now });
    const stored = await persistEditorialGeneration(store, generated);
    const actorTelegramId = Number(auth.user.profile?.telegram_id);

    const run: EditorialRunRecord = {
      id: runToken,
      status: 'completed',
      startedAt,
      finishedAt: new Date().toISOString(),
      actorTelegramId: Number.isSafeInteger(actorTelegramId) ? actorTelegramId : null,
      draftCount: stored.length,
      blockedCount: generated.pipeline.blocked.length,
      skippedCount: generated.pipeline.skipped.length,
      delivered: 0,
      failures: 0,
      error: null,
      mode: 'review',
      publicSend: false,
      published: false,
    };

    await store.setLastRun(run).catch(() => undefined);

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        dryRun: false,
        sent: false,
        publicSend: false,
        published: false,
        drafts: stored.map(draftSummary),
        blocked: generated.pipeline.blocked.map((entry) => ({
          format: entry.format,
          reason: entry.reason,
          violations: entry.violations,
        })),
        skipped: generated.pipeline.skipped,
        run,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    console.error('Telegram editorial generation failed:', message);

    const failedRun: EditorialRunRecord = {
      id: runToken,
      status: 'failed',
      startedAt,
      finishedAt: new Date().toISOString(),
      actorTelegramId: null,
      draftCount: 0,
      blockedCount: 0,
      skippedCount: 0,
      delivered: 0,
      failures: 0,
      error: 'editorial_generation_unavailable',
      mode: 'review',
      publicSend: false,
      published: false,
    };

    await store.setLastRun(failedRun).catch(() => undefined);

    return NextResponse.json(
      {
        ok: false,
        error: 'editorial generation unavailable',
        mode: 'review',
        publicSend: false,
        published: false,
        run: failedRun,
      },
      { status: 503, headers: NO_STORE }
    );
  } finally {
    await store.releaseRunLock(runToken).catch(() => undefined);
  }
}
