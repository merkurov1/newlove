import { NextResponse } from 'next/server';

import {
  getServerSupabaseClient,
  isAuthenticationError,
  requireAdminFromRequest,
  type AuthenticatedUser,
} from '@/lib/serverAuth';
import { sendTelegramMessage } from '@/lib/telegram';
import { buildDailySummaryDigest } from '@/lib/telegram/ecosystem/digest';
import { loadDailySummaryInputs } from '@/lib/telegram/ecosystem/loader.server';
import { sendOwnerDigest, type OwnerDigestSender } from '@/lib/telegram/ecosystem/ownerDigest';
import { getNotificationOwnerId, isNotificationOwner } from '@/lib/telegram/notifications';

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

  // A verified Telegram admin identity must also be the configured owner.
  // Secret-based server admins and Supabase ADMINs have no Telegram id and
  // still deliver only to the server-side owner below.
  const telegramId = Number(user.profile?.telegram_id);

  if (Number.isSafeInteger(telegramId) && telegramId > 0) {
    if (!isNotificationOwner(telegramId)) {
      return {
        ok: false,
        response: NextResponse.json(
          { ok: false, error: 'Owner access required' },
          { status: 403, headers: NO_STORE }
        ),
      };
    }
  }

  return { ok: true, user };
}

function buildDigest(input: Awaited<ReturnType<typeof loadDailySummaryInputs>>) {
  return buildDailySummaryDigest({
    generatedAt: new Date().toISOString(),
    window: input.window,
    flow: input.flow,
    temple: input.temple,
    registry: input.registry,
    channelDiagnostic: input.channelDiagnostic,
  });
}

async function loadInputs() {
  const supabase = getServerSupabaseClient({ useServiceRole: true });

  return loadDailySummaryInputs(supabase);
}

/**
 * GET — owner-only preview. Computes the digest and returns it as JSON. It
 * never sends a Telegram message.
 */
export async function GET(req: Request) {
  const auth = await authorize(req);
  if (!auth.ok) return auth.response;

  try {
    const input = await loadInputs();
    const digest = buildDigest(input);

    return NextResponse.json(
      {
        ok: true,
        dryRun: true,
        sent: false,
        audience: 'owner_private',
        digest,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram ecosystem dry-run failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'metrics unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}

/**
 * POST — owner-only private delivery. The recipient is always the server-side
 * owner id. A body-supplied user/chat id is ignored completely.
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
    const input = await loadInputs();
    const digest = buildDigest(input);

    const sender: OwnerDigestSender = async (chatId, text) => {
      const result = await sendTelegramMessage(chatId, text, {
        disableLinkPreview: true,
        timeoutMs: 8_000,
      });

      return result ? { chatId: result.chatId, messageId: result.messageId } : null;
    };

    const delivery = await sendOwnerDigest({
      ownerId,
      text: digest.text,
      send: sender,
    });

    if (!delivery.ok) {
      return NextResponse.json(
        { ok: false, error: delivery.reason },
        { status: 502, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        dryRun: true,
        sent: true,
        audience: 'owner_private',
        delivery: {
          chatId: delivery.chatId,
          messageId: delivery.messageId,
        },
        digest,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Telegram ecosystem owner digest failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return NextResponse.json(
      { ok: false, error: 'digest delivery unavailable' },
      { status: 503, headers: NO_STORE }
    );
  }
}
