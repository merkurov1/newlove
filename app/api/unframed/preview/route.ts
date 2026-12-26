import { NextResponse } from 'next/server';
import { loadUnframedManuscript } from '@/lib/unframed/manuscript';
import { extractUnframedPreview, UNFRAMED_PREVIEW_LABEL } from '@/lib/unframed/preview';

export const dynamic = 'force-dynamic';

/**
 * Free preview: Introduction & Prologue, sliced verbatim from the same
 * manuscript file the paid reader serves. No access cookie required; the
 * excerpt stops before Part I, so paid chapters never leave this route.
 */
export async function GET() {
  const manuscript = await loadUnframedManuscript();

  if (!manuscript.ok) {
    return NextResponse.json(
      { error: manuscript.error },
      { status: manuscript.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const preview = extractUnframedPreview(manuscript.content);

  if (!preview) {
    console.error('[unframed/preview] Preview section not found in manuscript');
    return NextResponse.json(
      { error: 'Preview temporarily unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { content: preview, label: UNFRAMED_PREVIEW_LABEL, version: manuscript.version },
    { headers: { 'Cache-Control': 'public, max-age=300' } }
  );
}
