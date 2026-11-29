/**
 * Shared owner authorization for every Telegram Editorial read and write.
 *
 * ADMIN is necessary but not sufficient: a verified Telegram administrator who
 * is not the configured notification owner must be rejected. The check mirrors
 * the Stage 2 rule for Telegram callbacks, but it is enforced again here for
 * every HTTP handler and for the owner workspace page.
 */

import { NextResponse } from 'next/server';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  isAuthenticationError,
  requireAdminFromRequest,
  type AuthenticatedUser,
} from '@/lib/serverAuth';
import { isNotificationOwner } from '@/lib/telegram/notifications';

assertServerOnly('lib/telegram/ecosystem/editorial/access.server');

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export type EditorialAuthorization =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

/**
 * A web ADMIN session may not carry a Telegram profile at all. In that case the
 * server has no contradictory identity and the ADMIN role is authoritative.
 * When a Telegram id is present it must equal the configured owner.
 */
export function isEditorialOwner(user: AuthenticatedUser | null | undefined): boolean {
  if (!user) return false;

  const telegramId = Number(user.profile?.telegram_id);

  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) return true;

  return isNotificationOwner(telegramId);
}

export async function authorizeEditorialRequest(req: Request): Promise<EditorialAuthorization> {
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

  if (!isEditorialOwner(user)) {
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

export { NO_STORE };
