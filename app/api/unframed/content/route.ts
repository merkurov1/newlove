import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyUnframedToken } from '@/lib/unframed/access';
import { loadUnframedManuscript } from '@/lib/unframed/manuscript';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();

  const hasAccess = verifyUnframedToken(cookieStore.get('unframed_access')?.value, 'access');
  const isAdmin = verifyUnframedToken(cookieStore.get('unframed_admin')?.value, 'admin');

  if (!hasAccess && !isAdmin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const manuscript = await loadUnframedManuscript();

  if (!manuscript.ok) {
    return NextResponse.json(
      { error: manuscript.error },
      { status: manuscript.status, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  return NextResponse.json(
    { content: manuscript.content, version: manuscript.version },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
