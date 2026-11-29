import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { deliverApprovedPreviewToOwner } from '@/lib/telegram/ecosystem/editorial/publication.server';
import { resolveEditorialReviewHref } from '@/lib/telegram/ecosystem/editorial/reviewLinks.server';
import { reviewStoredDraft } from '@/lib/telegram/ecosystem/editorial/service.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ACTIONS = ['approve', 'edit', 'skip', 'delay'] as const;
type DraftAction = (typeof ACTIONS)[number];

const FAILURE_STATUS: Record<string, number> = {
  not_owner: 403,
  validation_failed: 422,
  invalid_transition: 409,
  stale_version: 409,
  empty_body: 422,
  invalid_channel: 422,
  empty_edit: 400,
  no_change: 400,
  invalid_delay: 400,
  unknown_action: 400,
  already_published: 409,
};

function isDraftAction(value: unknown): value is DraftAction {
  return typeof value === 'string' && (ACTIONS as readonly string[]).includes(value);
}

function failure(error: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json(
    {
      ok: false,
      error,
      mode: 'review',
      publicSend: false,
      published: false,
      ...extra,
    },
    { status, headers: NO_STORE }
  );
}

/**
 * POST — owner-only draft review. The body can choose one of the four review
 * actions and supply text/reason/time; it can never choose an owner, recipient
 * or channel. Approval records a decision and sends the final preview to the
 * owner DM. It never publishes; the channel requires a separate bot callback.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeEditorialRequest(req);
  if (!auth.ok) return auth.response;

  const ownerId = getNotificationOwnerId();

  if (ownerId === null) {
    return failure('Owner Telegram id is not configured', 503);
  }

  const { id } = await params;
  const draftId = typeof id === 'string' ? id.trim() : '';

  if (!draftId) return failure('draft id required', 400);

  let body: Record<string, unknown>;

  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return failure('JSON body required', 400);
  }

  const action = body.action;

  if (!isDraftAction(action)) {
    return failure('action must be approve, edit, skip or delay', 400);
  }

  const editedBody = typeof body.body === 'string' ? body.body : undefined;
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 500) : undefined;
  const delayedUntil = typeof body.delayedUntil === 'string' ? body.delayedUntil : undefined;
  const rawExpectedBodyHash = body.expectedBodyHash;

  if (
    rawExpectedBodyHash !== undefined &&
    (typeof rawExpectedBodyHash !== 'string' || !/^[a-f0-9]{16}$/i.test(rawExpectedBodyHash.trim()))
  ) {
    return failure('expectedBodyHash must be a 16-character hex string', 400);
  }

  const expectedBodyHash =
    typeof rawExpectedBodyHash === 'string' ? rawExpectedBodyHash.trim().toLowerCase() : undefined;

  if (action === 'edit') {
    if (!editedBody || !editedBody.trim()) return failure('edited body required', 400);
    if (editedBody.length > 12_000) return failure('edited body is too long', 400);
  }

  if (delayedUntil && !Number.isFinite(Date.parse(delayedUntil))) {
    return failure('delayedUntil must be an ISO date', 400);
  }

  try {
    const store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
    const result = await reviewStoredDraft(store, {
      draftId,
      action,
      ownerId,
      actorUserId: ownerId,
      editedBody,
      reason,
      delayedUntil,
      expectedBodyHash,
    });

    if (!result) return failure('Draft not found', 404);

    if (!result.ok) {
      return failure(result.code ?? 'review_failed', FAILURE_STATUS[result.code ?? ''] ?? 400, {
        code: result.code,
        draft: result.draft,
        violations: result.draft?.validation.violations ?? [],
        warnings: result.draft?.validation.warnings ?? [],
        journal: result.journal,
      });
    }

    if (action === 'approve' && result.draft) {
      const preview = await deliverApprovedPreviewToOwner(store, result.draft, {
        ownerId,
        resolveHref: resolveEditorialReviewHref,
      });

      if (!preview.ok) {
        return NextResponse.json(
          {
            ok: false,
            mode: 'review',
            sent: false,
            publicSend: false,
            published: false,
            approved: true,
            action,
            error: 'preview_delivery_failed',
            code: preview.code,
            draft: result.draft,
            journal: result.journal,
            preview: {
              delivered: preview.delivered,
              contentHash: preview.contentHash,
            },
          },
          { status: 502, headers: NO_STORE }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          mode: 'review',
          sent: true,
          publicSend: false,
          published: false,
          action,
          draft: preview.draft,
          journal: result.journal,
          preview: {
            delivered: preview.delivered,
            messageId: preview.messageId,
            contentHash: preview.contentHash,
          },
        },
        { status: 200, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        mode: 'review',
        sent: false,
        publicSend: false,
        published: false,
        action,
        draft: result.draft,
        journal: result.journal,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial draft action failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return failure('editorial storage unavailable', 503);
  }
}
