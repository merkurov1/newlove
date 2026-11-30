import { NextResponse } from 'next/server'
import { getServerSupabaseClient } from '@/lib/serverAuth'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import {
  TEMPLE_FEED_QUERY_TIMEOUT_MS,
  invalidateTempleFeedCache,
  resolveTempleFeed,
} from '@/lib/temple/feed.server'
import { resolveTempleIdentity } from '@/lib/temple/identity'
import {
  CALM_COMPLETION_THRESHOLD_SECONDS,
  calmCompletionMessage,
  isCalmRitualComplete,
} from '@/lib/temple/calm'
import {
  publicTempleTraceAuthor,
  publicTempleTraceMessage,
  publicTempleTraceUserId,
} from '@/lib/temple/publicTrace'
import {
  appendTempleAnalyticsCookies,
  recordTempleAnalyticsEvent,
} from '@/lib/temple/analytics.server'
import { templeAnalyticsActionKey } from '@/lib/temple/analytics'
import { normalizeAbsolutionCompletionKey } from '@/lib/absolution/records'

export const runtime = 'nodejs'
export const maxDuration = 30

// After a failed read, fail fast for a few seconds instead of making every
// visitor wait for the same database timeout. The next window retries once.
const FEED_FAILURE_BACKOFF_MS = 5_000
let feedFailureUntil = 0

const PUBLIC_LOG_SELECT =
  'id,event_type,author,message,created_at,audio_url,is_public_identity'

// VIGIL, VIGIL_SPARK, CAST and TRIBUTE are deliberately absent: only their
// trusted server routes may write them (after identity/cooldown, a verified
// server completion, or verified payment). This also prevents a client from
// forging completion analytics.
const EVENT_TYPES = new Set(['ASH', 'ABSOLUTION', 'MODAL_OPEN', 'INTENSITY', 'WHISPER', 'MEDITATION', 'SILENCE', 'HEARTANDANGEL'])

// A completed ritual is the only signal that may count as a conversion.
const COMPLETION_EVENT_TYPES = new Set([
  'ASH',
  'ABSOLUTION',
  'WHISPER',
  'MEDITATION',
  'SILENCE',
  'HEARTANDANGEL',
])

function analyticsEventFor(eventType: string): 'ritual_open' | 'ritual_complete' | null {
  if (eventType === 'MODAL_OPEN') return 'ritual_open'
  if (COMPLETION_EVENT_TYPES.has(eventType)) return 'ritual_complete'
  return null
}

function feedHeaders(cache: string, cacheable = true) {
  return {
    // The feed is public and the browser hook owns its own TTL. A short shared
    // cache collapses repeated Sanctuary renders onto one server read without
    // letting an intermediary keep a permanent copy.
    'Cache-Control': cacheable
      ? 'public, s-maxage=60, stale-while-revalidate=120'
      : 'no-store',
    'X-Temple-Feed-Cache': cache,
  }
}

export async function GET() {
  if (Date.now() < feedFailureUntil) {
    return NextResponse.json(
      {
        ok: false,
        data: [],
        stats: null,
        meta: null,
        error: 'Temple feed temporarily unavailable',
      },
      { status: 503, headers: feedHeaders('error', false) }
    )
  }

  try {
    const result = await resolveTempleFeed({
      getClient: () =>
        getServerSupabaseClient({
          useServiceRole: true,
          requestTimeoutMs: TEMPLE_FEED_QUERY_TIMEOUT_MS,
          retry: false,
        }),
    })

    if (!result.payload) {
      feedFailureUntil = Date.now() + FEED_FAILURE_BACKOFF_MS

      return NextResponse.json(
        {
          ok: false,
          data: [],
          stats: null,
          meta: null,
          error: result.error || 'Temple feed unavailable',
        },
        { status: 503, headers: feedHeaders(result.cache, false) }
      )
    }

    feedFailureUntil = 0

    return NextResponse.json(result.payload, {
      status: 200,
      headers: feedHeaders(result.cache),
    })
  } catch (e) {
    feedFailureUntil = Date.now() + FEED_FAILURE_BACKOFF_MS
    console.error('API GET /api/temple_logs unexpected', e)
    return NextResponse.json(
      {
        ok: false,
        data: [],
        stats: null,
        meta: null,
        error: e instanceof Error ? e.message : String(e),
      },
      { status: 500, headers: feedHeaders('error', false) }
    )
  }
}

export async function POST(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'temple-log',
  })
  if (limited) return limited

  try {
    const body = await req.json()
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, data: null, error: 'JSON object required' }, { status: 400 })
    }
    const eventType = String(body.event_type || 'WHISPER').toUpperCase()
    if (!EVENT_TYPES.has(eventType)) {
      return NextResponse.json({ ok: false, data: null, error: 'Unsupported event_type' }, { status: 400 })
    }
    if ((!body.message || typeof body.message !== 'string') && !body.audio_url) {
      return NextResponse.json({ ok: false, data: null, error: 'message or audio required' }, { status: 400 })
    }
    if (String(body.message || '').length > 4000 || String(body.author || '').length > 120) {
      return NextResponse.json({ ok: false, data: null, error: 'Log fields are too long' }, { status: 400 })
    }

    const metadata =
      body.metadata && typeof body.metadata === 'object'
        ? (body.metadata as Record<string, unknown>)
        : {}
    const durationSeconds = Number(
      metadata.durationSeconds ?? body.durationSeconds
    )

    // Absolution retries reuse one client completion key so a timeout after a
    // committed write cannot add a second public completion signal. The key is
    // not an identity and is never selected by the public feed.
    let signalKey: string | null = null

    if (body.completion_key !== undefined) {
      if (eventType !== 'ABSOLUTION') {
        return NextResponse.json(
          { ok: false, data: null, error: 'completion_key is only supported for Absolution' },
          { status: 400 }
        )
      }

      signalKey = normalizeAbsolutionCompletionKey(body.completion_key)

      if (!signalKey) {
        return NextResponse.json(
          { ok: false, data: null, error: 'Invalid completion_key' },
          { status: 400 }
        )
      }
    }

    // Calm is only complete after the shared ritual threshold. A client that
    // leaves early (or omits its duration) cannot create a public completion
    // event. The duration is not trusted as proof of attendance; it is a
    // consistency guard so the public journal cannot claim a ritual that the
    // scene itself would not have completed.
    if (
      eventType === 'MEDITATION' &&
      !isCalmRitualComplete(durationSeconds)
    ) {
      return NextResponse.json(
        {
          ok: false,
          data: null,
          error: `Calm requires at least ${CALM_COMPLETION_THRESHOLD_SECONDS} seconds of presence`,
        },
        { status: 400 }
      )
    }

    const supabase = getServerSupabaseClient({ useServiceRole: true })

    if (signalKey) {
      const { data: existing, error: existingError } = await supabase
        .from('temple_log')
        .select(PUBLIC_LOG_SELECT)
        .eq('signal_key', signalKey)
        .maybeSingle()

      if (!existingError && existing) {
        return NextResponse.json(
          { ok: true, data: existing, replay: true, error: null },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    // Ritual traces are public, but a claimed identity is only ever taken from
    // a verified Telegram session or Supabase token. The body's `author` is a
    // display hint for anonymous visitors and never grants rights or matches a
    // real account automatically.
    const identity = await resolveTempleIdentity(req, supabase)
    const userId =
      identity?.source === 'supabase' ? identity.userId : null
    const claimedAuthor =
      typeof body.author === 'string' ? body.author.trim().slice(0, 120) : ''
    const rawAuthor = identity?.displayName || claimedAuthor || 'Anonymous'
    const rawMessage =
      eventType === 'MEDITATION'
        ? calmCompletionMessage(durationSeconds)
        : String(body.message || '')

    // Identity is opt-in. A display name supplied by the browser or resolved
    // from a verified session is hidden unless the visitor explicitly chose to
    // be named for this ritual. Absolution is anonymous in every case.
    const showIdentity =
      (body.show_identity === true || body.public_identity === true) &&
      eventType !== 'ABSOLUTION'

    // Write-side allowlist: Absolution is anonymous completion-only and Cast
    // never journals raw answers. Read-side redaction in lib/temple/feed.ts
    // protects legacy rows as well.
    const authorName = showIdentity
      ? publicTempleTraceAuthor(eventType, rawAuthor)
      : 'Anonymous'
    const publicMessage = publicTempleTraceMessage(eventType, rawMessage)
    const publicUserId = publicTempleTraceUserId(eventType, userId)

    const { data, error } = await supabase.from('temple_log').insert({
      user_id: publicUserId,
      author: authorName,
      event_type: eventType,
      message: publicMessage,
      audio_url: body.audio_url || null,
      is_public_identity: showIdentity,
      created_at: new Date().toISOString(),
      ...(signalKey ? { signal_key: signalKey } : {}),
    }).select(PUBLIC_LOG_SELECT).single()

    if (error) {
      // A concurrent retry may have won the unique signal_key index between
      // the pre-check and the insert. Return the same public row instead of
      // surfacing a 500 or creating a duplicate.
      if (signalKey && (error as { code?: string }).code === '23505') {
        const { data: existing } = await supabase
          .from('temple_log')
          .select(PUBLIC_LOG_SELECT)
          .eq('signal_key', signalKey)
          .maybeSingle()

        if (existing) {
          return NextResponse.json(
            { ok: true, data: existing, replay: true, error: null },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
          )
        }
      }

      console.error('API POST /api/temple_logs error', error)
      return NextResponse.json({ ok: false, data: null, error: error.message || String(error) }, { status: 500 })
    }

    // A successful write safely invalidates the read cache on this instance.
    // Other instances/cold starts remain bounded by the documented TTL.
    invalidateTempleFeedCache()

    const analyticsEvent = analyticsEventFor(eventType)
    let setCookies: string[] = []

    if (analyticsEvent) {
      const logId =
        data && typeof data === 'object'
          ? (data as { id?: unknown }).id
          : null
      const analytics = await recordTempleAnalyticsEvent(supabase, req, {
        eventName: analyticsEvent,
        identity,
        ritual: eventType,
        path: typeof metadata.path === 'string' ? metadata.path : null,
        eventKey:
          logId === null || logId === undefined
            ? null
            : templeAnalyticsActionKey(`temple:${analyticsEvent}`, String(logId)),
      })

      setCookies = analytics.setCookies
    }

    const response = NextResponse.json({ ok: true, data, error: null }, { status: 201 })
    appendTempleAnalyticsCookies(response, setCookies)

    return response
  } catch (e) {
    console.error('API POST /api/temple_logs unexpected', e)
    return NextResponse.json({ ok: false, data: null, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
