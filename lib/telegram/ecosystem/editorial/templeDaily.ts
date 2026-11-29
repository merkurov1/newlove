/**
 * The compact «Храм сегодня» line used by the editorial formats.
 *
 * The line is deliberately not a separate draft or format. It is built from the
 * same read-only Temple metrics source as the rest of the ecosystem and prints
 * only the current UTC-day aggregate counts. Daily and lifetime values stay in
 * separate fields for provenance, but only daily values are rendered so no
 * format ever shows a per-ritual breakdown or a lifetime total.
 *
 * A missing daily source is omitted instead of being shown as zero, while a
 * verified zero stays a real zero. If the source answered but one metric is
 * missing, that metric is labelled explicitly as unavailable: it is never
 * replaced by zero and never replaced by a different metric.
 */

import type { TempleMetrics } from '../metrics/temple';
import { DAY_MS, parseTimestamp, type UtcWindow } from '../metrics/windows';
import type { EditorialBlock } from './presentation';
import type { EditorialEvent } from './types';

export type TempleDailySnapshot = {
  window: UtcWindow;
  day: string;
  dailyAvailable: boolean;
  dailyReliable: boolean;
  daily: {
    sparks: number | null;
    sessions: number | null;
    /** Pseudonymous analytics visit keys. For provenance only, never identities. */
    visitors: number | null;
    /**
     * Distinct stable identity keys (`tg:` / `sb:` / `lnk:`) with a successful
     * spark in this UTC-day window. `null` means the ledger did not answer.
     */
    identities: number | null;
    /**
     * Pre-formatted aggregate ritual lines, for example `CALM — 2 завершений`.
     * Retained in the payload for provenance but never rendered in the block.
     */
    rituals: string[];
  };
  /** Kept for payload provenance only; lifetime values are never rendered. */
  cumulativeAvailable: boolean;
  cumulative: {
    sparks: number | null;
    participants: number | null;
    returningParticipants: number | null;
  };
  reliableSince: string | null;
  lifetimeReliableSince: string | null;
};

function payloadString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Returns the UTC day a Temple event describes. Explicit `day` wins, then the
 * start of the measurement window, then the event time.
 */
export function templeEventDay(
  event: Pick<EditorialEvent, 'occurredAt' | 'payload'>
): string | null {
  const explicit = payloadString(event.payload.day);

  if (explicit) return explicit;

  const start = parseTimestamp(event.payload.windowStart);

  if (start !== null) return new Date(start).toISOString().slice(0, 10);

  const occurred = parseTimestamp(event.occurredAt);

  return occurred === null ? null : new Date(occurred).toISOString().slice(0, 10);
}

/**
 * True for a current-day Temple event. The canonical event kind is
 * `temple_daily_metrics`; a legacy daily-shaped `temple_metrics` event with a
 * window of at most one day is accepted too, but a seven-day report is not.
 */
export function isTempleDailyEvent(event: EditorialEvent): boolean {
  if (event.source !== 'temple') return false;
  if (event.eventKind === 'temple_daily_metrics') return true;
  if (event.payload.dailyAvailable === true) return true;
  if (typeof event.payload.dailySparks === 'number') return true;

  const start = parseTimestamp(event.payload.windowStart);
  const end = parseTimestamp(event.payload.windowEnd);

  if (start === null || end === null) return false;

  const duration = end - start;

  return duration > 0 && duration <= DAY_MS;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function hasValue(value: number | null): value is number {
  return value !== null;
}

function sourceCoversStart(reliableSince: string | null, start: string): boolean {
  const reliableMs = parseTimestamp(reliableSince);
  const startMs = parseTimestamp(start);

  return reliableMs !== null && startMs !== null && reliableMs <= startMs;
}

function ritualLines(
  byRitual: Record<string, { starts: number; completions: number }> | null
): string[] {
  if (!byRitual) return [];

  return Object.entries(byRitual)
    .filter(([, value]) => value.completions > 0)
    .sort(([leftName, left], [rightName, right]) => {
      if (right.completions !== left.completions) return right.completions - left.completions;
      return leftName.localeCompare(rightName);
    })
    .slice(0, 3)
    .map(([name, value]) => `${name} — ${value.completions} завершений`);
}

/**
 * Builds the typed daily/lifetime snapshot for one UTC day. The source
 * availability flags come from the metric reader, not from the numeric value,
 * so `0` remains a verified answer and `null` remains unavailable.
 */
export function buildTempleDailySnapshot(
  temple: TempleMetrics,
  window: UtcWindow
): TempleDailySnapshot {
  const cumulative = {
    sparks: count(temple.lifetime.total.value),
    participants: count(temple.lifetime.participants.value),
    returningParticipants: count(temple.lifetime.returningParticipants.value),
  };
  const cumulativeAvailable =
    temple.lifetime.available &&
    [cumulative.sparks, cumulative.participants, cumulative.returningParticipants].some(hasValue);

  return {
    window,
    day: window.start.slice(0, 10),
    dailyAvailable: temple.available,
    dailyReliable: temple.available && sourceCoversStart(temple.reliableSince, window.start),
    daily: {
      sparks: count(temple.sparks.value),
      sessions: count(temple.sessions.value),
      visitors: count(temple.visitors.value),
      identities: count(temple.stableIdentities.value),
      rituals: ritualLines(temple.byRitual.value),
    },
    cumulativeAvailable,
    cumulative,
    reliableSince: temple.reliableSince,
    lifetimeReliableSince: temple.lifetime.reliableSince,
  };
}

/**
 * Serializes the snapshot into the normalized event payload. Every printed
 * number stays in this payload so deterministic validation can prove that the
 * editorial block did not invent a metric.
 *
 * `dailyVisitors` is kept as provenance only. It is a pseudonymous analytics
 * visit count and must never be rendered as "устойчивые идентичности"; that is
 * `dailyStableIdentities`.
 */
export function templeDailyEventPayload(snapshot: TempleDailySnapshot): Record<string, unknown> {
  return {
    title: 'Храм сегодня',
    dailyAvailable: snapshot.dailyAvailable,
    dailyReliable: snapshot.dailyReliable,
    dailySparks: snapshot.daily.sparks,
    dailySessions: snapshot.daily.sessions,
    dailyVisitors: snapshot.daily.visitors,
    dailyStableIdentities: snapshot.daily.identities,
    dailyRituals: snapshot.daily.rituals,
    cumulativeAvailable: snapshot.cumulativeAvailable,
    cumulativeSparks: snapshot.cumulative.sparks,
    cumulativeParticipants: snapshot.cumulative.participants,
    cumulativeReturningParticipants: snapshot.cumulative.returningParticipants,
    windowStart: snapshot.window.start,
    windowEnd: snapshot.window.end,
    day: snapshot.day,
    reliableSince: snapshot.reliableSince,
    lifetimeReliableSince: snapshot.lifetimeReliableSince,
    neverPublished: true,
    crossEcosystem: true,
    verifiableNumber: true,
  };
}

function payloadCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Reads a stored daily Temple payload. An unknown or malformed payload yields
 * no block; it never falls back to the other window or invents a value.
 *
 * Older stored payloads do not have `dailyStableIdentities`. For those the
 * identity metric is explicitly unknown — `dailyVisitors` is not a substitute.
 */
export function parseTempleDailyPayload(
  payload: Record<string, unknown>
): TempleDailySnapshot | null {
  const start = payloadString(payload.windowStart);
  const end = payloadString(payload.windowEnd);

  if (!start || !end) return null;

  const startMs = parseTimestamp(start);
  const endMs = parseTimestamp(end);

  if (startMs === null || endMs === null || endMs <= startMs) return null;

  const dailyValues = [
    payloadCount(payload.dailySparks) ?? payloadCount(payload.sparks),
    payloadCount(payload.dailySessions) ?? payloadCount(payload.sessions),
    payloadCount(payload.dailyVisitors) ?? payloadCount(payload.participants),
  ];
  const dailyAvailable =
    payload.dailyAvailable === true ||
    (payload.dailyAvailable !== false && dailyValues.some(hasValue));
  const cumulative = {
    sparks: payloadCount(payload.cumulativeSparks),
    participants: payloadCount(payload.cumulativeParticipants),
    returningParticipants: payloadCount(payload.cumulativeReturningParticipants),
  };
  const cumulativeAvailable =
    payload.cumulativeAvailable === true ||
    (payload.cumulativeAvailable !== false &&
      [cumulative.sparks, cumulative.participants, cumulative.returningParticipants].some(
        hasValue
      ));
  const ritualSource = Array.isArray(payload.dailyRituals)
    ? payload.dailyRituals
    : Array.isArray(payload.rituals)
      ? payload.rituals
      : [];
  const rituals = ritualSource
    .filter((entry): entry is string => typeof entry === 'string' && Boolean(entry.trim()))
    .map((entry) => entry.trim())
    .slice(0, 3);

  return {
    window: {
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
    },
    day: payloadString(payload.day) ?? new Date(startMs).toISOString().slice(0, 10),
    dailyAvailable,
    dailyReliable: payload.dailyReliable === true,
    daily: {
      sparks: dailyValues[0],
      sessions: dailyValues[1],
      visitors: dailyValues[2],
      // No fallback to dailyVisitors/participants: a visit key is not a stable
      // identity. A missing field stays explicitly unknown.
      identities: payloadCount(payload.dailyStableIdentities),
      rituals,
    },
    cumulativeAvailable,
    cumulative,
    reliableSince: payloadString(payload.reliableSince),
    lifetimeReliableSince: payloadString(payload.lifetimeReliableSince),
  };
}

function plural(value: number, one: string, few: string, many: string): string {
  const absolute = Math.abs(value);
  const hundreds = absolute % 100;
  const tens = absolute % 10;

  if (hundreds > 10 && hundreds < 20) return many;
  if (tens === 1) return one;
  if (tens >= 2 && tens <= 4) return few;

  return many;
}

function sparkLabel(value: number): string {
  return `${value} ${plural(value, 'искра', 'искры', 'искр')}`;
}

function sessionLabel(value: number): string {
  return `${value} ${plural(value, 'сессия', 'сессии', 'сессий')}`;
}

function identityLabel(value: number): string {
  return `${value} ${plural(
    value,
    'устойчивая идентичность',
    'устойчивые идентичности',
    'устойчивых идентичностей'
  )}`;
}

export const UNAVAILABLE_TEMPLE_METRIC = {
  sparks: 'нет данных по искрам',
  identities: 'нет данных по устойчивым идентичностям',
  sessions: 'нет данных по сессиям',
} as const;

/** Canonical separator of the agreed one-line Temple format. */
export const TEMPLE_TODAY_SEPARATOR = ' · ';

/**
 * Builds the metric facts in the agreed order. A missing value is rendered as
 * an explicit unavailable marker, never as `0`.
 */
export function buildTempleTodayFacts(snapshot: TempleDailySnapshot): string[] {
  if (!snapshot.dailyAvailable) return [];

  const facts: string[] = [];

  facts.push(
    hasValue(snapshot.daily.sparks)
      ? sparkLabel(snapshot.daily.sparks)
      : UNAVAILABLE_TEMPLE_METRIC.sparks
  );
  facts.push(
    hasValue(snapshot.daily.identities)
      ? identityLabel(snapshot.daily.identities)
      : UNAVAILABLE_TEMPLE_METRIC.identities
  );
  facts.push(
    hasValue(snapshot.daily.sessions)
      ? sessionLabel(snapshot.daily.sessions)
      : UNAVAILABLE_TEMPLE_METRIC.sessions
  );

  return facts;
}

/**
 * The exact self-contained line used inside Flow Selection:
 * `Храм сегодня: N искр · N устойчивых идентичностей · N сессий`.
 * Returns `null` when the daily source itself is unavailable, so callers omit
 * the block instead of printing three unavailable markers.
 */
export function buildTempleTodayLine(snapshot: TempleDailySnapshot): string | null {
  const facts = buildTempleTodayFacts(snapshot);

  if (facts.length === 0) return null;

  return `Храм сегодня: ${facts.join(TEMPLE_TODAY_SEPARATOR)}.`;
}

/**
 * Presentation strings for the compact daily Temple block inside the Daily
 * Summary. The heading and heading level are supplied by the database-editable
 * Daily Summary template. The metric line itself stays canonical
 * (`Храм сегодня: … · … · …`) so the Daily Summary and Flow Selection cannot
 * drift apart; `paragraphPrefix`/`factSeparator` remain in the schema for
 * already-stored templates but no longer change the metrics line.
 */
export type TempleDailyBlockStyle = {
  heading: string;
  headingLevel: 1 | 2 | 3;
  paragraphPrefix: string;
  factSeparator: string;
  sentenceEnd: string;
};

export const DEFAULT_TEMPLE_DAILY_BLOCK_STYLE: TempleDailyBlockStyle = {
  heading: 'Храм сегодня',
  headingLevel: 2,
  paragraphPrefix: '',
  factSeparator: TEMPLE_TODAY_SEPARATOR,
  sentenceEnd: '.',
};

/**
 * Renders the Daily Summary block: the template heading plus the canonical
 * current UTC-day aggregate line. Per-ritual completions and
 * lifetime/cumulative totals are deliberately not rendered, including when an
 * older stored payload still carries them.
 */
export function buildTempleDailyBlocks(
  snapshot: TempleDailySnapshot,
  style: TempleDailyBlockStyle = DEFAULT_TEMPLE_DAILY_BLOCK_STYLE
): EditorialBlock[] {
  const line = buildTempleTodayLine(snapshot);

  if (!line) return [];

  return [
    { kind: 'heading', level: style.headingLevel, text: style.heading },
    { kind: 'paragraph', text: line },
  ];
}

export function buildTempleDailyBlocksFromPayload(
  payload: Record<string, unknown>,
  style: TempleDailyBlockStyle = DEFAULT_TEMPLE_DAILY_BLOCK_STYLE
): EditorialBlock[] {
  const snapshot = parseTempleDailyPayload(payload);

  return snapshot ? buildTempleDailyBlocks(snapshot, style) : [];
}

/**
 * Self-contained block for formats without a Daily Summary template (Flow
 * Selection): one paragraph, no heading, so it cannot be confused with a
 * section of the digest.
 */
export function buildTempleTodayBlocks(snapshot: TempleDailySnapshot): EditorialBlock[] {
  const line = buildTempleTodayLine(snapshot);

  return line ? [{ kind: 'paragraph', text: line }] : [];
}

export function buildTempleTodayBlocksFromPayload(
  payload: Record<string, unknown>
): EditorialBlock[] {
  const snapshot = parseTempleDailyPayload(payload);

  return snapshot ? buildTempleTodayBlocks(snapshot) : [];
}
