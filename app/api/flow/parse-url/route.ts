import { NextRequest, NextResponse } from 'next/server';
import { requireAdminFromRequest } from '@/lib/serverAuth';
import { PreviewUrlError, parseUrl } from '@/lib/flow/parseUrl';

export const dynamic = 'force-dynamic';

function previewErrorResponse(error: unknown) {
  if (error instanceof PreviewUrlError) {
    return NextResponse.json(
      { error: 'Enter a valid public http or https URL.' },
      { status: 400 },
    );
  }

  // Never relay provider messages, credentials or internal addresses.
  return NextResponse.json(
    { error: 'Could not load link preview.' },
    { status: 500 },
  );
}

export async function GET(req: NextRequest) {
  try {
    try {
      await requireAdminFromRequest(req);
    } catch {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(req.url);
    const url = searchParams.get('url');

    if (!url || !url.trim()) {
      return NextResponse.json({ error: 'url parameter is required' }, { status: 400 });
    }

    const preview = await parseUrl(url.trim());
    return NextResponse.json(preview);
  } catch (err) {
    console.error('[api/flow/parse-url] GET error:', err);
    return previewErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    try {
      await requireAdminFromRequest(req);
    } catch {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 },
      );
    }

    const body = await req.json();
    const url = body?.url;

    if (!url || typeof url !== 'string' || !url.trim()) {
      return NextResponse.json({ error: 'url is required in request body' }, { status: 400 });
    }

    const preview = await parseUrl(url.trim());
    return NextResponse.json(preview);
  } catch (err) {
    console.error('[api/flow/parse-url] POST error:', err);
    return previewErrorResponse(err);
  }
}
