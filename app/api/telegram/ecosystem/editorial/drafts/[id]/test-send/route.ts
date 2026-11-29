import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import { sendTelegramMessage } from '@/lib/telegram';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';
import {
  authorizeEditorialRequest,
  NO_STORE,
} from '@/lib/telegram/ecosystem/editorial/access.server';
import { buildEditorialTestSendMessages } from '@/lib/telegram/ecosystem/editorial/reviewMessage';
import { resolveEditorialReviewHref } from '@/lib/telegram/ecosystem/editorial/reviewLinks.server';
import { createEditorialStore } from '@/lib/telegram/ecosystem/editorial/store.server';
import { isEditorialTestSendEligible } from '@/lib/telegram/ecosystem/editorial/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function failure(error: string, status: number) {
  return NextResponse.json(
    {
      ok: false,
      error,
      test: true,
      mode: 'review',
      sent: false,
      publicSend: false,
      published: false,
    },
    { status, headers: NO_STORE }
  );
}

/**
 * POST — owner-only test render of one stored draft.
 *
 * The recipient is always the server-configured owner DM. No request body is
 * read, so a caller cannot supply a chat, user, group or channel id. The draft
 * is loaded fresh, rendered through the shared Telegram renderer and sent
 * without a review keyboard. Nothing is written, approved or published.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeEditorialRequest(_req);
  if (!auth.ok) return auth.response;

  const ownerId = getNotificationOwnerId();

  if (ownerId === null) {
    return failure('Owner Telegram id is not configured', 503);
  }

  const { id } = await params;
  const draftId = typeof id === 'string' ? id.trim() : '';

  if (!draftId) return failure('draft id required', 400);

  try {
    const store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
    const draft = await store.getDraft(draftId);

    if (!draft) return failure('Draft not found', 404);
    if (!isEditorialTestSendEligible(draft))
      return failure('Draft is not eligible for test send', 409);

    const parts = buildEditorialTestSendMessages(draft, {
      resolveHref: resolveEditorialReviewHref,
    });

    if (parts.length === 0) return failure('Draft has no renderable content', 400);

    let delivered = 0;
    let failures = 0;

    for (const part of parts) {
      const result = await sendTelegramMessage(ownerId, part, {
        disableLinkPreview: true,
        timeoutMs: 8_000,
      });

      if (result) delivered += 1;
      else failures += 1;
    }

    if (delivered === 0) return failure('Test send failed', 502);

    return NextResponse.json(
      {
        ok: failures === 0,
        error: failures === 0 ? undefined : 'Some test messages failed',
        test: true,
        mode: 'review',
        sent: true,
        publicSend: false,
        published: false,
        audience: 'owner_private',
        draft: {
          id: draft.id,
          status: draft.status,
          format: draft.format,
        },
        delivery: {
          chatId: ownerId,
          parts: parts.length,
          delivered,
          failures,
        },
      },
      { status: failures === 0 ? 200 : 502, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram editorial test send failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return failure('editorial storage unavailable', 503);
  }
}
