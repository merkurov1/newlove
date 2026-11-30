import { NextResponse } from 'next/server'
import { getServerSupabaseClient } from '@/lib/serverAuth'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import {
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
  tryRecordTempleAnalyticsEvent,
} from '@/lib/temple/analytics.server'
import { templeAnalyticsActionKey, templeRitualFromPath } from '@/lib/temple/analytics'

export const runtime = 'nodejs'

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

function feedHeaders(cache: string) {
  return {
    // The route owns a documented TTL and the browser hook owns its own cache.
    // Do not let an intermediary keep a permanent copy.
    'Cache-Control': 'no-store',
    'X-Temple-Feed-Cache': cache,
  }
}

export async function GET() {
  try {
    const result = await resolveTempleFeed({
      getClient: () => getServerSupabaseClient({ useServiceRole: true }),
    })

    if (!result.payload) {
      return NextResponse.json(
        {
          ok: false,
          data: [],
          stats: null,
          meta: null,
          error: result.error || 'Temple feed unavailable',
        },
        { status: 503, headers: feedHeaders(result.cache) }
      )
    }

    return NextResponse.json(result.payload, {
      status: 200,
      headers: feedHeaders(result.cache),
    })
  } catch (e) {
    console.error('API GET /api/temple_logs unexpected', e)
    return NextResponse.json(
      {
        ok: false,
        data: [],
        stats: null,
        meta: null,
        error: e instanceof Error ? e.message : String(e),
      },
      { status: 500, headers: feedHeaders('error') }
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
    }).select().single()

    if (error) {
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
      const analyticsPath =
        typeof metadata.path === 'string' ? metadata.path : null
      // MODAL_OPEN is shared by every ritual surface. Attribute it to the
      // canonical ritual from the allowlisted path instead of emitting one
      // anonymous UNKNOWN bucket for Calm, Cast, Absolution and Vigil.
      const analyticsRitual =
        eventType === 'MODAL_OPEN'
          ? templeRitualFromPath(analyticsPath) ??
            (typeof metadata.ritual === 'string' ? metadata.ritual : eventType)
          : eventType
      const analytics = await tryRecordTempleAnalyticsEvent(supabase, req, {
        eventName: analyticsEvent,
        identity,
        ritual: analyticsRitual,
        path: analyticsPath,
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
