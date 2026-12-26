import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  signUnframedToken,
  UNFRAMED_ACCESS_TTL_SECONDS,
  verifyUnframedRestoreToken,
} from '@/lib/unframed/access';
import { unframedBaseUrl } from '@/lib/unframed/siteUrl';

export const dynamic = 'force-dynamic';

/**
 * Opens the emailed recovery link: a valid, unexpired restore token (only
 * ever issued after a paid order for that email was confirmed, and only
 * mailed to that address) re-issues the regular access cookie.
 */
export async function GET(request: Request) {
  const baseUrl = unframedBaseUrl();
  const token = new URL(request.url).searchParams.get('token');
  const email = verifyUnframedRestoreToken(token);

  if (!email) {
    return NextResponse.redirect(`${baseUrl}/unframed/book?restore=invalid`, 303);
  }

  const accessToken = signUnframedToken('access', UNFRAMED_ACCESS_TTL_SECONDS);
  if (!accessToken) {
    console.error('[unframed/restore/claim] Access token secret is not configured');
    return NextResponse.redirect(`${baseUrl}/unframed/book?restore=invalid`, 303);
  }

  const cookieStore = await cookies();
  cookieStore.set({
    name: 'unframed_access',
    value: accessToken,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: UNFRAMED_ACCESS_TTL_SECONDS,
  });

  return NextResponse.redirect(`${baseUrl}/unframed/book?restore=ok`, 303);
}
