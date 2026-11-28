import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

import { isCronAuthorized } from '@/lib/knowledge/brain/cronAuth';
import { flushVigilChannelOutbox } from '@/lib/vigil/channelOutbox';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0, must-revalidate',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

/**
 * Retries due Vigil channel announcements. Delivery is idempotent per
 * `event_key`; a sent event is never selected again.
 */
async function handle(request: Request) {
  if (!isCronAuthorized(request)) return json({ error: 'Unauthorized' }, 401);

  const supabaseAdmin = serverClient();

  if (!supabaseAdmin) {
    return json({ ok: false, error: 'server misconfigured' }, 500);
  }

  const result = await flushVigilChannelOutbox(supabaseAdmin, { limit: 25 });

  return json(result, result.ok ? 200 : 503);
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
