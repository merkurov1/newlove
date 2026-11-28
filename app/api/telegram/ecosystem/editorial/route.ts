import { NextResponse } from 'next/server';

import {
  getServerSupabaseClient,
  isAuthenticationError,
  requireAdminFromRequest,
  type AuthenticatedUser,
} from '@/lib/serverAuth';
import { sendTelegramMessage } from '@/lib/telegram';
import { getNotificationOwnerId, isNotificationOwner } from '@/lib/telegram/notifications';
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
  buildEditorialReviewText,
} from '@/lib/telegram/ecosystem/editorial/reviewMessage';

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
  const auth = await authorize(req);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const store = createEditorialStore(supabase);
    const generated = await generateEditorialDrafts(store, {
      now: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        dryRun: true,
        sent: false,
        publicSend: false,
        published: false,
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
  const auth = await authorize(req);
  if (!auth.ok) return auth.response;

  const ownerId = getNotificationOwnerId();

  if (ownerId === null) {
    return NextResponse.json(
      { ok: false, error: 'Owner Telegram id is not configured' },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const supabase = getServerSupabaseClient({ useServiceRole: true });
    const store = createEditorialStore(supabase);
    const now = new Date().toISOString();
    const ingest = await loadEditorialSourceEvents(supabase, { now: new Date(now) });
    const normalized = normalizeEvents(ingest.events);

    await store.upsertEvents(normalized.events);

    const generated = await generateEditorialDrafts(store, { now });
    const stored = await persistEditorialGeneration(store, generated);
    let delivered = 0;

    for (const draft of stored) {
      const result = await sendTelegramMessage(ownerId, buildEditorialReviewText(draft), {
        replyMarkup: buildEditorialReviewKeyboard(draft.id),
        disableLinkPreview: true,
        timeoutMs: 8_000,
      });

      if (result) {
        delivered += 1;
        // The draft is already persisted and the callback carries its UUID. A
        // failure to attach the message id must not fail the whole batch.
        await attachReviewMessage(store, draft, {
          chatId: result.chatId,
          messageId: result.messageId,
          now,
        }).catch(() => undefined);
      }
    }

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
        sources: ingest.sources,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial generation failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'editorial generation unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}
