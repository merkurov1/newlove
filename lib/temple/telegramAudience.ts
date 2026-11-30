/**
 * Pure Telegram-profile audience metrics.
 *
 * `public.temple_users` is the only ledger of Telegram Mini App profiles. It is
 * private/service-role only. This module never returns a Telegram id, username
 * or display name: the loader reads ids only to count distinct rows and the
 * result contains aggregates.
 *
 * Two facts must stay separate:
 * - profile total / active windows come from `last_seen_at`, updated on every
 *   verified Mini App authentication;
 * - new-profile history is only available when the table carries a trustworthy
 *   first-seen timestamp (`first_seen_at` or legacy `created_at`). When it does
 *   not, the trend is explicitly unavailable instead of being reconstructed
 *   from the message-based `temple_log`.
 */

export const TEMPLE_AUDIT_BASELINE = {
  totalProfiles: 13,
  telegramEntryRecords: 287,
  capturedOn: '2026-11-30',
  note: 'Audit baseline evidence, not a complete visit history. The 287 temple_log entry records are message-based rows, not unique visits or distinct profiles.',
} as const;

export type TempleTelegramProfileRow = {
  telegram_id?: string | null;
  last_seen_at?: string | null;
  first_seen_at?: string | null;
  created_at?: string | null;
};

export type TempleProfileTrendPoint = {
  /** `YYYY-MM-DD` for daily points, `YYYY-MM` for monthly points. */
  key: string;
  since: string;
  until: string;
  newProfiles: number;
};

export type TempleTelegramNewProfileHistory = {
  available: boolean;
  sourceField: 'first_seen_at' | 'created_at' | null;
  reliableSince: string | null;
  coveredProfiles: number;
  daily: TempleProfileTrendPoint[];
  monthly: TempleProfileTrendPoint[];
  reason: string | null;
};

export type TempleTelegramAudience = {
  available: boolean;
  totalProfiles: number | null;
  active: {
    day: number | null;
    week: number | null;
    month: number | null;
  };
  newProfiles: TempleTelegramNewProfileHistory;
  baseline: typeof TEMPLE_AUDIT_BASELINE;
  methodology: string;
};

export const TEMPLE_TELEGRAM_AUDIENCE_METHODOLOGY =
  'Distinct Telegram profiles are rows in the private temple_users ledger, not channel subscribers and not website visitors. Active day/week/month means last_seen_at within the trailing 1/7/30 days from a verified Mini App authentication. New-profile history is exact only where first_seen_at or created_at exists; it is never inferred from temple_log and is unavailable when no first-seen timestamp exists. Telegram and Supabase identities are never merged by username, name, email or IP.';

function parseMs(value: unknown): number | null {
  if (typeof value !== 'string') return null;

  const ms = Date.parse(value);

  return Number.isFinite(ms) ? ms : null;
}

function dayRange(ms: number): { key: string; startMs: number; endMs: number } {
  const date = new Date(ms);
  date.setUTCHours(0, 0, 0, 0);
  const startMs = date.getTime();

  return {
    key: date.toISOString().slice(0, 10),
    startMs,
    endMs: startMs + 86_400_000,
  };
}

function monthRange(ms: number): { key: string; startMs: number; endMs: number } {
  const date = new Date(ms);
  const startMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const endMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);

  return {
    key: new Date(startMs).toISOString().slice(0, 7),
    startMs,
    endMs,
  };
}

function emptyHistory(reason: string): TempleTelegramNewProfileHistory {
  return {
    available: false,
    sourceField: null,
    reliableSince: null,
    coveredProfiles: 0,
    daily: [],
    monthly: [],
    reason,
  };
}

function buildHistory(
  rows: readonly TempleTelegramProfileRow[],
  field: 'first_seen_at' | 'created_at',
  options: { sinceMs: number; untilMs: number }
): TempleTelegramNewProfileHistory {
  const timestamps: number[] = [];
  let coveredProfiles = 0;

  rows.forEach((row) => {
    const ms = parseMs(row[field]);

    if (ms === null) return;

    coveredProfiles += 1;
    timestamps.push(ms);
  });

  if (timestamps.length === 0) {
    return emptyHistory(
      `temple_users.${field} exists but carries no timestamp, so new-profile history is unavailable.`
    );
  }

  const reliableSinceMs = Math.min(...timestamps);
  const coverageStartMs = Math.max(options.sinceMs, reliableSinceMs);
  const dailyCounts = new Map<string, number>();
  const monthlyCounts = new Map<string, number>();

  timestamps.forEach((ms) => {
    if (ms < coverageStartMs || ms > options.untilMs) return;

    const day = dayRange(ms);
    const month = monthRange(ms);

    dailyCounts.set(day.key, (dailyCounts.get(day.key) ?? 0) + 1);
    monthlyCounts.set(month.key, (monthlyCounts.get(month.key) ?? 0) + 1);
  });

  const daily: TempleProfileTrendPoint[] = [];
  const monthly: TempleProfileTrendPoint[] = [];
  const firstDay = dayRange(coverageStartMs);
  const lastDay = dayRange(options.untilMs);
  const firstMonth = monthRange(coverageStartMs);
  const lastMonth = monthRange(options.untilMs);

  for (let cursor = firstDay.startMs; cursor < lastDay.endMs; cursor += 86_400_000) {
    const range = dayRange(cursor);
    daily.push({
      key: range.key,
      since: new Date(range.startMs).toISOString(),
      until: new Date(range.endMs).toISOString(),
      newProfiles: dailyCounts.get(range.key) ?? 0,
    });
  }

  for (let cursor = firstMonth.startMs; cursor < lastMonth.endMs; ) {
    const range = monthRange(cursor);
    monthly.push({
      key: range.key,
      since: new Date(range.startMs).toISOString(),
      until: new Date(range.endMs).toISOString(),
      newProfiles: monthlyCounts.get(range.key) ?? 0,
    });
    cursor = range.endMs;
  }

  return {
    available: true,
    sourceField: field,
    reliableSince: new Date(reliableSinceMs).toISOString(),
    coveredProfiles,
    daily,
    monthly,
    reason: null,
  };
}

/**
 * Builds the owner-only Telegram profile summary from private rows. Raw ids are
 * used only as set members and never leave this function.
 */
export function buildTempleTelegramAudience(
  rows: readonly TempleTelegramProfileRow[] | null,
  options: {
    nowMs?: number;
    windowDays?: number;
    historyField?: 'first_seen_at' | 'created_at' | null;
  } = {}
): TempleTelegramAudience {
  const nowMs = options.nowMs ?? Date.now();
  const windowDays = Math.max(1, Math.min(366, Math.floor(options.windowDays ?? 30)));
  const sinceMs = nowMs - windowDays * 86_400_000;

  if (rows === null) {
    return {
      available: false,
      totalProfiles: null,
      active: { day: null, week: null, month: null },
      newProfiles: emptyHistory('The private temple_users ledger did not answer.'),
      baseline: TEMPLE_AUDIT_BASELINE,
      methodology: TEMPLE_TELEGRAM_AUDIENCE_METHODOLOGY,
    };
  }

  const profiles = new Map<string, number | null>();

  rows.forEach((row) => {
    const id = typeof row.telegram_id === 'string' ? row.telegram_id.trim() : '';

    if (!id) return;

    const previous = profiles.get(id);
    const lastSeen = parseMs(row.last_seen_at);

    if (previous === undefined) {
      profiles.set(id, lastSeen);
      return;
    }

    if (lastSeen !== null && (previous === null || lastSeen > previous)) {
      profiles.set(id, lastSeen);
    }
  });

  const activeWithin = (days: number): number => {
    const cutoff = nowMs - days * 86_400_000;
    let count = 0;

    profiles.forEach((lastSeen) => {
      if (lastSeen !== null && lastSeen >= cutoff && lastSeen <= nowMs) {
        count += 1;
      }
    });

    return count;
  };

  let historyField = options.historyField ?? null;

  if (historyField === null) {
    const hasFirstSeen = rows.some((row) => parseMs(row.first_seen_at) !== null);

    historyField = hasFirstSeen
      ? 'first_seen_at'
      : rows.some((row) => parseMs(row.created_at) !== null)
        ? 'created_at'
        : null;
  }

  const newProfiles =
    historyField === null
      ? emptyHistory(
          'temple_users has no first_seen_at or created_at timestamp, so new-profile history is unavailable.'
        )
      : buildHistory(rows, historyField, { sinceMs, untilMs: nowMs });

  return {
    available: true,
    totalProfiles: profiles.size,
    active: {
      day: activeWithin(1),
      week: activeWithin(7),
      month: activeWithin(30),
    },
    newProfiles,
    baseline: TEMPLE_AUDIT_BASELINE,
    methodology: TEMPLE_TELEGRAM_AUDIENCE_METHODOLOGY,
  };
}
