/**
 * Temple analytics event contract.
 *
 * These events describe visits and rituals, never people. A visitor is a
 * pseudonymous key derived on the server from a random guest cookie or a
 * verified identity namespace (`tg:` / `sb:`). Display names, authors, emails
 * and raw Telegram ids are never accepted as identity and never stored here.
 *
 * Event names:
 * - `session_start` — emitted once when the server creates a new 30-minute
 *   visit session. Refreshes inside the window reuse the session cookie and do
 *   not create another one.
 * - `page_view` — one per mounted Temple/Vigil page. A browser refresh is a new
 *   page view but still the same session.
 * - `ritual_open` — a ritual modal/surface was opened by the visitor.
 * - `ritual_nav` — the visitor selected a ritual from the Temple menu.
 * - `ritual_complete` — a ritual completed successfully. Only trusted server
 *   routes may emit this event; clients cannot inflate conversions.
 *
 * `event_key` is the idempotency key. A retried request with the same key is
 * ignored by the unique index, and the report de-duplicates defensively.
 */

export const TEMPLE_ANALYTICS_SESSION_WINDOW_MS = 30 * 60 * 1000;

export const TEMPLE_ANALYTICS_EVENT_NAMES = [
  'session_start',
  'page_view',
  'ritual_open',
  'ritual_nav',
  'ritual_complete',
] as const;

export const TEMPLE_ANALYTICS_CLIENT_EVENT_NAMES = ['page_view', 'ritual_nav'] as const;

export const TEMPLE_ANALYTICS_CHANNELS = ['web', 'telegram'] as const;
export const TEMPLE_ANALYTICS_IDENTITY_KINDS = ['guest', 'supabase', 'telegram'] as const;

export type TempleAnalyticsEventName = (typeof TEMPLE_ANALYTICS_EVENT_NAMES)[number];
export type TempleAnalyticsClientEventName = (typeof TEMPLE_ANALYTICS_CLIENT_EVENT_NAMES)[number];
export type TempleAnalyticsChannel = (typeof TEMPLE_ANALYTICS_CHANNELS)[number];
export type TempleAnalyticsIdentityKind = (typeof TEMPLE_ANALYTICS_IDENTITY_KINDS)[number];

export type TempleAnalyticsEventInput = {
  event: TempleAnalyticsEventName;
  ritual?: string | null;
  path?: string | null;
  source?: string | null;
  channel?: TempleAnalyticsChannel;
  eventKey?: string | null;
};

export type TempleAnalyticsEventRow = {
  event_key: string;
  event_name: string;
  occurred_at: string;
  visitor_key: string;
  session_key: string;
  identity_kind: string;
  channel: string;
  source: string | null;
  path: string | null;
  ritual: string | null;
};

export type TempleAnalyticsBreakdown = {
  visitors: number;
  sessions: number;
  pageViews: number;
  ritualStarts: number;
  ritualCompletions: number;
};

export type TempleAnalyticsRitualBreakdown = {
  starts: number;
  completions: number;
};

export type TempleAnalyticsTrendPoint = {
  /** `YYYY-MM-DD` for daily points, `YYYY-MM` for monthly points. */
  key: string;
  /** Inclusive UTC bucket start. */
  since: string;
  /** Exclusive UTC bucket end. */
  until: string;
  activeVisitors: number;
  /** Visitors whose first observed event in the covered period is in this bucket. */
  newVisitors: number;
  sessions: number;
  pageViews: number;
  ritualStarts: number;
  ritualCompletions: number;
  byChannel: Record<string, TempleAnalyticsBreakdown>;
};

export type TempleAnalyticsTrendSeries = {
  available: boolean;
  granularity: 'day' | 'month';
  /** Null when no reliable event exists in the requested window. */
  reliableSince: string | null;
  points: TempleAnalyticsTrendPoint[];
};

export type TempleAnalyticsReport = {
  since: string;
  until: string;
  windowDays: number;
  uniqueVisitors: number;
  sessions: number;
  pageViews: number;
  ritualStarts: number;
  ritualCompletions: number;
  /** Completed Tributes from the verified `tributes` ledger. Null if unavailable. */
  tributeCompletions: number | null;
  /** completions / starts, bounded to 0..1. Null when there are no starts. */
  conversionRate: number | null;
  /** Visitors active on at least two distinct UTC days. */
  returningVisitors: number;
  /** Visitors active again exactly on the day after their first seen day. */
  d1ReturningVisitors: number;
  /** Visitors active again on or after the seventh day from first seen. */
  d7ReturningVisitors: number;
  byChannel: Record<string, TempleAnalyticsBreakdown>;
  bySource: Record<string, TempleAnalyticsBreakdown>;
  byRitual: Record<string, TempleAnalyticsRitualBreakdown>;
  /** Daily/monthly series only inside the period covered by reliable events. */
  trends: {
    daily: TempleAnalyticsTrendSeries;
    monthly: TempleAnalyticsTrendSeries;
  };
  ritualDefinitions: Record<string, string>;
  /**
   * Earliest observed analytics event in the requested window. Historical
   * anonymous temple_log traffic is never converted into visitor counts, so
   * this is a lower bound on when measurement became reliable, not a
   * fabricated backfill.
   */
  reliableSince: string | null;
  methodology: string;
};

export const TEMPLE_ANALYTICS_METHODOLOGY =
  'Pseudonymous visitor keys only (guest cookie hash, tg: hash or sb: hash). Visitors are identities, not verified people; guest and signed-in keys are never merged by name. Sessions are 30-minute server-cookie windows and do not restart on refresh. Channels are surfaces: web and telegram Mini App. D1 means active on the next UTC day; D7 means active on or after the seventh UTC day. Historical temple_log rows are not backfilled and never produce visitor or profile counts.';

/**
 * Explicit definitions shown next to owner metrics. A ritual is only listed as
 * a start/completion where a trusted server path emits that event.
 */
export const TEMPLE_RITUAL_METRIC_DEFINITIONS: Record<string, string> = {
  MEDITATION:
    'Calm completions only after the shared minimum presence threshold; starts are ritual_open events.',
  ASH: 'Let It Go completions; starts are ritual_open events.',
  VIGIL_SPARK:
    'Accepted Vigil sparks from the trusted claim route. Starts are visits to the Vigil surface (ritual_open), not accepted-spark starts.',
  ABSOLUTION:
    'Anonymous Absolution completions; no identity or confession content is stored in analytics.',
  CAST: 'Completed Cast readings from the trusted Cast route; raw answers are never stored.',
  TRIBUTE:
    'Verified paid Tribute sessions from the private tributes ledger. Starts are visits to the Tribute surface, not checkout starts.',
  WHISPER: 'Whisper completions; the message content is never stored in analytics.',
  SILENCE: 'Silence completions; the content is never stored in analytics.',
  HEARTANDANGEL: 'Heart & Angel completions; only the canonical event name and time are stored.',
  UNKNOWN:
    'A legacy event whose ritual could not be normalised. It is never presented as a named ritual.',
};

const ALLOWED_PATH_PREFIXES = [
  '/temple',
  '/vigil',
  '/absolution',
  '/cast',
  '/tribute',
  '/heartandangel',
] as const;

const TEMPLE_LOCALE_PREFIX = /^\/(ru|de|fr|es)(?=\/|$)/;

const RITUAL_PATH_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['/heartandangel/calm', 'MEDITATION'],
  ['/heartandangel/letitgo', 'ASH'],
  ['/absolution', 'ABSOLUTION'],
  ['/cast', 'CAST'],
  ['/vigil', 'VIGIL_SPARK'],
  ['/tribute', 'TRIBUTE'],
];

const RITUAL_ALIASES: Record<string, string> = {
  CALM: 'MEDITATION',
  MEDITATION: 'MEDITATION',
  LETITGO: 'ASH',
  LET_IT_GO: 'ASH',
  LET_GO: 'ASH',
  ASH: 'ASH',
  ABSOLUTION: 'ABSOLUTION',
  CAST: 'CAST',
  VIGIL: 'VIGIL',
  VIGILSPARK: 'VIGIL_SPARK',
  VIGIL_SPARK: 'VIGIL_SPARK',
  WHISPER: 'WHISPER',
  SILENCE: 'SILENCE',
  HEARTANDANGEL: 'HEARTANDANGEL',
  HEART_AND_ANGEL: 'HEARTANDANGEL',
  TRIBUTE: 'TRIBUTE',
};

export function isTempleAnalyticsEventName(value: unknown): value is TempleAnalyticsEventName {
  return (
    typeof value === 'string' && (TEMPLE_ANALYTICS_EVENT_NAMES as readonly string[]).includes(value)
  );
}

export function isTempleAnalyticsClientEventName(
  value: unknown
): value is TempleAnalyticsClientEventName {
  return (
    typeof value === 'string' &&
    (TEMPLE_ANALYTICS_CLIENT_EVENT_NAMES as readonly string[]).includes(value)
  );
}

export function isTempleAnalyticsChannel(value: unknown): value is TempleAnalyticsChannel {
  return (
    typeof value === 'string' && (TEMPLE_ANALYTICS_CHANNELS as readonly string[]).includes(value)
  );
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Canonical ritual name, or null for input that is not a known ritual. */
export function normalizeTempleAnalyticsRitual(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const token = normalizeToken(value);

  if (!token) return null;

  if (RITUAL_ALIASES[token]) return RITUAL_ALIASES[token];

  const withoutRitualSuffix = token.replace(/_RITUAL$/, '');

  return RITUAL_ALIASES[withoutRitualSuffix] ?? null;
}

/**
 * Only known Temple paths are recorded. Query strings, fragments and
 * arbitrary URL parameters are dropped so no private token can reach the
 * analytics table.
 */
export function sanitizeTempleAnalyticsPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  if (!trimmed) return null;

  const withoutQuery = trimmed.split(/[?#]/, 1)[0];

  if (!withoutQuery.startsWith('/')) return null;

  const canonical = withoutQuery.replace(TEMPLE_LOCALE_PREFIX, '') || '/';

  const allowed = ALLOWED_PATH_PREFIXES.some(
    (prefix) => canonical === prefix || canonical.startsWith(`${prefix}/`)
  );

  if (!allowed) return null;

  return withoutQuery.slice(0, 120);
}

/**
 * Maps an allowlisted Temple surface to the canonical ritual it contains.
 * Locale prefixes (`/ru`, `/de`, `/fr`, `/es`) are treated as presentation
 * only; they never create a separate ritual namespace.
 */
export function templeRitualFromPath(value: unknown): string | null {
  const path = sanitizeTempleAnalyticsPath(value);

  if (!path) return null;

  const canonical = path.replace(TEMPLE_LOCALE_PREFIX, '') || '/';

  for (const [prefix, ritual] of RITUAL_PATH_ALIASES) {
    if (canonical === prefix || canonical.startsWith(`${prefix}/`)) {
      return ritual;
    }
  }

  return null;
}

/**
 * Source is a coarse channel: `direct`, `internal`, an external hostname or a
 * short UTM campaign token. Everything after the host/path separator is
 * discarded, and only a conservative character set survives.
 */
export function sanitizeTempleAnalyticsSource(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim().toLowerCase();

  if (!trimmed) return null;

  let source = trimmed;

  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(trimmed)) {
      source = new URL(trimmed).hostname;
    } else {
      source = trimmed.split(/[/?#]/, 1)[0];
    }
  } catch {
    source = trimmed.split(/[/?#]/, 1)[0];
  }

  source = source
    .replace(/^www\./, '')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '');

  if (!source) return null;

  return source.slice(0, 64);
}

export function detectTempleAnalyticsChannel(
  userAgent: unknown,
  hasTelegramInitData: boolean = false
): TempleAnalyticsChannel {
  if (hasTelegramInitData) return 'telegram';

  if (typeof userAgent === 'string' && /telegram/i.test(userAgent)) {
    return 'telegram';
  }

  return 'web';
}

/** Stable idempotency key for a server-derived ritual action. */
export function templeAnalyticsActionKey(prefix: string, stableId: string | number): string {
  return `${prefix}:${String(stableId).slice(0, 120)}`;
}

function emptyBreakdown(): TempleAnalyticsBreakdown {
  return {
    visitors: 0,
    sessions: 0,
    pageViews: 0,
    ritualStarts: 0,
    ritualCompletions: 0,
  };
}

function breakdownKey(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim().toLowerCase().slice(0, 64);
  }

  return fallback;
}

function utcDay(value: string): number | null {
  const ms = Date.parse(value);

  if (!Number.isFinite(ms)) return null;

  return Math.floor(ms / 86_400_000);
}

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;

  const ms = Date.parse(value);

  return Number.isFinite(ms) ? ms : null;
}

type MutableTrendBucket = {
  key: string;
  startMs: number;
  endMs: number;
  visitors: Set<string>;
  sessions: Set<string>;
  pageViews: number;
  ritualStarts: number;
  ritualCompletions: number;
  channels: Map<
    string,
    {
      visitors: Set<string>;
      sessions: Set<string>;
      pageViews: number;
      ritualStarts: number;
      ritualCompletions: number;
    }
  >;
};

function dayBuckets(ms: number): { key: string; startMs: number; endMs: number } {
  const start = new Date(ms);
  start.setUTCHours(0, 0, 0, 0);
  const startMs = start.getTime();

  return {
    key: start.toISOString().slice(0, 10),
    startMs,
    endMs: startMs + 86_400_000,
  };
}

function monthBuckets(ms: number): { key: string; startMs: number; endMs: number } {
  const date = new Date(ms);
  const startMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const endMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);

  return {
    key: new Date(startMs).toISOString().slice(0, 7),
    startMs,
    endMs,
  };
}

function trendBucket(
  map: Map<string, MutableTrendBucket>,
  range: { key: string; startMs: number; endMs: number }
): MutableTrendBucket {
  const existing = map.get(range.key);

  if (existing) return existing;

  const bucket: MutableTrendBucket = {
    key: range.key,
    startMs: range.startMs,
    endMs: range.endMs,
    visitors: new Set<string>(),
    sessions: new Set<string>(),
    pageViews: 0,
    ritualStarts: 0,
    ritualCompletions: 0,
    channels: new Map(),
  };

  map.set(range.key, bucket);
  return bucket;
}

function channelBucket(bucket: MutableTrendBucket, channel: string) {
  const existing = bucket.channels.get(channel);

  if (existing) return existing;

  const created = {
    visitors: new Set<string>(),
    sessions: new Set<string>(),
    pageViews: 0,
    ritualStarts: 0,
    ritualCompletions: 0,
  };

  bucket.channels.set(channel, created);
  return created;
}

function addTrendEvent(
  bucket: MutableTrendBucket,
  channel: string,
  visitorKey: string,
  sessionKey: string,
  eventName: string
): void {
  bucket.visitors.add(visitorKey);
  bucket.sessions.add(sessionKey);

  const channelRow = channelBucket(bucket, channel);
  channelRow.visitors.add(visitorKey);
  channelRow.sessions.add(sessionKey);

  if (eventName === 'page_view') {
    bucket.pageViews += 1;
    channelRow.pageViews += 1;
  } else if (eventName === 'ritual_open') {
    bucket.ritualStarts += 1;
    channelRow.ritualStarts += 1;
  } else if (eventName === 'ritual_complete') {
    bucket.ritualCompletions += 1;
    channelRow.ritualCompletions += 1;
  }
}

function serializeTrend(
  buckets: Map<string, MutableTrendBucket>,
  granularity: 'day' | 'month',
  coverageStartMs: number | null,
  untilMs: number,
  firstVisitorMs: Map<string, number>
): TempleAnalyticsTrendSeries {
  if (coverageStartMs === null) {
    return {
      available: false,
      granularity,
      reliableSince: null,
      points: [],
    };
  }

  const rangeFor = granularity === 'day' ? dayBuckets : monthBuckets;
  const ranges: Array<{ key: string; startMs: number; endMs: number }> = [];
  const lastRange = rangeFor(Math.max(coverageStartMs, untilMs));

  for (
    let cursor = rangeFor(coverageStartMs).startMs;
    cursor <= lastRange.startMs;
    cursor = rangeFor(cursor).endMs
  ) {
    ranges.push(rangeFor(cursor));
  }

  const points = ranges.map((range) => {
    const bucket = buckets.get(range.key) ?? {
      key: range.key,
      startMs: range.startMs,
      endMs: range.endMs,
      visitors: new Set<string>(),
      sessions: new Set<string>(),
      pageViews: 0,
      ritualStarts: 0,
      ritualCompletions: 0,
      channels: new Map(),
    };
    let newVisitors = 0;

    firstVisitorMs.forEach((firstMs) => {
      if (firstMs >= coverageStartMs && firstMs >= bucket.startMs && firstMs < bucket.endMs) {
        newVisitors += 1;
      }
    });

    const byChannel: Record<string, TempleAnalyticsBreakdown> = {};

    bucket.channels.forEach((value, key) => {
      byChannel[key] = {
        visitors: value.visitors.size,
        sessions: value.sessions.size,
        pageViews: value.pageViews,
        ritualStarts: value.ritualStarts,
        ritualCompletions: value.ritualCompletions,
      };
    });

    return {
      key: bucket.key,
      since: new Date(Math.max(bucket.startMs, coverageStartMs)).toISOString(),
      until: new Date(bucket.endMs).toISOString(),
      activeVisitors: bucket.visitors.size,
      newVisitors,
      sessions: bucket.sessions.size,
      pageViews: bucket.pageViews,
      ritualStarts: bucket.ritualStarts,
      ritualCompletions: bucket.ritualCompletions,
      byChannel,
    } satisfies TempleAnalyticsTrendPoint;
  });

  return {
    available: points.length > 0,
    granularity,
    reliableSince: new Date(coverageStartMs).toISOString(),
    points,
  };
}

/**
 * Builds the owner-facing report from event rows. It is pure so the metric
 * definitions are testable without a database, and it defensively de-duplicates
 * by `event_key` in case a retried write bypassed the unique index.
 */
export function buildTempleAnalyticsReport(
  rows: readonly TempleAnalyticsEventRow[],
  options: {
    nowMs?: number;
    windowDays?: number;
    reliableSince?: string | null;
    tributeCompletions?: number | null;
  } = {}
): TempleAnalyticsReport {
  const nowMs = options.nowMs ?? Date.now();
  const windowDays = Math.max(1, Math.min(366, Math.floor(options.windowDays ?? 30)));
  const sinceMs = nowMs - windowDays * 86_400_000;
  const untilMs = nowMs;

  const accepted = new Set<string>();
  const visitors = new Set<string>();
  const sessions = new Set<string>();
  const visitorDays = new Map<string, Set<number>>();
  const channelVisitors = new Map<string, Set<string>>();
  const channelSessions = new Map<string, Set<string>>();
  const sourceVisitors = new Map<string, Set<string>>();
  const sourceSessions = new Map<string, Set<string>>();
  const byChannel: Record<string, TempleAnalyticsBreakdown> = {};
  const bySource: Record<string, TempleAnalyticsBreakdown> = {};
  const byRitual: Record<string, TempleAnalyticsRitualBreakdown> = {};
  const dailyTrend = new Map<string, MutableTrendBucket>();
  const monthlyTrend = new Map<string, MutableTrendBucket>();
  const firstVisitorMs = new Map<string, number>();

  let pageViews = 0;
  let ritualStarts = 0;
  let ritualCompletions = 0;
  let earliest: number | null = null;

  const bucket = (
    target: Record<string, TempleAnalyticsBreakdown>,
    key: string
  ): TempleAnalyticsBreakdown => {
    const existing = target[key] ?? emptyBreakdown();
    target[key] = existing;
    return existing;
  };

  const addToSet = (map: Map<string, Set<string>>, key: string, value: string) => {
    const set = map.get(key) ?? new Set<string>();
    set.add(value);
    map.set(key, set);
  };

  rows.forEach((row) => {
    if (!row || typeof row !== 'object') return;
    if (typeof row.event_key !== 'string' || !row.event_key) return;
    if (accepted.has(row.event_key)) return;
    accepted.add(row.event_key);

    const occurredMs = Date.parse(row.occurred_at);

    if (!Number.isFinite(occurredMs) || occurredMs < sinceMs || occurredMs > untilMs) {
      return;
    }

    const visitorKey =
      typeof row.visitor_key === 'string' && row.visitor_key ? row.visitor_key : 'unknown';
    const sessionKey =
      typeof row.session_key === 'string' && row.session_key
        ? row.session_key
        : `unknown:${visitorKey}`;
    const channel = breakdownKey(row.channel, 'unknown');
    const source = breakdownKey(row.source, 'direct');
    const day = utcDay(row.occurred_at);

    if (earliest === null || occurredMs < earliest) earliest = occurredMs;

    const previousFirst = firstVisitorMs.get(visitorKey);

    if (previousFirst === undefined || occurredMs < previousFirst) {
      firstVisitorMs.set(visitorKey, occurredMs);
    }

    visitors.add(visitorKey);
    sessions.add(sessionKey);
    addToSet(channelVisitors, channel, visitorKey);
    addToSet(channelSessions, channel, sessionKey);
    addToSet(sourceVisitors, source, visitorKey);
    addToSet(sourceSessions, source, sessionKey);

    if (day !== null) {
      const days = visitorDays.get(visitorKey) ?? new Set<number>();
      days.add(day);
      visitorDays.set(visitorKey, days);
    }

    addTrendEvent(
      trendBucket(dailyTrend, dayBuckets(occurredMs)),
      channel,
      visitorKey,
      sessionKey,
      row.event_name
    );
    addTrendEvent(
      trendBucket(monthlyTrend, monthBuckets(occurredMs)),
      channel,
      visitorKey,
      sessionKey,
      row.event_name
    );

    const channelBreakdown = bucket(byChannel, channel);
    const sourceBreakdown = bucket(bySource, source);

    switch (row.event_name) {
      case 'page_view':
        pageViews += 1;
        channelBreakdown.pageViews += 1;
        sourceBreakdown.pageViews += 1;
        break;
      case 'ritual_open':
        ritualStarts += 1;
        channelBreakdown.ritualStarts += 1;
        sourceBreakdown.ritualStarts += 1;
        addRitualStart(byRitual, row.ritual);
        break;
      case 'ritual_complete':
        ritualCompletions += 1;
        channelBreakdown.ritualCompletions += 1;
        sourceBreakdown.ritualCompletions += 1;
        addRitualCompletion(byRitual, row.ritual);
        break;
      default:
        break;
    }
  });

  Object.entries(byChannel).forEach(([key, value]) => {
    value.visitors = channelVisitors.get(key)?.size ?? 0;
    value.sessions = channelSessions.get(key)?.size ?? 0;
  });

  Object.entries(bySource).forEach(([key, value]) => {
    value.visitors = sourceVisitors.get(key)?.size ?? 0;
    value.sessions = sourceSessions.get(key)?.size ?? 0;
  });

  let returningVisitors = 0;
  let d1ReturningVisitors = 0;
  let d7ReturningVisitors = 0;

  visitorDays.forEach((days) => {
    if (days.size === 0) return;

    const first = Math.min(...days);

    if (days.size > 1) returningVisitors += 1;
    if (days.has(first + 1)) d1ReturningVisitors += 1;
    if (Array.from(days).some((day) => day >= first + 7)) {
      d7ReturningVisitors += 1;
    }
  });

  const tributeCompletions =
    typeof options.tributeCompletions === 'number' &&
    Number.isFinite(options.tributeCompletions) &&
    options.tributeCompletions >= 0
      ? Math.floor(options.tributeCompletions)
      : null;

  if (tributeCompletions !== null) {
    byRitual.TRIBUTE = byRitual.TRIBUTE ?? { starts: 0, completions: 0 };
    byRitual.TRIBUTE.completions = tributeCompletions;
  }

  const explicitReliableSince = parseTime(options.reliableSince);
  const reliableSinceMs =
    explicitReliableSince === null
      ? earliest
      : earliest === null
        ? explicitReliableSince
        : Math.max(earliest, explicitReliableSince);

  return {
    since: new Date(sinceMs).toISOString(),
    until: new Date(untilMs).toISOString(),
    windowDays,
    uniqueVisitors: visitors.size,
    sessions: sessions.size,
    pageViews,
    ritualStarts,
    ritualCompletions,
    tributeCompletions,
    conversionRate:
      ritualStarts === 0
        ? null
        : Math.round(Math.min(1, ritualCompletions / ritualStarts) * 10_000) / 10_000,
    returningVisitors,
    d1ReturningVisitors,
    d7ReturningVisitors,
    byChannel,
    bySource,
    byRitual,
    trends: {
      daily: serializeTrend(dailyTrend, 'day', reliableSinceMs, untilMs, firstVisitorMs),
      monthly: serializeTrend(monthlyTrend, 'month', reliableSinceMs, untilMs, firstVisitorMs),
    },
    ritualDefinitions: TEMPLE_RITUAL_METRIC_DEFINITIONS,
    reliableSince: reliableSinceMs === null ? null : new Date(reliableSinceMs).toISOString(),
    methodology: TEMPLE_ANALYTICS_METHODOLOGY,
  };
}

function addRitualStart(
  target: Record<string, TempleAnalyticsRitualBreakdown>,
  value: unknown
): void {
  const ritual = normalizeTempleAnalyticsRitual(value) ?? 'UNKNOWN';
  const current = target[ritual] ?? { starts: 0, completions: 0 };
  current.starts += 1;
  target[ritual] = current;
}

function addRitualCompletion(
  target: Record<string, TempleAnalyticsRitualBreakdown>,
  value: unknown
): void {
  const ritual = normalizeTempleAnalyticsRitual(value) ?? 'UNKNOWN';
  const current = target[ritual] ?? { starts: 0, completions: 0 };
  current.completions += 1;
  target[ritual] = current;
}
