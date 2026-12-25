export const BAR_SEAT_COUNT = 15;
/** Replicas are visible for one minute, then fade out. */
export const MESSAGE_VISIBLE_MS = 60_000;
/** The database keeps replicas for moderation context only. */
export const MESSAGE_RETENTION_MS = 3 * 60 * 60 * 1000;
/** A seat with no heartbeat for this long is stale and may be released. */
export const PRESENCE_TIMEOUT_MS = 3 * 60 * 1000;
/** A stuck `thinking` flag older than this is treated as expired. */
export const PIERO_THINKING_TIMEOUT_MS = 120_000;
export const POKE_VISIBLE_MS = 90_000;

export type RateResult = { allowed: boolean; retryAfterMs?: number };

export function displayNameForUser(user: any): string {
  const metadata = user?.user_metadata;
  for (const value of [metadata?.name, metadata?.full_name, metadata?.username]) {
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 80);
  }
  if (typeof user?.email === 'string' && user.email.includes('@')) {
    return user.email.split('@', 1)[0].trim() || 'Гость';
  }
  return 'Гость';
}

export function initialsForName(value: string | null | undefined): string | null {
  const words = (value ?? '')
    .trim()
    .split(/[\s._-]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (words.length === 0) return null;
  return (
    words
      .slice(0, 2)
      .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
      .join('')
      .toUpperCase() || null
  );
}

export function validateGuestMessage(
  value: unknown
): { ok: true; body: string } | { ok: false; error: 'invalid' | 'empty' | 'too_long' } {
  if (typeof value !== 'string') return { ok: false, error: 'invalid' };
  const body = value.trim();
  if (!body) return { ok: false, error: 'empty' };
  if (Array.from(body).length > 240) return { ok: false, error: 'too_long' };
  return { ok: true, body };
}

export function checkMessageRate(timestamps: number[], nowMs: number): RateResult {
  const recent = timestamps.filter((stamp) => nowMs - stamp < 60_000).sort((a, b) => a - b);
  if (recent.length < 5) return { allowed: true };
  const retryAfterMs = 1500 - (nowMs - recent[recent.length - 1]);
  return retryAfterMs <= 0 ? { allowed: true } : { allowed: false, retryAfterMs };
}

export function checkPokeRate(lastAtMs: number | null, nowMs: number): RateResult {
  if (lastAtMs === null || nowMs - lastAtMs >= 30_000) return { allowed: true };
  return { allowed: false, retryAfterMs: Math.max(1, 30_000 - (nowMs - lastAtMs)) };
}

const BOARD_RATE_WINDOW_MS = 10 * 60_000;
const BOARD_RATE_MAX = 5;
const REPORT_RATE_WINDOW_MS = 10 * 60_000;
const REPORT_RATE_MAX = 5;

function checkWindowRate(
  timestamps: number[],
  nowMs: number,
  windowMs: number,
  max: number
): RateResult {
  const recent = timestamps
    .filter((stamp) => Number.isFinite(stamp) && nowMs - stamp < windowMs)
    .sort((a, b) => a - b);
  if (recent.length < max) return { allowed: true };
  const retryAfterMs = windowMs - (nowMs - recent[0]);
  return retryAfterMs <= 0 ? { allowed: true } : { allowed: false, retryAfterMs };
}

export function checkBoardPostRate(timestamps: number[], nowMs: number): RateResult {
  return checkWindowRate(timestamps, nowMs, BOARD_RATE_WINDOW_MS, BOARD_RATE_MAX);
}

export function checkReportRate(timestamps: number[], nowMs: number): RateResult {
  return checkWindowRate(timestamps, nowMs, REPORT_RATE_WINDOW_MS, REPORT_RATE_MAX);
}

export function isPieroAddressed(value: string): boolean {
  return /(?:^|[^\p{L}])@?(?:пьеро|pierrot|piero)(?:$|[^\p{L}])/iu.test(value);
}

/**
 * A quiet next step (Temple or Kitchen) may ride along with a silence line
 * at most in one three-minute window per half hour. Silence lines are
 * already throttled to one per three minutes, so this keeps the suggestion
 * rare instead of turning every pause into a pitch.
 */
export function barNextStepForSilence(nowMs: number): '/temple' | '/kitchen' | null {
  const minuteOfDay = Math.floor(nowMs / 60_000);
  if (minuteOfDay % 30 >= 3) return null;
  return Math.floor(minuteOfDay / 30) % 2 === 0 ? '/temple' : '/kitchen';
}

export function isBanActive(until: string | null, nowMs: number): boolean {
  return until === null || Date.parse(until) > nowMs;
}

export function isFreshPresence(
  lastSeenAt: string | null | undefined,
  nowMs: number,
  timeoutMs = PRESENCE_TIMEOUT_MS
): boolean {
  if (!lastSeenAt) return false;
  const seenAt = Date.parse(lastSeenAt);
  if (!Number.isFinite(seenAt)) return false;
  return nowMs - seenAt <= timeoutMs;
}

export function isMessageVisible(createdAt: string, nowMs: number): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  return nowMs - created < MESSAGE_VISIBLE_MS;
}

export function effectivePieroUsage(
  state: {
    callsThisHour: number;
    hourStartedAtMs: number | null;
    spentTodayUsd: number;
    day: string | null;
  },
  nowMs: number
): { callsThisHour: number; spentTodayUsd: number; day: string } {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const callsThisHour =
    state.hourStartedAtMs !== null && nowMs - state.hourStartedAtMs < 3_600_000
      ? Math.max(0, Math.trunc(state.callsThisHour) || 0)
      : 0;
  const spentTodayUsd =
    state.day === day && Number.isFinite(state.spentTodayUsd)
      ? Math.max(0, state.spentTodayUsd)
      : 0;
  return { callsThisHour, spentTodayUsd, day };
}

export type PieroConfig = { model: string; maxCallsPerHour: number; dailyBudgetUsd: number };
export function pieroConfigFromEnv(env: Record<string, string | undefined>): PieroConfig {
  const positiveNumber = (key: string, fallback: number) => {
    const n = Number(env[key]);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return {
    model: env.PIERO_MODEL?.trim() || 'deepseek/deepseek-chat',
    maxCallsPerHour: positiveNumber('PIERO_MAX_CALLS_PER_HOUR', 30),
    dailyBudgetUsd: positiveNumber('PIERO_DAILY_BUDGET_USD', 1),
  };
}

export type PieroLimitState = {
  callsThisHour: number;
  hourStartedAtMs: number | null;
  spentTodayUsd: number;
  day: string | null;
};
export function pieroLimitStatus(
  state: PieroLimitState,
  config: PieroConfig,
  nowMs: number,
  estimateUsd = 0
) {
  const calls =
    state.hourStartedAtMs !== null && nowMs - state.hourStartedAtMs < 3_600_000
      ? state.callsThisHour
      : 0;
  const spent = state.day === new Date(nowMs).toISOString().slice(0, 10) ? state.spentTodayUsd : 0;
  const reason =
    calls >= config.maxCallsPerHour
      ? 'calls'
      : spent + estimateUsd > config.dailyBudgetUsd
        ? 'budget'
        : null;
  return { limited: reason !== null, reason };
}

export function shouldTriggerSilence(input: {
  occupiedCount: number;
  lastMessageAtMs: number | null;
  hallSinceMs: number | null;
  lastSilenceAtMs: number | null;
  nowMs: number;
}): boolean {
  if (input.occupiedCount === 0) return false;
  const lastActivity = input.lastMessageAtMs ?? input.hallSinceMs;
  if (lastActivity === null || input.nowMs - lastActivity < 90_000) return false;
  return input.lastSilenceAtMs === null || input.nowMs - input.lastSilenceAtMs >= 180_000;
}

export function estimateCostUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens / 1_000_000) * 1 + (outputTokens / 1_000_000) * 3;
}
export function estimateCallCostUsd(outputTokens: number): number {
  return estimateCostUsd(0, outputTokens);
}

export function truncatePieroReply(value: string): string {
  const cleaned = value
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*(?:Пьеро|Piero)\s*:\s*/i, '')
    .trim()
    .replace(/^[«"']|[»"']$/g, '')
    .trim();
  const sentences =
    cleaned
      .match(/[^.!?]+[.!?]+/g)
      ?.slice(0, 2)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim() || cleaned;
  if (Array.from(sentences).length <= 280) return sentences;
  return `${Array.from(sentences).slice(0, 279).join('').trimEnd()}…`;
}

export function parseAdminUserIds(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}
export function isValidSeatId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 15;
}
export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}
