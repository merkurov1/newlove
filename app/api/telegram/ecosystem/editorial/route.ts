import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import { sendTelegramMessage } from '@/lib/telegram';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { normalizeEvents } from '@/lib/telegram/ecosystem/editorial/events';
import { loadEditorialSourceEvents } from '@/lib/telegram/ecosystem/editorial/ingest.server';
import {
  attachReviewMessage,
  generateEditorialDrafts,
  persistEditorialGeneration,
} from '@/lib/telegram/ecosystem/editorial/service.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';
import {
  buildEditorialReviewKeyboard,
  buildEditorialReviewMessages,
} from '@/lib/telegram/ecosystem/editorial/reviewMessage';
import { resolveEditorialReviewHref } from '@/lib/telegram/ecosystem/editorial/reviewLinks.server';
import {
  EDITORIAL_RUN_LOCK_TTL_SECONDS,
  type EditorialRunRecord,
} from '@/lib/telegram/ecosystem/editorial/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function emptySources() {
  return { flow: false, journal: false, temple: false };
}

function draftSummary(draft: { id: string; format: string; status: string; sourceKeys: string[] }) {
  return {
    id: draft.id,
    format: draft.format,
    status: draft.status,
    sourceKeys: draft.sourceKeys,
  };
}

/**
 * GET — owner-only preview of stored events. It never ingests, sends or writes.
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
 * POST — owner-triggered ingest + draft generation + private owner DM review.
 *
 * No body field can select a recipient or an owner. A public channel send does
 * not exist in this route; approval only records an approval.
 */
export async function POST(req: Request) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  const ownerId = getNotificationOwnerId();

  if (ownerId === null) {
    return NextResponse.json(
      { ok: false, error: 'Owner Telegram id is not configured' },
      { status: 503, headers: NO_STORE }
    );
  }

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

  let sources = emptySources();

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const now = new Date().toISOString();
    const ingest = await loadEditorialSourceEvents(supabase, { now: new Date(now) });
    sources = ingest.sources;
    const normalized = normalizeEvents(ingest.events);

    await store.upsertEvents(normalized.events);

    const generated = await generateEditorialDrafts(store, { now });
    const stored = await persistEditorialGeneration(store, generated);
    let delivered = 0;

    for (const draft of stored) {
      const parts = buildEditorialReviewMessages(draft, {
        resolveHref: resolveEditorialReviewHref,
      });
      let lastResult: Awaited<ReturnType<typeof sendTelegramMessage>> = null;

      for (let index = 0; index < parts.length; index += 1) {
        const isLast = index === parts.length - 1;
        const result = await sendTelegramMessage(ownerId, parts[index], {
          ...(isLast ? { replyMarkup: buildEditorialReviewKeyboard(draft.id) } : {}),
          disableLinkPreview: true,
          timeoutMs: 8_000,
        });

        if (result && isLast) lastResult = result;
      }

      if (lastResult) {
        delivered += 1;
        // The draft is already persisted and the callback carries its UUID. A
        // failure to attach the message id must not fail the whole batch.
        await attachReviewMessage(store, draft, {
          chatId: lastResult.chatId,
          messageId: lastResult.messageId,
          now,
        }).catch(() => undefined);
      }
    }

    const run: EditorialRunRecord = {
      id: runToken,
      status: 'completed',
      startedAt,
      finishedAt: new Date().toISOString(),
      actorTelegramId: ownerId,
      sources,
      draftCount: stored.length,
      blockedCount: generated.pipeline.blocked.length,
      skippedCount: generated.pipeline.skipped.length,
      delivered,
      failures: stored.length - delivered,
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
        audience: 'owner_private',
        delivery: { ownerDrafts: delivered, failures: stored.length - delivered },
        drafts: stored.map(draftSummary),
        blocked: generated.pipeline.blocked.map((entry) => ({
          format: entry.format,
          reason: entry.reason,
          violations: entry.violations,
        })),
        skipped: generated.pipeline.skipped,
        sources,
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
      actorTelegramId: ownerId,
      sources,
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
