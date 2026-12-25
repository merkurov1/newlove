import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireAdminFromRequest } from '@/lib/serverAuth';
import { invalidateFlowCache } from '@/lib/flow/items-cash';
import {
  applyFlowClassification,
  parseClassificationInput,
  readFlowClassification,
} from '@/lib/flow/classification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

function getSupabaseAdmin() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error('Supabase server environment variables are missing.');
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * PATCH: administrator-only classification update.
 *
 * Deliberately separate from the composer PATCH, which replaces the whole
 * metadata document. This endpoint changes only category/project/format,
 * preserves every other metadata key, and never touches title, body, slug,
 * type, status, visibility or published_at — so it triggers no crossposting,
 * no AI context and no publication side effects.
 *
 * The write is optimistic on `updated_at`: if a parallel metadata update
 * lands between read and write, the update matches no row and we re-read
 * and retry, so neither change is lost.
 */
export async function PATCH(req: Request, context: RouteContext) {
  try {
    try {
      await requireAdminFromRequest(req);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const parsed = parseClassificationInput(
      await req.json().catch(() => null)
    );
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data: existing, error: fetchError } = await supabase
        .from('items')
        .select('id, metadata, updated_at')
        .eq('id', id)
        .maybeSingle();

      if (fetchError) {
        console.error('[classification] lookup error:', fetchError);
        return NextResponse.json(
          { error: 'Failed to load item.' },
          { status: 500 }
        );
      }
      if (!existing) {
        return NextResponse.json(
          { error: 'Item not found' },
          { status: 404 }
        );
      }

      const nextMetadata = applyFlowClassification(
        existing.metadata,
        parsed.value
      );

      let query = supabase
        .from('items')
        .update({
          metadata: nextMetadata,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (existing.updated_at) {
        query = query.eq('updated_at', existing.updated_at);
      }

      const { data: updated, error: updateError } = await query
        .select('id, metadata, updated_at')
        .maybeSingle();

      if (updateError) {
        console.error('[classification] update error:', updateError);
        return NextResponse.json(
          { error: 'Failed to update classification.' },
          { status: 500 }
        );
      }
      if (!updated) continue; // lost a race; re-read and retry

      invalidateFlowCache();
      return NextResponse.json({
        success: true,
        classification: readFlowClassification(updated.metadata),
      });
    }

    return NextResponse.json(
      { error: 'Classification changed concurrently. Try again.' },
      { status: 409 }
    );
  } catch (error) {
    console.error('[classification] error:', error);
    return NextResponse.json(
      { error: 'Internal server error while updating classification.' },
      { status: 500 }
    );
  }
}
