import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { notifyVigilChannelSpark } from '@/lib/vigil/channelNotification';
import {
  claimVigilSpark,
  getVigilSparkStatus,
} from '@/lib/vigil/claim';
import { VIGIL_CANONICAL_HEART_ID } from '@/lib/vigil/heart';
import { resolveVigilIdentity } from '@/lib/vigil/identity';
import { awardFragments, resolveHeartOwner } from '@/lib/heart/fragments.server';
import {
  appendTempleAnalyticsCookies,
  tryRecordTempleAnalyticsEvent,
} from '@/lib/temple/analytics.server';
import { templeAnalyticsActionKey } from '@/lib/temple/analytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

export async function GET(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 60,
    keyPrefix: 'vigil-status',
  });

  if (limited) return limited;

  try {
    const supabaseAdmin = serverClient();

    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'server misconfigured' }, { status: 500 });
    }

    const identity = await resolveVigilIdentity(req, supabaseAdmin);

    if (!identity) {
      return NextResponse.json(
        {
          authenticated: false,
          canSpark: false,
          remainingMs: 0,
          remainingLabel: '',
          lastSparkAt: null,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const status = await getVigilSparkStatus(supabaseAdmin, identity);

    return NextResponse.json(
      {
        authenticated: true,
        ...status,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error(
      'Vigil status error:',
      error instanceof Error ? error.message : error
    );

    return NextResponse.json(
      { error: 'Vigil status unavailable' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'vigil-claim',
  });

  if (limited) return limited;

  try {
    const supabaseAdmin = serverClient();

    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'server misconfigured' }, { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    const { id, intention } = body || {};

    // `id` is a legacy client field. It may be present for compatibility, but
    // its value never selects a heart: every accepted spark targets the one
    // canonical Temple heart. A malformed supplied value is still rejected so
    // older clients get a clear error instead of silently lighting a heart.
    if (id !== undefined && id !== null) {
      const requestedHeartId = Number(id);

      if (!Number.isInteger(requestedHeartId) || requestedHeartId < 1) {
        return NextResponse.json({ error: 'invalid heart id' }, { status: 400 });
      }
    }

    const heartId = VIGIL_CANONICAL_HEART_ID;

    if (
      typeof intention === 'string' &&
      intention.length > 280
    ) {
      return NextResponse.json({ error: 'intention too long' }, { status: 400 });
    }

    const identity = await resolveVigilIdentity(
      req,
      supabaseAdmin,
      typeof body?.token === 'string' ? body.token : null
    );

    if (!identity) {
      return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }

    const result = await claimVigilSpark(
      supabaseAdmin,
      identity,
      heartId,
      typeof intention === 'string' ? intention : null,
      body?.show_identity === true
    );

    if (!result.allowed) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(result.remainingMs / 1000)
      );

      return NextResponse.json(
        {
          ok: false,
          error: 'cooldown',
          message: result.remainingLabel
            ? `Your next spark returns in ${result.remainingLabel}.`
            : 'Your next spark returns soon.',
          remainingMs: result.remainingMs,
          remainingLabel: result.remainingLabel,
          lastSparkAt: result.lastSparkAt,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfterSeconds),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // Heart fragments are a server-only side effect of the committed spark.
    // The event key is stable for this accepted spark, so an award retry can
    // only return the duplicate result and never create a second fragment.
    // A missing migration or award error must not change the spark response.
    try {
      const owner = await resolveHeartOwner(supabaseAdmin, identity);

      await awardFragments(
        supabaseAdmin,
        owner,
        'VIGIL_SPARK',
        `vigil:${identity.key}:${result.lastSparkAt}`
      );
    } catch (error) {
      console.warn(
        'Vigil heart fragment award skipped:',
        error instanceof Error ? error.message : error
      );
    }

    // The spark is already committed. The announcement is durable (outbox
    // when the additive migration is present) and must never turn a successful
    // Vigil into an error. One accepted spark creates exactly one event key.
    await notifyVigilChannelSpark(supabaseAdmin, {
      identityKey: identity.key,
      sparkAt: result.lastSparkAt,
    }).catch(() => undefined);

    // Conversion analytics is server-derived from the accepted claim, never
    // from a browser event. The key is stable for the same spark window.
    const analytics = await tryRecordTempleAnalyticsEvent(supabaseAdmin, req, {
      eventName: 'ritual_complete',
      identity,
      ritual: 'VIGIL_SPARK',
      eventKey: templeAnalyticsActionKey(
        'vigil_spark',
        `${heartId}:${result.lastSparkAt}`
      ),
    });

    const { data: record, error: recordError } = await supabaseAdmin
      .from('vigil_hearts')
      // Only public-safe heart fields may leave the server. owner_id and
      // intention stay private even for the claiming visitor.
      .select('id,owner_name,last_lit_at,is_locked,created_at,updated_at')
      .eq('id', heartId)
      .maybeSingle();

    if (recordError) {
      console.warn('Vigil heart readback failed:', recordError.message);
    }

    const response = NextResponse.json({
      ok: true,
      record: record ?? null,
      cooldown: {
        remainingMs: 24 * 60 * 60 * 1000,
        remainingLabel: '24h',
        lastSparkAt: result.lastSparkAt,
      },
    });

    appendTempleAnalyticsCookies(response, analytics.setCookies);

    return response;
  } catch (error) {
    console.error(
      'Vigil claim error:',
      error instanceof Error ? error.message : error
    );

    return NextResponse.json(
      { error: 'The spark did not reach the heart. Please try again.' },
      { status: 503 }
    );
  }
}
