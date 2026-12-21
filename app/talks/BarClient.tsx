'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Maximize2, Minimize2, Settings } from 'lucide-react';
import {
  BAR_DATE_LOCALES,
  BAR_LANGUAGES,
  BAR_LANGUAGE_LABELS,
  isBarLanguage,
  translateBar,
  translateBarError,
  type BarCopyKey,
  type BarLanguage,
} from '@/lib/bar/i18n';
import {
  desiredPose,
  initialPoseState,
  poseWaitMs,
  requestPose,
  tickPose,
  type BarPose,
  type PoseGovernorState,
} from '@/lib/bar/poses';
import { youTubeEmbedUrl, type BarTvKind } from '@/lib/bar/youtube';
import {
  logBarClientDiagnostic,
  mergeBarMessages,
  parseBarRealtimeMessage,
  summarizeDiagnosticError,
  type BarRealtimeMessage,
} from '@/lib/bar/realtime';
import { useBarRealtime, type BarRealtimeStatus } from './useBarRealtime';
import styles from './bar.module.css';

/* ------------------------------------------------------------------ types */

type Me = {
  id: string;
  name: string;
  seatId: number | null;
  isAdmin: boolean;
  banned: boolean;
};

type Seat = {
  id: number;
  occupied: boolean;
  name: string | null;
  initials: string | null;
  mine: boolean;
};

type BarMessage = {
  id: string;
  seatId: number | null;
  kind: 'guest' | 'piero' | 'system';
  body: string;
  name: string | null;
  createdAt: string;
};

type OutgoingStatus = 'sending' | 'sent' | 'failed';

type OutgoingMessage = {
  clientId: string;
  body: string;
  createdAt: string;
  status: OutgoingStatus;
  serverId: string | null;
  error: string | null;
};

type ChatLine = BarMessage & {
  delivery?: OutgoingStatus;
  clientId?: string;
};

type Poke = { id: string; fromName: string; createdAt: string };

type BarTv = {
  kind: BarTvKind;
  videoId: string | null;
  playlistId: string | null;
  updatedAt: string | null;
};

type BoardPost = {
  id: string;
  kind: 'news' | 'notice';
  body: string;
  name: string | null;
  mine: boolean;
  createdAt: string;
  expiresAt: string;
};

type BarState = {
  me: Me | null;
  seats: Seat[];
  messages: BarMessage[];
  piero: { awake: boolean; thinking: boolean; limited?: boolean };
  pokes: Poke[];
  tv: BarTv | null;
  board: BoardPost[];
  full: boolean;
};

const POSE_FILES: Record<BarPose, string> = {
  sleeping: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/01-sleeping.png',
  waking: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/02-waking.png',
  waving: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/03-waving.png',
  listening: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/04-listening.png',
  thinking: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/05-thinking.png',
  laughing: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/06-laughing.png',
  sad: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/07-sad.png',
  pouring: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/08-pouring.png',
  polishing: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/09-polishing.png',
  'watching-tv': 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/10-watching-tv.png',
  'watching-dawn': 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/11-watching-dawn.png',
  warning: 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/talks/poses/12-warning.png',
};

type AdminReport = {
  id: string;
  reporterId: string | null;
  reporterName: string | null;
  targetUserId: string | null;
  targetName: string | null;
  targetSeatId: number | null;
  messageId: string | null;
  messageBody: string | null;
  messageAuthorName: string | null;
  messageCreatedAt: string | null;
  messageSeatId: number | null;
  reason: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
  resolution: string | null;
};

type AdminBan = {
  userId: string;
  name: string | null;
  until: string | null;
  reason: string | null;
  createdAt: string | null;
  active: boolean;
};

type AdminSeat = {
  id: number;
  userId: string | null;
  name: string | null;
  takenAt: string | null;
  lastSeenAt: string | null;
  fresh: boolean;
};

type AdminOps = {
  occupancy: { occupied: number; total: number };
  sessions: { active: number };
  piero: {
    state: string;
    awake: boolean;
    thinking: boolean;
    limited: boolean;
    limitedReason: string | null;
    thinkingSince: string | null;
    lastSilenceAt: string | null;
    callsThisHour: number;
    hourStartedAt: string | null;
    spentTodayUsd: number;
    day: string | null;
    limits: { model: string; maxCallsPerHour: number; dailyBudgetUsd: number };
    lastCallAt: string | null;
    lastSuccessAt: string | null;
    lastErrorAt: string | null;
    lastErrorCode: string | null;
    modelConfigured: boolean;
  };
  moderation: { unresolvedReports: number; activeBans: number };
  recentActivity: {
    messages: Array<{
      id: string;
      kind: string | null;
      seatId: number | null;
      name: string | null;
      body: string | null;
      createdAt: string | null;
    }>;
  };
};

type AdminData = {
  reports: AdminReport[];
  seats: AdminSeat[];
  bans: AdminBan[];
  ops: AdminOps | null;
};

type Toast = { id: number; text: string };

const MAX_MESSAGE_LENGTH = 240;
const MESSAGE_LIFE_MS = 60_000;
const OUTGOING_LIMIT = 20;
const POLL_MS = 8_000;
const HEARTBEAT_MS = 30_000;
const STATE_REQUEST_TIMEOUT_MS = 12_000;
const MESSAGE_REQUEST_TIMEOUT_MS = 15_000;
const API_REQUEST_TIMEOUT_MS = 15_000;
const PRESENCE_TIMEOUT_MS = 180_000;
const TRUSTFM_AMBIENT_STREAM = 'https://radio1.trustfm.net/';

// Writing Mode is driven by viewport geometry, never by focus alone. The iPad
// hardware-keyboard accessory bar and Safari browser chrome are both much
// smaller than these thresholds; a real on-screen keyboard is a substantial
// fraction of the closed-keyboard visual viewport.
const WRITING_MODE_ENTER_RATIO = 0.16;
const WRITING_MODE_EXIT_RATIO = 0.1;
const WRITING_MODE_MIN_ENTER_PX = 120;
const WRITING_MODE_MIN_EXIT_PX = 80;
const WRITING_MODE_BLUR_SETTLE_MS = 400;
const MAX_LAYOUT_SCALE = 1.05;

const NIGHT_STOPS = [
  { city: 'Reykjavík', zone: 'Atlantic/Reykjavik' },
  { city: 'London', zone: 'Europe/London' },
  { city: 'Berlin', zone: 'Europe/Berlin' },
  { city: 'Tbilisi', zone: 'Asia/Tbilisi' },
  { city: 'Almaty', zone: 'Asia/Almaty' },
  { city: 'Bangkok', zone: 'Asia/Bangkok' },
  { city: 'Tokyo', zone: 'Asia/Tokyo' },
  { city: 'Sydney', zone: 'Australia/Sydney' },
  { city: 'Auckland', zone: 'Pacific/Auckland' },
  { city: 'Los Angeles', zone: 'America/Los_Angeles' },
  { city: 'Mexico City', zone: 'America/Mexico_City' },
  { city: 'New York', zone: 'America/New_York' },
] as const;

/* ---------------------------------------------------------------- helpers */

class BarApiError extends Error {
  code: string | null;
  status: number;

  constructor(code: string | null, status: number) {
    super(code ?? `HTTP ${status}`);
    this.name = 'BarApiError';
    this.code = code;
    this.status = status;
  }
}

async function api<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = API_REQUEST_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init?.signal ?? null;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const { signal: _externalSignal, ...rest } = init ?? {};
    const res = await fetch(path, {
      ...rest,
      headers: { 'Content-Type': 'application/json', ...(rest.headers ?? {}) },
      cache: 'no-store',
      signal: controller.signal,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* empty body is fine for some actions */
    }
    if (!res.ok) {
      const code =
        data &&
        typeof data === 'object' &&
        'error' in data &&
        typeof (data as { error: unknown }).error === 'string'
          ? ((data as { error: string }).error as string)
          : null;
      throw new BarApiError(code, res.status);
    }
    return data as T;
  } catch (error) {
    if (error instanceof BarApiError) throw error;
    if (timedOut) throw new BarApiError('timeout', 0);
    if (controller.signal.aborted) throw new BarApiError('aborted', 0);
    throw error;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function normalizeBarState(raw: unknown): BarState {
  if (!raw || typeof raw !== 'object') throw new Error('invalid_state_payload');
  const value = raw as Record<string, unknown>;
  if (
    !Array.isArray(value.seats) ||
    !Array.isArray(value.messages) ||
    !Array.isArray(value.pokes)
  ) {
    throw new Error('invalid_state_payload');
  }
  const piero = value.piero as Record<string, unknown> | null | undefined;
  if (
    !piero ||
    typeof piero !== 'object' ||
    typeof piero.awake !== 'boolean' ||
    typeof piero.thinking !== 'boolean'
  ) {
    throw new Error('invalid_state_payload');
  }
  const meValue = value.me ?? null;
  if (meValue !== null) {
    if (
      typeof meValue !== 'object' ||
      typeof (meValue as { id?: unknown }).id !== 'string'
    ) {
      throw new Error('invalid_state_payload');
    }
  }
  const seats = value.seats.map((seat) => {
    if (!seat || typeof seat !== 'object' || typeof (seat as { id?: unknown }).id !== 'number') {
      throw new Error('invalid_state_payload');
    }
    const entry = seat as Seat;
    return {
      ...entry,
      occupied:
        typeof entry.occupied === 'boolean'
          ? entry.occupied
          : entry.name !== null || entry.initials !== null,
    };
  });
  return {
    me: meValue as Me | null,
    seats,
    messages: mergeBarMessages([], value.messages as BarMessage[], Date.now()),
    piero: {
      awake: piero.awake as boolean,
      thinking: piero.thinking as boolean,
      limited: piero.limited === true,
    },
    pokes: value.pokes as Poke[],
    tv: (value.tv as BarTv | null) ?? null,
    board: Array.isArray(value.board) ? (value.board as BoardPost[]) : [],
    full: value.full === true,
  };
}

function createClientMessageId(): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function describeError(language: BarLanguage, error: unknown, fallbackKey: BarCopyKey): string {
  if (error instanceof BarApiError) {
    const translated = translateBarError(language, error.code, error.status);
    if (translated) return translated;
  }
  return translateBar(language, fallbackKey);
}

function messageOpacity(createdAt: string, now: number): number {
  const age = now - new Date(createdAt).getTime();
  if (Number.isNaN(age) || age >= MESSAGE_LIFE_MS) return 0;
  if (age <= 30_000) return 1;
  // Тает во второй половине минуты, к 60-й секунде почти невидима.
  return Math.max(0.08, 1 - ((age - 30_000) / 30_000) * 0.92);
}

function formatTime(iso: string, language: BarLanguage): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(BAR_DATE_LOCALES[language], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateTime(iso: string | null, language: BarLanguage): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(BAR_DATE_LOCALES[language], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function localHour(date: Date, zone: string): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(date)
    .find((part) => part.type === 'hour')?.value;
  return hour ? Number(hour) : 0;
}

function isNight(date: Date, zone: string): boolean {
  const hour = localHour(date, zone);
  return hour >= 18 || hour < 6;
}

function minutesUntilNight(date: Date, zone: string): number | null {
  if (isNight(date, zone)) return null;

  // Sample real elapsed minutes, not wall-clock hours. Intl therefore handles
  // a skipped/repeated hour at a DST boundary correctly.
  for (let minutes = 1; minutes <= 48 * 60; minutes += 1) {
    if (isNight(new Date(date.getTime() + minutes * 60_000), zone)) return minutes;
  }

  return null;
}

function formatNightTime(date: Date, zone: string, language: BarLanguage): string {
  return new Intl.DateTimeFormat(BAR_DATE_LOCALES[language], {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function NightLine({ now, language }: { now: number; language: BarLanguage }) {
  const date = new Date(now);
  const locations = NIGHT_STOPS.map((stop) => ({
    ...stop,
    night: isNight(date, stop.zone),
    time: formatNightTime(date, stop.zone, language),
    untilNight: minutesUntilNight(date, stop.zone),
  }));
  const active = locations.filter((location) => location.night);
  const next = locations
    .filter((location) => location.untilNight !== null)
    .map((location) => ({ stop: location, minutes: location.untilNight as number }))
    .sort((left, right) => left.minutes - right.minutes)[0];

  return (
    <div
      className={styles.nightLine}
      aria-label={`${translateBar(language, 'nightNow')}: ${active.map((location) => location.city).join(', ')}`}
    >
      <span className={styles.nightLabel}>{translateBar(language, 'nightNow')}</span>
      <span className={styles.nightCities}>
        {active.length > 0 ? (
          active.map((location) => (
            <strong key={location.city} className={styles.nightCity}>
              {location.city} <span>{location.time}</span>
            </strong>
          ))
        ) : (
          <strong className={styles.nightCity}>{translateBar(language, 'nightNone')}</strong>
        )}
      </span>
      <span className={styles.nightNext}>
        {translateBar(language, 'nightNext')} {next?.stop.city ?? '—'}
        {next ? ` +${Math.max(1, Math.round(next.minutes / 60))}h` : ''}
      </span>
    </div>
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function pickString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number') return String(value);
  }
  return null;
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function pickBoolean(record: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
  }
  return null;
}

function parseAdmin(data: unknown): AdminData {
  const root = asRecord(data);
  const rawReports = Array.isArray(data)
    ? data
    : Array.isArray(root.reports)
      ? root.reports
      : Array.isArray(root.complaints)
        ? root.complaints
        : [];
  const rawSeats = Array.isArray(root.seats) ? root.seats : [];
  const rawBans = Array.isArray(root.bans) ? root.bans : [];

  const reports: AdminReport[] = rawReports.map((item, index) => {
    const r = asRecord(item);
    return {
      id: pickString(r, ['id']) ?? `report-${index}`,
      reporterId: pickString(r, ['reporterId', 'reporter_id']),
      reporterName: pickString(r, ['reporterName', 'reporter_name', 'fromName', 'reporter']),
      targetUserId: pickString(r, ['targetUserId', 'target_user_id', 'userId', 'user_id']),
      targetName: pickString(r, ['targetName', 'target_name', 'target', 'userName']),
      targetSeatId: pickNumber(r, ['targetSeatId', 'target_seat_id']),
      messageId: pickString(r, ['messageId', 'message_id']),
      messageBody: pickString(r, ['messageBody', 'message_body', 'body']),
      messageAuthorName: pickString(r, [
        'messageAuthorName',
        'message_display_name',
        'messageAuthor',
      ]),
      messageCreatedAt: pickString(r, ['messageCreatedAt', 'message_created_at']),
      messageSeatId: pickNumber(r, ['messageSeatId', 'message_seat_id']),
      reason: pickString(r, ['reason']),
      createdAt: pickString(r, ['createdAt', 'created_at']),
      resolvedAt: pickString(r, ['resolvedAt', 'resolved_at']),
      resolution: pickString(r, ['resolution']),
    };
  });

  const seats: AdminSeat[] = rawSeats
    .map((item) => {
      const s = asRecord(item);
      const id = pickNumber(s, ['id', 'seatId', 'seat_id']);
      if (id === null) return null;
      return {
        id,
        userId: pickString(s, ['userId', 'user_id']),
        name: pickString(s, ['name', 'display_name', 'displayName']),
        takenAt: pickString(s, ['takenAt', 'taken_at']),
        lastSeenAt: pickString(s, ['lastSeenAt', 'last_seen_at']),
        fresh: pickBoolean(s, ['fresh']) ?? true,
      };
    })
    .filter((seat): seat is AdminSeat => seat !== null);

  const bans: AdminBan[] = rawBans
    .map((item) => {
      const b = asRecord(item);
      const userId = pickString(b, ['userId', 'user_id', 'id']);
      if (!userId) return null;
      const until = pickString(b, ['until']);
      const active =
        pickBoolean(b, ['active']) ?? (until === null || Date.parse(until) > Date.now());
      return {
        userId,
        name: pickString(b, ['name', 'userName', 'targetName']),
        until,
        reason: pickString(b, ['reason']),
        createdAt: pickString(b, ['createdAt', 'created_at']),
        active,
      };
    })
    .filter((ban): ban is AdminBan => ban !== null);

  const opsRoot = root.ops && typeof root.ops === 'object' ? asRecord(root.ops) : null;
  let ops: AdminOps | null = null;
  if (opsRoot) {
    const occupancy = asRecord(opsRoot.occupancy);
    const sessions = asRecord(opsRoot.sessions);
    const pieroRoot = asRecord(opsRoot.piero);
    const limits = asRecord(pieroRoot.limits);
    const moderation = asRecord(opsRoot.moderation);
    const activity = asRecord(opsRoot.recentActivity);
    const rawMessages = Array.isArray(activity.messages) ? activity.messages : [];
    ops = {
      occupancy: {
        occupied: pickNumber(occupancy, ['occupied']) ?? 0,
        total: pickNumber(occupancy, ['total']) ?? 15,
      },
      sessions: {
        active: pickNumber(sessions, ['active']) ?? 0,
      },
      piero: {
        state: pickString(pieroRoot, ['state']) ?? 'sleeping',
        awake: pickBoolean(pieroRoot, ['awake']) ?? false,
        thinking: pickBoolean(pieroRoot, ['thinking']) ?? false,
        limited: pickBoolean(pieroRoot, ['limited']) ?? false,
        limitedReason: pickString(pieroRoot, ['limitedReason', 'limited_reason']),
        thinkingSince: pickString(pieroRoot, ['thinkingSince', 'thinking_since']),
        lastSilenceAt: pickString(pieroRoot, ['lastSilenceAt', 'last_silence_at']),
        callsThisHour: pickNumber(pieroRoot, ['callsThisHour', 'calls_this_hour']) ?? 0,
        hourStartedAt: pickString(pieroRoot, ['hourStartedAt', 'hour_started_at']),
        spentTodayUsd: pickNumber(pieroRoot, ['spentTodayUsd', 'spent_today_usd']) ?? 0,
        day: pickString(pieroRoot, ['day']),
        limits: {
          model: pickString(limits, ['model']) ?? '',
          maxCallsPerHour: pickNumber(limits, ['maxCallsPerHour', 'max_calls_per_hour']) ?? 0,
          dailyBudgetUsd: pickNumber(limits, ['dailyBudgetUsd', 'daily_budget_usd']) ?? 0,
        },
        lastCallAt: pickString(pieroRoot, ['lastCallAt', 'last_call_at']),
        lastSuccessAt: pickString(pieroRoot, ['lastSuccessAt', 'last_success_at']),
        lastErrorAt: pickString(pieroRoot, ['lastErrorAt', 'last_error_at']),
        lastErrorCode: pickString(pieroRoot, ['lastErrorCode', 'last_error_code']),
        modelConfigured: pickBoolean(pieroRoot, ['modelConfigured', 'model_configured']) ?? false,
      },
      moderation: {
        unresolvedReports: pickNumber(moderation, ['unresolvedReports', 'unresolved_reports']) ?? 0,
        activeBans: pickNumber(moderation, ['activeBans', 'active_bans']) ?? 0,
      },
      recentActivity: {
        messages: rawMessages.map((item, index) => {
          const m = asRecord(item);
          return {
            id: pickString(m, ['id']) ?? `activity-${index}`,
            kind: pickString(m, ['kind']),
            seatId: pickNumber(m, ['seatId', 'seat_id']),
            name: pickString(m, ['name', 'display_name']),
            body: pickString(m, ['body']),
            createdAt: pickString(m, ['createdAt', 'created_at']),
          };
        }),
      },
    };
  }

  return { reports, seats, bans, ops };
}

function pieroStateLabel(language: BarLanguage, state: string): string {
  switch (state) {
    case 'awake':
      return translateBar(language, 'pieroStateAwake');
    case 'thinking':
      return translateBar(language, 'pieroStateThinking');
    case 'limited':
      return translateBar(language, 'pieroStateLimited');
    case 'sleeping':
      return translateBar(language, 'pieroStateSleeping');
    default:
      return translateBar(language, 'pieroStateUnknown');
  }
}

function formatLastSeen(language: BarLanguage, iso: string | null, now: number): string {
  if (!iso) return translateBar(language, 'adminNoSignal');
  const seen = new Date(iso).getTime();
  if (Number.isNaN(seen)) return translateBar(language, 'adminNoSignal');
  const seconds = Math.max(0, Math.round((now - seen) / 1000));
  if (seconds < 60) return translateBar(language, 'adminOnline');
  const minutes = Math.round(seconds / 60);
  if (seconds < PRESENCE_TIMEOUT_MS / 1000) {
    return translateBar(language, 'adminQuiet', { minutes });
  }
  return translateBar(language, 'adminPresenceLost');
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isTextEntryElement(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) {
    return !target.readOnly && !target.disabled;
  }
  if (target instanceof HTMLInputElement) {
    if (target.readOnly || target.disabled) return false;
    return !NON_TEXT_INPUT_TYPES.has(target.type);
  }
  return false;
}

/* ------------------------------------------------------------------ client */

export default function BarClient() {
  const [language, setLanguage] = useState<BarLanguage>('ru');
  const [state, setState] = useState<BarState | null>(null);
  const [failures, setFailures] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [cardSeat, setCardSeat] = useState<Seat | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pokedAt, setPokedAt] = useState<number | null>(null);
  const [kickedOut, setKickedOut] = useState(false);
  const [seatLostNotice, setSeatLostNotice] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [banTerm, setBanTerm] = useState<'forever' | 'day' | 'week'>('forever');
  const [banReason, setBanReason] = useState('');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tvControls, setTvControls] = useState(false);
  const [tvExpanded, setTvExpanded] = useState(false);
  const [tvLink, setTvLink] = useState('');
  const [boardTab, setBoardTab] = useState<'news' | 'notice'>('notice');
  const [boardOpen, setBoardOpen] = useState(false);
  const [writingMode, setWritingMode] = useState(false);
  const [tvSettingsOpen, setTvSettingsOpen] = useState(false);
  const [boardDraft, setBoardDraft] = useState('');
  const [poseState, setPoseState] = useState<PoseGovernorState>(() =>
    initialPoseState(Date.now(), false)
  );
  const [displayedPose, setDisplayedPose] = useState<BarPose>('sleeping');
  const [poseFading, setPoseFading] = useState(false);
  const [idleStep, setIdleStep] = useState(0);
  const [greetedAt, setGreetedAt] = useState<number | null>(null);
  const [warnedAt, setWarnedAt] = useState<number | null>(null);
  const [outgoingMessages, setOutgoingMessages] = useState<OutgoingMessage[]>([]);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [networkOnline, setNetworkOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const stateRequestRef = useRef<{
    controller: AbortController;
    superseded: boolean;
    promise: Promise<void>;
  } | null>(null);
  const stateRestartPromiseRef = useRef<Promise<void> | null>(null);
  const stateFailureStreakRef = useRef(0);
  const nextStateAttemptAtRef = useRef(0);
  const realtimeStatusRef = useRef<BarRealtimeStatus>('unavailable');
  const pollingFallbackLoggedRef = useRef(false);
  const outgoingMessagesRef = useRef<OutgoingMessage[]>([]);
  const adminInFlightRef = useRef(false);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const seenPokesRef = useRef<Set<string> | null>(null);
  const prevSeatRef = useRef<number | null>(null);
  const intentionalLeaveRef = useRef(false);
  const toastSeqRef = useRef(0);
  const lastHeartbeatAtRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const chatNearBottomRef = useRef(true);
  const chatLineOffsetsRef = useRef<Map<string, number>>(new Map());
  const prevOccupiedRef = useRef<number | null>(null);
  const prevAwakeRef = useRef<boolean | null>(null);
  const sendLockRef = useRef(false);
  const outgoingSeqRef = useRef(0);
  const announcedMessageIdsRef = useRef<Set<string> | null>(null);
  const announcementTimerRef = useRef<number | null>(null);

  const t = useCallback(
    (key: BarCopyKey, vars?: Record<string, string | number>) => translateBar(language, key, vars),
    [language]
  );

  const updateOutgoing = useCallback(
    (updater: (previous: OutgoingMessage[]) => OutgoingMessage[]) => {
      const next = updater(outgoingMessagesRef.current);
      outgoingMessagesRef.current = next;
      setOutgoingMessages(next);
    },
    []
  );

  useEffect(() => {
    const updateClock = () => setClockNow(Date.now());
    updateClock();
    const id = window.setInterval(updateClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') updateClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const barReady = state !== null;

  // iPad keyboard: track the visual viewport and derive Writing Mode from
  // observed geometry. Geometry is written straight to CSS variables so
  // panning/animations never re-render React; only an actual compact-mode
  // transition updates state. Focus alone never opens Writing Mode.
  useEffect(() => {
    if (!barReady) return;
    const barEl = barRef.current;
    const viewport = window.visualViewport;
    if (!barEl || !viewport) return;
    const bar = barEl;
    const vp = viewport;

    let disposed = false;
    let frame: number | null = null;
    let pinFrame: number | null = null;
    let blurTimer: number | null = null;
    const deferredTimers = new Set<number>();

    let writing = false;
    let baselineHeight = Math.max(1, Math.round(vp.height));
    let baselineWidth = Math.max(1, Math.round(window.innerWidth || vp.width));
    let lastWidth = baselineWidth;
    let lastAppliedHeight = -1;
    let lastAppliedOffsetTop = -1;

    function defer(delay: number, run: () => void) {
      const id = window.setTimeout(() => {
        deferredTimers.delete(id);
        if (!disposed) run();
      }, delay);
      deferredTimers.add(id);
    }

    function isEditableFocused() {
      const active = document.activeElement;
      return isTextEntryElement(active) && bar.contains(active);
    }

    function pinFeedToBottom() {
      if (pinFrame !== null) window.cancelAnimationFrame(pinFrame);
      pinFrame = window.requestAnimationFrame(() => {
        pinFrame = null;
        if (disposed || !chatNearBottomRef.current) return;
        const feed = chatScrollRef.current;
        if (feed) feed.scrollTop = feed.scrollHeight;
      });
    }

    function setWriting(next: boolean) {
      if (writing === next) return;
      writing = next;
      setWritingMode(next);
      if (next && chatNearBottomRef.current) {
        pinFeedToBottom();
        defer(60, pinFeedToBottom);
      }
    }

    function applyGeometry(height: number, offsetTop: number) {
      const roundedHeight = Math.max(1, Math.round(height));
      const roundedOffsetTop = Math.round(offsetTop);
      if (
        roundedHeight === lastAppliedHeight &&
        roundedOffsetTop === lastAppliedOffsetTop
      ) {
        return;
      }
      const heightChanged = roundedHeight !== lastAppliedHeight;
      lastAppliedHeight = roundedHeight;
      lastAppliedOffsetTop = roundedOffsetTop;
      bar.style.setProperty('--bar-vvh', `${roundedHeight}px`);
      bar.style.setProperty('--bar-vvtop', `${roundedOffsetTop}px`);
      if (heightChanged && writing && chatNearBottomRef.current) {
        pinFeedToBottom();
      }
    }

    function sync() {
      frame = null;
      if (disposed) return;

      const rawHeight = vp.height;
      if (!Number.isFinite(rawHeight) || rawHeight <= 0) return;

      // Pinch zoom changes the visual viewport size by design. Leave the
      // layout alone and let Safari pan/zoom the page normally.
      const scale = Number.isFinite(vp.scale) && vp.scale > 0 ? vp.scale : 1;
      if (scale > MAX_LAYOUT_SCALE) return;

      const height = Math.round(rawHeight);
      const layoutWidth = Math.max(1, Math.round(window.innerWidth || vp.width));
      const offsetTop = Math.round(vp.offsetTop);

      // Orientation, split view or a real window resize invalidates the old
      // closed-keyboard baseline. Estimate the new baseline from the previous
      // orientation width if the keyboard stayed open through the rotation.
      if (Math.abs(layoutWidth - lastWidth) > 80) {
        lastWidth = layoutWidth;
        baselineHeight = writing
          ? Math.max(height, baselineWidth || layoutWidth)
          : height;
        baselineWidth = layoutWidth;
      }

      const focused = isEditableFocused();

      if (!writing) {
        if (!focused || height > baselineHeight) {
          baselineHeight = height;
          baselineWidth = layoutWidth;
        }
      } else if (height > baselineHeight) {
        baselineHeight = height;
        baselineWidth = layoutWidth;
      }

      const reduction = baselineHeight - height;
      const enterDelta = Math.max(
        WRITING_MODE_MIN_ENTER_PX,
        baselineHeight * WRITING_MODE_ENTER_RATIO
      );
      const exitDelta = Math.min(
        enterDelta * 0.7,
        Math.max(WRITING_MODE_MIN_EXIT_PX, baselineHeight * WRITING_MODE_EXIT_RATIO)
      );

      if (!writing) {
        if (focused && reduction >= enterDelta) setWriting(true);
      } else if (reduction <= exitDelta) {
        setWriting(false);
        // Keyboard is effectively closed; re-anchor to the current height so
        // repeated open/close cycles cannot accumulate an offset.
        baselineHeight = height;
        baselineWidth = layoutWidth;
      }

      // Outside Writing Mode keep the Bar at its stable closed-keyboard
      // baseline so a hardware keyboard accessory bar or browser chrome
      // fluctuation cannot resize the whole room. In Writing Mode the Bar
      // follows the real visible viewport (above the soft keyboard).
      applyGeometry(writing ? height : baselineHeight, offsetTop);
    }

    function scheduleSync() {
      if (disposed || frame !== null) return;
      frame = window.requestAnimationFrame(sync);
    }

    function onOrientationChange() {
      scheduleSync();
      defer(150, scheduleSync);
      defer(400, scheduleSync);
    }

    function onFocusIn(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node) || !bar.contains(target) || !isTextEntryElement(target)) {
        return;
      }
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      // Safari may publish the keyboard geometry a few frames after focus.
      scheduleSync();
      defer(120, scheduleSync);
      defer(320, scheduleSync);
    }

    function onFocusOut(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node) || !bar.contains(target) || !isTextEntryElement(target)) {
        return;
      }
      defer(0, () => {
        if (disposed || isEditableFocused()) return;
        scheduleSync();
        defer(120, scheduleSync);
        defer(320, scheduleSync);
      });
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (disposed || isEditableFocused() || !writing) return;
        setWriting(false);
        scheduleSync();
        defer(120, scheduleSync);
      }, WRITING_MODE_BLUR_SETTLE_MS);
    }

    vp.addEventListener('resize', scheduleSync);
    vp.addEventListener('scroll', scheduleSync);
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('orientationchange', onOrientationChange);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    sync();

    return () => {
      disposed = true;
      vp.removeEventListener('resize', scheduleSync);
      vp.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', onOrientationChange);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (pinFrame !== null) window.cancelAnimationFrame(pinFrame);
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      for (const id of deferredTimers) window.clearTimeout(id);
      deferredTimers.clear();
    };
  }, [barReady]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('bar-language');
      if (isBarLanguage(stored)) setLanguage(stored);
    } catch {
      /* private mode / storage unavailable */
    }
  }, []);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));

    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen can be denied by the browser or the embedding app.
    }
  }, []);

  const changeLanguage = useCallback((next: BarLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem('bar-language', next);
    } catch {
      /* private mode / storage unavailable */
    }
  }, []);

  const toggleMusic = useCallback(async () => {
    const audio = musicRef.current;
    if (!audio) return;

    if (musicPlaying) {
      audio.pause();
      setMusicPlaying(false);
      return;
    }

    setMusicError(false);
    try {
      await audio.play();
      setMusicPlaying(true);
    } catch {
      setMusicError(true);
      setMusicPlaying(false);
    }
  }, [musicPlaying]);

  useEffect(() => {
    const audio = musicRef.current;
    return () => {
      audio?.pause();
    };
  }, []);

  const pushToast = useCallback((text: string) => {
    const id = ++toastSeqRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6_000);
  }, []);

  const fetchState = useCallback(
    (force = false): Promise<void> | void => {
      if (document.visibilityState === 'hidden' && !force) return;
      if (!force && Date.now() < nextStateAttemptAtRef.current) return;
      if (stateRestartPromiseRef.current) return stateRestartPromiseRef.current;

      const startRequest = (): Promise<void> => {
        const controller = new AbortController();
        const request: {
          controller: AbortController;
          superseded: boolean;
          promise: Promise<void>;
        } = {
          controller,
          superseded: false,
          promise: Promise.resolve(),
        };

        const run = (async () => {
          try {
            const raw = await api<unknown>(
              '/api/talks/state',
              { signal: controller.signal },
              STATE_REQUEST_TIMEOUT_MS
            );
            if (request.superseded) return;
            const next = normalizeBarState(raw);
            if (request.superseded) return;
            const previousStreak = stateFailureStreakRef.current;
            setFailures(0);
            stateFailureStreakRef.current = 0;
            nextStateAttemptAtRef.current = 0;
            if (previousStreak > 0) {
              logBarClientDiagnostic('http-state', 'state_recovered', {
                streak: previousStreak,
              });
            }
            const realtimeStatus = realtimeStatusRef.current;
            if (realtimeStatus === 'reconnecting' || realtimeStatus === 'unavailable') {
              if (!pollingFallbackLoggedRef.current) {
                pollingFallbackLoggedRef.current = true;
                logBarClientDiagnostic('http-state', 'polling_fallback_active');
              }
            } else if (realtimeStatus === 'live') {
              pollingFallbackLoggedRef.current = false;
            }

            // Poke-тосты: на первой загрузке старые не показываем.
            if (seenPokesRef.current === null) {
              seenPokesRef.current = new Set(next.pokes.map((p) => p.id));
            } else {
              for (const poke of next.pokes) {
                if (!seenPokesRef.current.has(poke.id)) {
                  seenPokesRef.current.add(poke.id);
                  pushToast(t('toastPokedBy', { name: poke.fromName }));
                  setPokedAt(Date.now());
                }
              }
            }

            // Seat lost: distinguish an admin kick (heartbeat was recent) from a
            // heartbeat timeout / temporary absence (heartbeat is stale or missing).
            const prevSeat = prevSeatRef.current;
            const nextSeat = next.me?.seatId ?? null;
            if (next.me?.banned) {
              setKickedOut(false);
            }
            if (prevSeat !== null && nextSeat === null && next.me && !intentionalLeaveRef.current) {
              const lastBeat = lastHeartbeatAtRef.current;
              const heartbeatStale =
                lastBeat === null || Date.now() - lastBeat > PRESENCE_TIMEOUT_MS - 15_000;
              if (heartbeatStale) {
                setKickedOut(false);
                setSeatLostNotice(true);
                pushToast(t('toastSeatLost'));
              } else {
                setKickedOut(true);
                setSeatLostNotice(false);
              }
            }
            if (nextSeat !== null) {
              setKickedOut(false);
              setSeatLostNotice(false);
              if (prevSeat !== nextSeat) lastHeartbeatAtRef.current = Date.now();
            }
            prevSeatRef.current = nextSeat;

            setState((prev) => {
              if (!prev) return next;
              const sameViewer = Boolean(
                prev.me && next.me && prev.me.id === next.me.id && !next.me.banned
              );
              if (!sameViewer) return next;
              return {
                ...next,
                messages: mergeBarMessages(prev.messages, next.messages, Date.now()),
              };
            });
          } catch (error) {
            if (request.superseded) return;
            if (error instanceof BarApiError && error.code === 'aborted') return;
            stateFailureStreakRef.current += 1;
            const base = Math.min(
              POLL_MS * 2 ** Math.min(stateFailureStreakRef.current - 1, 3),
              30_000
            );
            const jitter = Math.round(base * 0.2 * Math.random());
            nextStateAttemptAtRef.current =
              Date.now() + Math.min(30_000, base + jitter);
            setFailures((prev) => prev + 1);
            logBarClientDiagnostic('http-state', 'state_request_failed', {
              status: error instanceof BarApiError ? error.status : null,
              code: error instanceof BarApiError ? error.code : 'network_error',
              streak: stateFailureStreakRef.current,
              detail: summarizeDiagnosticError(error),
            });
          } finally {
            if (stateRequestRef.current === request) {
              stateRequestRef.current = null;
            }
          }
        })();

        request.promise = run;
        stateRequestRef.current = request;
        return run;
      };

      const existing = stateRequestRef.current;
      if (existing) {
        if (!force) return existing.promise;
        existing.superseded = true;
        existing.controller.abort();
        let restart: Promise<void> | null = null;
        const restartRun = (async () => {
          try {
            await existing.promise;
          } catch {
            /* the superseded request is intentionally discarded */
          }
          if (stateRestartPromiseRef.current !== restart) return;
          stateRestartPromiseRef.current = null;
          if (document.visibilityState === 'hidden') return;
          await startRequest();
        })();
        restart = restartRun;
        stateRestartPromiseRef.current = restartRun;
        return restartRun;
      }
      return startRequest();
    },
    [pushToast, t]
  );

  useEffect(() => {
    let disposed = false;
    let pollTimer: number | null = null;

    const stopPolling = () => {
      if (pollTimer === null) return;
      window.clearTimeout(pollTimer);
      pollTimer = null;
    };

    const nextDelay = () => {
      const wait = nextStateAttemptAtRef.current - Date.now();
      return wait > 0 ? Math.max(POLL_MS, Math.min(30_000, wait)) : POLL_MS;
    };

    const pageHidden = () => document.visibilityState === 'hidden';

    const schedulePoll = (delay: number) => {
      stopPolling();
      if (disposed || pageHidden()) return;
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        void poll();
      }, delay);
    };

    const poll = async () => {
      if (disposed || pageHidden()) return;
      await fetchState();
      if (disposed || pageHidden()) return;
      schedulePoll(nextDelay());
    };

    const syncNow = async () => {
      if (disposed || pageHidden()) return;
      stopPolling();
      await fetchState(true);
      if (disposed || pageHidden()) return;
      schedulePoll(nextDelay());
    };

    void syncNow();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void syncNow();
      else stopPolling();
    };
    const onOnline = () => {
      void syncNow();
    };
    const onOffline = () => {
      stopPolling();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      disposed = true;
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      const pending = stateRequestRef.current;
      if (pending) {
        pending.superseded = true;
        pending.controller.abort();
        stateRequestRef.current = null;
      }
      stateRestartPromiseRef.current = null;
    };
  }, [fetchState]);

  useEffect(() => {
    const updateOnline = () => setNetworkOnline(navigator.onLine);
    updateOnline();
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  // Секундный тик нужен только пока на экране есть затухающая реплика, poke
  // или открытая админка с относительным временем presence.
  useEffect(() => {
    const hasExpiringMessage = state?.messages.some((message) => {
      const createdAt = Date.parse(message.createdAt);
      return Number.isFinite(createdAt) && Date.now() - createdAt < MESSAGE_LIFE_MS;
    });
    const hasVisibleTimer = hasExpiringMessage || pokedAt !== null || adminOpen;
    if (document.visibilityState === 'hidden' || !hasVisibleTimer) return;

    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [adminOpen, pokedAt, state?.messages]);

  useEffect(() => {
    if (pokedAt === null) return;
    const remaining = Math.max(0, 5_000 - (Date.now() - pokedAt));
    const id = window.setTimeout(() => setPokedAt(null), remaining);
    return () => window.clearTimeout(id);
  }, [pokedAt]);

  const me = state?.me ?? null;
  const seated = me?.seatId != null;

  const handleRealtimeMessage = useCallback((message: BarRealtimeMessage) => {
    setState((prev) => {
      if (!prev || !prev.me || prev.me.banned || prev.me.seatId == null) return prev;
      if (prev.messages.some((existing) => existing.id === message.id)) return prev;
      const messages = mergeBarMessages(prev.messages, [message], Date.now());
      if (messages.length === prev.messages.length && messages.every((m, i) => m === prev.messages[i])) {
        return prev;
      }
      return { ...prev, messages };
    });
  }, []);

  const resyncAfterReconnect = useCallback(() => {
    void fetchState(true);
  }, [fetchState]);

  const realtimeStatus = useBarRealtime(
    seated && Boolean(me) && me?.banned !== true,
    handleRealtimeMessage,
    resyncAfterReconnect
  );
  realtimeStatusRef.current = realtimeStatus;

  // Owner's player-controls preference: off means he watches as a guest.
  useEffect(() => {
    try {
      setTvControls(window.localStorage.getItem('bar-tv-controls') === '1');
    } catch {
      /* storage unavailable */
    }
  }, []);

  const changeTvControls = useCallback((next: boolean) => {
    setTvControls(next);
    try {
      window.localStorage.setItem('bar-tv-controls', next ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  }, []);

  // Preload every pose once so a change never flashes an empty circle.
  useEffect(() => {
    for (const src of Object.values(POSE_FILES)) {
      const img = new window.Image();
      img.src = src;
    }
  }, []);

  // Traditional chat window, ephemeral lines: guest/system replicas live
  // their minute in the list; Pierrot never enters the chat — his line
  // lives in the scene, by him. Confirmed messages are keyed by their
  // persistent server id; local outgoing rows are only for delivery state.
  const outgoingServerMessageIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of outgoingMessages) {
      ids.add(item.clientId);
      if (item.serverId) ids.add(item.serverId);
    }
    return ids;
  }, [outgoingMessages]);

  const chatLines = useMemo<ChatLine[]>(() => {
    const serverLines = (state?.messages ?? []).filter(
      (message) =>
        message.kind !== 'piero' &&
        messageOpacity(message.createdAt, now) > 0 &&
        !outgoingServerMessageIds.has(message.id)
    ) as ChatLine[];
    const localLines: ChatLine[] = outgoingMessages
      .filter((item) => item.status !== 'sent' || messageOpacity(item.createdAt, now) > 0)
      .map((item) => ({
        id: item.serverId ?? item.clientId,
        seatId: me?.seatId ?? null,
        kind: 'guest',
        body: item.body,
        name: me?.name ?? null,
        createdAt: item.createdAt,
        delivery: item.status,
        clientId: item.clientId,
      }));
    return [...serverLines, ...localLines].sort((left, right) => {
      const delta = Date.parse(left.createdAt) - Date.parse(right.createdAt);
      if (delta !== 0) return delta;
      return left.id.localeCompare(right.id);
    });
  }, [
    state?.messages,
    outgoingServerMessageIds,
    outgoingMessages,
    now,
    me?.seatId,
    me?.name,
  ]);

  const lastChatLineId = chatLines[chatLines.length - 1]?.id ?? '';

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const measure = () => {
      const feedTop = el.getBoundingClientRect().top;
      const offsets = new Map<string, number>();
      el.querySelectorAll<HTMLElement>('[data-line-id]').forEach((node) => {
        const id = node.dataset.lineId;
        if (!id) return;
        offsets.set(id, node.getBoundingClientRect().top - feedTop + el.scrollTop);
      });
      return offsets;
    };

    // Only follow the room while the reader is already at the bottom.
    // Reading older lines must not force-scroll; if expired lines disappear
    // above the viewport, keep a surviving anchor line visually in place.
    if (chatNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      const previous = chatLineOffsetsRef.current;
      const current = measure();
      let delta = 0;
      for (const [id, nextOffset] of current) {
        const previousOffset = previous.get(id);
        if (previousOffset === undefined) continue;
        delta = nextOffset - previousOffset;
        break;
      }
      if (delta !== 0) el.scrollTop = Math.max(0, el.scrollTop + delta);
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (el.scrollTop > maxScroll) el.scrollTop = maxScroll;
    }
    chatLineOffsetsRef.current = measure();
  }, [lastChatLineId, chatLines]);

  // A server-confirmed copy (Realtime or HTTP polling) is the source of truth:
  // if the POST response was lost after the INSERT, reconcile the local line by
  // persistent id instead of leaving a failed duplicate behind.
  useEffect(() => {
    const serverMessages = state?.messages;
    if (!serverMessages || serverMessages.length === 0) return;
    const byId = new Map(serverMessages.map((message) => [message.id, message]));
    const reconciledBodies: string[] = [];
    updateOutgoing((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.status === 'sent') return item;
        const match =
          byId.get(item.clientId) ?? (item.serverId ? byId.get(item.serverId) : undefined);
        if (!match) return item;
        changed = true;
        reconciledBodies.push(item.body);
        return {
          ...item,
          status: 'sent' as const,
          serverId: match.id,
          createdAt: match.createdAt,
          error: null,
        };
      });
      return changed ? next : prev;
    });
    if (reconciledBodies.length > 0) {
      setDraft((current) =>
        reconciledBodies.includes(current.trim()) ? '' : current
      );
    }
  }, [state?.messages, updateOutgoing]);

  useEffect(() => {
    updateOutgoing((prev) => {
      const next = prev.filter(
        (item) => item.status !== 'sent' || messageOpacity(item.createdAt, now) > 0
      );
      return next.length === prev.length ? prev : next;
    });
  }, [now, updateOutgoing]);

  // Announce only fresh incoming lines, never the whole rendered history.
  useEffect(() => {
    const seen = announcedMessageIdsRef.current;
    if (seen === null) {
      announcedMessageIdsRef.current = new Set(chatLines.map((line) => line.id));
      return;
    }
    const fresh = chatLines.filter((line) => !seen.has(line.id));
    for (const line of chatLines) seen.add(line.id);
    if (seen.size > 200) {
      announcedMessageIdsRef.current = new Set(chatLines.map((line) => line.id));
    }
    const incoming = fresh.filter(
      (line) =>
        !line.delivery && !(line.seatId !== null && line.seatId === me?.seatId)
    );
    if (incoming.length === 0) return;
    const latest = incoming[incoming.length - 1];
    const name = latest.kind === 'system' ? t('barName') : (latest.name ?? t('guest'));
    setLiveAnnouncement(`${name}: ${latest.body}`);
    if (announcementTimerRef.current !== null) {
      window.clearTimeout(announcementTimerRef.current);
    }
    announcementTimerRef.current = window.setTimeout(() => {
      announcementTimerRef.current = null;
      setLiveAnnouncement('');
    }, 5_000);
  }, [chatLines, me?.seatId, t]);

  useEffect(
    () => () => {
      if (announcementTimerRef.current !== null) {
        window.clearTimeout(announcementTimerRef.current);
      }
    },
    []
  );

  // Idle choreography: when nothing happens, Pierrot quietly gets on with
  // the bar — polishing, pouring, watching the TV, watching for dawn.
  useEffect(() => {
    if (!state?.piero.awake) return;
    const id = window.setInterval(() => setIdleStep((step) => step + 1), 18_000);
    return () => window.clearInterval(id);
  }, [state?.piero.awake]);

  // Someone arrived: greet. Empty room wakes him.
  useEffect(() => {
    if (!state) return;
    const occupiedNow = state.seats.filter((seat) => seat.occupied).length;
    if (prevOccupiedRef.current !== null && occupiedNow > prevOccupiedRef.current) {
      setGreetedAt(Date.now());
    }
    prevOccupiedRef.current = occupiedNow;
    if (prevAwakeRef.current === false && state.piero.awake) {
      setPoseState((prev) => requestPose(prev, 'waking', Date.now()));
      setGreetedAt(Date.now());
    }
    prevAwakeRef.current = state.piero.awake;
  }, [state]);

  const freshPieroLine = useMemo(() => {
    if (!state) return null;
    const lines = state.messages.filter((message) => message.kind === 'piero');
    return lines.length ? lines[lines.length - 1] : null;
  }, [state]);

  // Pierrot decides his own pose; the governor enforces the calm rhythm.
  useEffect(() => {
    if (!state) return;
    const nowMs = Date.now();
    const wanted = desiredPose({
      awake: state.piero.awake,
      thinking: state.piero.thinking,
      limited: state.piero.limited === true,
      pieroLine: freshPieroLine?.body ?? null,
      greeted: greetedAt !== null && nowMs - greetedAt < 8_000,
      warned: warnedAt !== null && nowMs - warnedAt < 8_000,
      idleStep,
    });
    setPoseState((prev) => requestPose(prev, wanted, nowMs));
  }, [state, freshPieroLine, greetedAt, warnedAt, idleStep]);

  useEffect(() => {
    const wait = poseWaitMs(poseState, Date.now());
    if (wait === null) return;
    const id = window.setTimeout(
      () => setPoseState((prev) => tickPose(prev, Date.now())),
      Math.max(50, wait)
    );
    return () => window.clearTimeout(id);
  }, [poseState]);

  // One pose at a time: fade the circle to dark, swap, fade back. No overlap,
  // no background flicker.
  useEffect(() => {
    if (poseState.current === displayedPose) return;
    setPoseFading(true);
    const id = window.setTimeout(() => {
      setDisplayedPose(poseState.current);
      setPoseFading(false);
    }, 380);
    return () => window.clearTimeout(id);
  }, [poseState, displayedPose]);

  // Heartbeat, пока сидит (в т.ч. вторая вкладка — место одно, просто держим его).
  useEffect(() => {
    if (!seated) return;
    let beatId: number | null = null;
    const beat = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const result = await api<{ ok: boolean; seatId: number | null }>('/api/talks/heartbeat', {
          method: 'POST',
        });
        if (typeof result.seatId === 'number') {
          lastHeartbeatAtRef.current = Date.now();
        } else if (lastHeartbeatAtRef.current !== null) {
          await fetchState();
        }
      } catch {
        /* state polling surfaces connectivity failures */
      }
    };
    const start = () => {
      if (beatId !== null || document.visibilityState === 'hidden') return;
      void beat();
      beatId = window.setInterval(() => void beat(), HEARTBEAT_MS);
    };
    const stop = () => {
      if (beatId === null) return;
      window.clearInterval(beatId);
      beatId = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    const onOnline = () => start();
    const onOffline = () => stop();

    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [seated, fetchState]);

  const fetchAdmin = useCallback(async (force = false) => {
    if (document.visibilityState === 'hidden' && !force) return;
    if (adminInFlightRef.current) return;
    adminInFlightRef.current = true;
    try {
      const data = await api<unknown>('/api/talks/admin');
      setAdminData(parseAdmin(data));
      setAdminError(null);
    } catch (err) {
      setAdminError(describeError(language, err, 'adminLoadFailed'));
    } finally {
      adminInFlightRef.current = false;
    }
  }, [language]);

  useEffect(() => {
    if (!adminOpen || !me?.isAdmin) return;
    void fetchAdmin(true);
    const id = window.setInterval(() => void fetchAdmin(), 10_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchAdmin(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [adminOpen, me?.isAdmin, fetchAdmin]);

  useEffect(() => {
    if (!adminOpen && !boardOpen && !tvExpanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setAdminOpen(false);
      setBoardOpen(false);
      setTvExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminOpen, boardOpen, tvExpanded]);

  /* -------------------------------------------------------------- actions */

  const claimSeat = async (seatId: number) => {
    setBusy('seat');
    try {
      await api('/api/talks/seat', { method: 'POST', body: JSON.stringify({ seatId }) });
      setSelectedSeat(null);
      setSeatLostNotice(false);
      intentionalLeaveRef.current = false;
      await fetchState();
    } catch (err) {
      pushToast(describeError(language, err, 'toastSeatFailed'));
      setSelectedSeat(null);
      await fetchState();
    } finally {
      setBusy(null);
    }
  };

  const leaveSeat = async () => {
    setBusy('leave');
    intentionalLeaveRef.current = true;
    try {
      await api('/api/talks/seat', { method: 'DELETE' });
      await fetchState();
    } catch (err) {
      pushToast(describeError(language, err, 'toastLeaveFailed'));
    } finally {
      setBusy(null);
      window.setTimeout(() => {
        intentionalLeaveRef.current = false;
      }, 3_000);
    }
  };

  const submitMessage = async (rawBody: string, clientId: string) => {
    const body = rawBody.trim();
    if (!body || sendLockRef.current) return;
    sendLockRef.current = true;
    setSendingMessage(true);
    updateOutgoing((prev) => {
      if (prev.some((item) => item.clientId === clientId)) {
        return prev.map((item) =>
          item.clientId === clientId
            ? { ...item, status: 'sending' as const, error: null }
            : item
        );
      }
      return [
        ...prev.slice(-(OUTGOING_LIMIT - 1)),
        {
          clientId,
          body,
          createdAt: new Date().toISOString(),
          status: 'sending' as const,
          serverId: null,
          error: null,
        },
      ];
    });
    try {
      const result = await api<{ ok?: boolean; message?: unknown }>(
        '/api/talks/message',
        {
          method: 'POST',
          body: JSON.stringify({ body, clientId }),
        },
        MESSAGE_REQUEST_TIMEOUT_MS
      );
      const confirmed = parseBarRealtimeMessage(result?.message);
      if (!confirmed) throw new Error('invalid_server_message');
      setState((prev) => {
        if (!prev || !prev.me || prev.me.banned) return prev;
        return {
          ...prev,
          messages: mergeBarMessages(prev.messages, [confirmed], Date.now()),
        };
      });
      updateOutgoing((prev) =>
        prev.map((item) =>
          item.clientId === clientId
            ? {
                ...item,
                status: 'sent' as const,
                serverId: confirmed.id,
                createdAt: confirmed.createdAt,
                error: null,
              }
            : item
        )
      );
      setDraft((current) => (current.trim() === body ? '' : current));
    } catch (err) {
      const currentItem = outgoingMessagesRef.current.find(
        (item) => item.clientId === clientId
      );
      // The broadcast/poll may have already confirmed the INSERT even though
      // the HTTP response was lost; never downgrade a confirmed line.
      if (currentItem?.status === 'sent') return;
      const errorText = describeError(language, err, 'toastMessageFailed');
      logBarClientDiagnostic('message-send', 'message_send_failed', {
        status: err instanceof BarApiError ? err.status : null,
        code: err instanceof BarApiError ? err.code : 'network_error',
        detail: summarizeDiagnosticError(err),
      });
      updateOutgoing((prev) =>
        prev.map((item) =>
          item.clientId === clientId && item.status !== 'sent'
            ? { ...item, status: 'failed' as const, error: errorText }
            : item
        )
      );
      // Keep a new draft the guest started typing; otherwise restore the
      // failed line so it can be edited or retried without retyping.
      setDraft((current) => (current.trim() ? current : body));
      pushToast(errorText);
    } finally {
      sendLockRef.current = false;
      setSendingMessage(false);
    }
  };

  const sendMessage = () => {
    const body = draft.trim();
    if (!body || sendLockRef.current) return;
    const clientId = createClientMessageId();
    setDraft('');
    void submitMessage(body, clientId);
  };

  const retryOutgoing = (clientId: string) => {
    const item = outgoingMessages.find((entry) => entry.clientId === clientId);
    if (!item || item.status !== 'failed' || sendLockRef.current) return;
    void submitMessage(item.body, item.clientId);
  };

  const pokeSeat = async (seat: Seat) => {
    setBusy('poke');
    try {
      await api('/api/talks/poke', { method: 'POST', body: JSON.stringify({ seatId: seat.id }) });
      pushToast(t('toastYouPoked', { name: seat.name ?? t('guest') }));
      setCardSeat(null);
    } catch (err) {
      pushToast(describeError(language, err, 'toastPokeFailed'));
    } finally {
      setBusy(null);
    }
  };

  const reportSeat = async (seat: Seat) => {
    setBusy('report');
    try {
      await api('/api/talks/report', {
        method: 'POST',
        body: JSON.stringify({
          targetSeatId: seat.id,
          reason: reportReason.trim() || undefined,
        }),
      });
      pushToast(t('toastReportSent'));
      setWarnedAt(Date.now());
      setCardSeat(null);
      setReporting(false);
      setReportReason('');
    } catch (err) {
      pushToast(describeError(language, err, 'toastReportFailed'));
    } finally {
      setBusy(null);
    }
  };

  const reportMessage = async (message: BarMessage) => {
    if (busy === 'report-message') return;
    setBusy('report-message');
    try {
      await api('/api/talks/report', {
        method: 'POST',
        body: JSON.stringify({ messageId: message.id, targetSeatId: message.seatId ?? undefined }),
      });
      pushToast(t('toastReportSent'));
      setWarnedAt(Date.now());
    } catch (err) {
      pushToast(describeError(language, err, 'toastReportFailed'));
    } finally {
      setBusy(null);
    }
  };

  const saveTvLink = async (clear: boolean) => {
    setBusy('tv');
    try {
      await api('/api/talks/tv', {
        method: 'POST',
        body: JSON.stringify(clear ? { clear: true } : { url: tvLink.trim() }),
      });
      pushToast(t('tvLinkSaved'));
      setTvLink('');
      await fetchState(true);
    } catch (err) {
      pushToast(describeError(language, err, 'tvLinkFailed'));
    } finally {
      setBusy(null);
    }
  };

  const postBoard = async () => {
    const body = boardDraft.trim();
    if (!body || busy === 'board') return;
    setBusy('board');
    try {
      await api('/api/talks/board', {
        method: 'POST',
        body: JSON.stringify({ kind: boardTab, body }),
      });
      pushToast(t('boardPosted'));
      setBoardDraft('');
      await fetchState(true);
    } catch (err) {
      pushToast(describeError(language, err, 'boardPostFailed'));
    } finally {
      setBusy(null);
    }
  };

  const deleteBoard = async (post: BoardPost) => {
    setBusy(`board-${post.id}`);
    try {
      await api('/api/talks/board', {
        method: 'DELETE',
        body: JSON.stringify({ id: post.id }),
      });
      await fetchState(true);
    } catch (err) {
      pushToast(describeError(language, err, 'boardPostFailed'));
    } finally {
      setBusy(null);
    }
  };

  const adminAction = async (
    action: 'kick' | 'ban' | 'unban' | 'resolve',
    input: { userId?: string; reportId?: string; reason?: string | null; resolution?: string }
  ) => {
    const key = `admin-${action}-${input.userId ?? input.reportId ?? 'x'}`;
    setBusy(key);
    try {
      const until =
        action === 'ban' && banTerm !== 'forever'
          ? new Date(Date.now() + (banTerm === 'day' ? 86_400_000 : 7 * 86_400_000)).toISOString()
          : undefined;
      const body =
        action === 'resolve'
          ? {
              action,
              reportId: input.reportId,
              resolution: input.resolution ?? 'resolved',
            }
          : action === 'unban'
            ? { action, userId: input.userId }
            : action === 'kick'
              ? { action, userId: input.userId, reportId: input.reportId }
              : {
                  action,
                  userId: input.userId,
                  until,
                  reason: input.reason ?? (banReason.trim() || null),
                  reportId: input.reportId,
                };
      await api('/api/talks/admin', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      pushToast(
        action === 'kick'
          ? t('toastKicked')
          : action === 'ban'
            ? t('toastBanned')
            : action === 'unban'
              ? t('toastUnbanned')
              : t('toastReportClosed')
      );
      if (action === 'ban') setBanReason('');
      await Promise.all([fetchAdmin(true), fetchState(true)]);
    } catch (err) {
      pushToast(describeError(language, err, 'toastActionFailed'));
    } finally {
      setBusy(null);
    }
  };

  /* -------------------------------------------------------------- derived */

  const occupied = useMemo(
    () => (state ? state.seats.filter((seat) => seat.occupied).length : 0),
    [state]
  );

  const sortedMessages = useMemo(
    () =>
      state
        ? [...state.messages].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          )
        : [],
    [state]
  );

  const visibleMessages = useMemo(
    () => sortedMessages.filter((message) => messageOpacity(message.createdAt, now) > 0),
    [sortedMessages, now]
  );

  const pieroLine = useMemo(() => {
    const lines = visibleMessages.filter((m) => m.kind === 'piero');
    return lines.length ? lines[lines.length - 1] : null;
  }, [visibleMessages]);

  const systemLine = useMemo(() => {
    const lines = visibleMessages.filter((m) => m.kind === 'system');
    return lines.length ? lines[lines.length - 1] : null;
  }, [visibleMessages]);

  // HTTP state is the primary connection. One transient failure is tolerated;
  // several consecutive failures move to reconnecting/offline. Realtime is an
  // optional fast-delivery channel and never changes HTTP connectivity.
  const connectionState: 'connected' | 'reconnecting' | 'offline' =
    !networkOnline || failures >= 3
      ? 'offline'
      : failures >= 2
        ? 'reconnecting'
        : 'connected';
  const offline = connectionState === 'offline';
  const connectionClassName =
    connectionState === 'offline'
      ? styles.connectionOffline
      : connectionState === 'reconnecting'
        ? styles.connectionReconnecting
        : styles.connectionConnected;
  const connectionLabelKey: BarCopyKey =
    connectionState === 'offline'
      ? 'statusOffline'
      : connectionState === 'reconnecting'
        ? 'statusReconnecting'
        : 'statusConnected';
  const pokedRecently = pokedAt !== null && now - pokedAt < 5_000;

  /* ---------------------------------------------------------------- views */

  if (!state) {
    return (
      <div className={styles.centerScreen} lang={language}>
        <p className={styles.monoLabel}>{t('brand')}</p>
        {offline ? (
          <>
            <h1 className={styles.title}>{t('connectionLostTitle')}</h1>
            <p className={styles.muted}>{t('connectionLostBody')}</p>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void fetchState()}
            >
              {t('reconnect')}
            </button>
          </>
        ) : (
          <p className={styles.muted}>{t('loading')}</p>
        )}
      </div>
    );
  }

  const banned = me?.banned === true;
  const showOutside = banned || (kickedOut && !seated);
  const showDoor = !me;
  const showFull = !!me && !seated && !showOutside && state.full;
  const showChoose = !!me && !seated && !showOutside && !state.full;

  const onSeatTap = (seat: Seat) => {
    if (showDoor || showOutside || showFull) {
      if (seat.occupied && !seat.mine && seat.name !== null) {
        setCardSeat(seat);
        setReporting(false);
        setReportReason('');
      }
      return;
    }
    if (seated) {
      if (!seat.mine && seat.occupied) {
        setCardSeat(seat);
        setReporting(false);
        setReportReason('');
      }
      return;
    }
    // Выбор места
    if (!seat.occupied) {
      setSelectedSeat(seat.id);
    } else if (!seat.mine) {
      setCardSeat(seat);
      setReporting(false);
      setReportReason('');
    }
  };

  const pieroCaption = !state.piero.awake
    ? t('pieroSleeping')
    : state.piero.limited
      ? t('pieroLimited')
      : state.piero.thinking
        ? t('pieroThinking')
        : t('pieroAwake');

  const activeReports = adminData ? adminData.reports.filter((report) => !report.resolvedAt) : [];
  const resolvedReports = adminData ? adminData.reports.filter((report) => report.resolvedAt) : [];
  const tvEmbedUrl = state.tv
    ? youTubeEmbedUrl(state.tv, { controls: me?.isAdmin === true && tvControls })
    : null;

  return (
    <div
      ref={barRef}
      className={`${styles.bar} ${writingMode ? styles.barWriting : ''}`}
      lang={language}
      data-bar-shell="true"
      data-writing-mode={writingMode ? 'true' : 'false'}
    >
      {offline && (
        <div className={styles.offlineBanner} role="alert">
          <span>
            {t('offlineBanner')}
            {seated ? t('offlineHeld') : ''}
          </span>
          <button type="button" className={styles.ghostButton} onClick={() => void fetchState()}>
            {t('reconnect')}
          </button>
        </div>
      )}

      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <span className={styles.brandDiamond} aria-hidden="true" />
          <div>
            <h1 className={styles.brandTitle}>{t('title')}</h1>
            <span className={styles.brandSub}>{t('headerOpen')}</span>
          </div>
        </div>
        <div className={styles.headerRight}>
          <span className={styles.occupiedLabel}>{t('occupiedCount', { occupied })}</span>
          {me && !banned && (
            <button
              type="button"
              className={styles.headerButton}
              aria-expanded={boardOpen}
              onClick={() => setBoardOpen((open) => !open)}
            >
              {t('boardTitle')}
            </button>
          )}
          <button
            type="button"
            className={`${styles.musicButton} ${musicPlaying ? styles.musicButtonActive : ''}`}
            aria-pressed={musicPlaying}
            onClick={() => void toggleMusic()}
            title={musicPlaying ? t('musicOff') : t('musicOn')}
          >
            <span className={styles.musicSignal} aria-hidden="true">{musicPlaying ? ')))' : '···'}</span>
            {musicPlaying ? t('musicOff') : t('musicOn')}
          </button>
          <button
            type="button"
            className={`${styles.fullscreenButton} ${isFullscreen ? styles.fullscreenButtonActive : ''}`}
            aria-label={isFullscreen ? t('fullscreenOff') : t('fullscreenOn')}
            aria-pressed={isFullscreen}
            title={isFullscreen ? t('fullscreenOff') : t('fullscreenOn')}
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? (
              <Minimize2 size={16} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Maximize2 size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
          <div className={styles.languageSwitcher} role="group" aria-label={t('languageLabel')}>
            {BAR_LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                className={`${styles.languageButton} ${
                  language === lang ? styles.languageButtonActive : ''
                }`}
                aria-pressed={language === lang}
                onClick={() => changeLanguage(lang)}
              >
                {BAR_LANGUAGE_LABELS[lang]}
              </button>
            ))}
          </div>
        </div>
      </header>

      <audio
        ref={musicRef}
        src={TRUSTFM_AMBIENT_STREAM}
        preload="none"
        onEnded={() => setMusicPlaying(false)}
        onError={() => {
          setMusicError(true);
          setMusicPlaying(false);
        }}
        aria-hidden="true"
      />
      {musicError && <p className={styles.musicError}>{t('musicError')}</p>}

      <NightLine now={clockNow} language={language} />

      {showOutside ? (
        <section className={styles.centerScreen}>
          <PieroFigure
            pose="sleeping"
            fading={false}
            awake={false}
            thinking={false}
            caption={t('pieroSilent')}
            alt={t('pieroName')}
          />
          <h2 className={styles.subtitle}>{t('outsideTitle')}</h2>
          <p className={styles.muted}>{banned ? t('outsideBanned') : t('outsideKicked')}</p>
          {!banned && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setKickedOut(false)}
            >
              {t('backToDoor')}
            </button>
          )}
        </section>
      ) : (
        <>
          <section className={styles.stage} aria-label={t('tvTitle')}>
            <div className={styles.tvWall}>
              {state.tv ? (
                <div
                  className={`${styles.tvFrame} ${tvExpanded ? styles.tvFrameExpanded : ''}`}
                  role={tvExpanded ? 'dialog' : undefined}
                  aria-modal={tvExpanded ? true : undefined}
                  aria-label={tvExpanded ? t('tvTitle') : undefined}
                >
                  <iframe
                    className={styles.tvEmbed}
                    src={tvEmbedUrl ?? undefined}
                    title={t('tvTitle')}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    tabIndex={tvExpanded ? 0 : -1}
                  />
                  {!tvExpanded && (
                    <button
                      type="button"
                      className={styles.tvExpandHit}
                      onClick={() => setTvExpanded(true)}
                      aria-label={t('tvExpand')}
                    />
                  )}
                  {!tvExpanded && (
                    <span className={styles.tvBadge}>
                      {t('tvTitle')} ·{' '}
                      {state.tv.kind === 'live'
                        ? t('tvKindLive')
                        : state.tv.kind === 'playlist'
                          ? t('tvKindPlaylist')
                          : t('tvKindVideo')}
                    </span>
                  )}
                  {tvExpanded && (
                    <button
                      type="button"
                      className={`${styles.ghostButton} ${styles.tvModalClose}`}
                      onClick={() => setTvExpanded(false)}
                    >
                      {t('tvClose')}
                    </button>
                  )}
                </div>
              ) : (
                <div className={`${styles.tvFrame} ${styles.tvDark}`}>
                  <span className={styles.tvEmpty}>{t('tvEmpty')}</span>
                </div>
              )}
              {me?.isAdmin && (
                <button
                  type="button"
                  className={`${styles.tvSettingsButton} ${tvSettingsOpen ? styles.tvSettingsButtonActive : ''}`}
                  aria-expanded={tvSettingsOpen}
                  aria-label={tvSettingsOpen ? t('tvSettingsHide') : t('tvSettingsShow')}
                  title={tvSettingsOpen ? t('tvSettingsHide') : t('tvSettingsShow')}
                  onClick={() => setTvSettingsOpen((open) => !open)}
                >
                  <Settings size={17} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
              {me?.isAdmin && tvSettingsOpen && (
                <div className={styles.tvAdmin}>
                  <label className={styles.tvToggle}>
                    <input
                      type="checkbox"
                      checked={tvControls}
                      onChange={(event) => changeTvControls(event.target.checked)}
                    />
                    {t('tvControls')}
                  </label>
                  <input
                    className={styles.input}
                    value={tvLink}
                    onChange={(event) => setTvLink(event.target.value)}
                    placeholder={t('tvLinkPlaceholder')}
                    aria-label={t('tvLinkPlaceholder')}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={!tvLink.trim() || busy === 'tv'}
                    onClick={() => void saveTvLink(false)}
                  >
                    {t('tvLinkSave')}
                  </button>
                  {state.tv && (
                    <button
                      type="button"
                      className={styles.ghostButton}
                      disabled={busy === 'tv'}
                      onClick={() => void saveTvLink(true)}
                    >
                      {t('tvLinkClear')}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className={styles.pieroSide}>
              <PieroFigure
                pose={displayedPose}
                fading={poseFading}
                awake={state.piero.awake}
                thinking={state.piero.thinking}
                caption={pieroCaption}
                alt={t('pieroName')}
              />
              {pieroLine && (
                <blockquote className={styles.pieroLine} aria-live="polite">
                  «{pieroLine.body}»
                </blockquote>
              )}
              {systemLine && <p className={styles.systemLine}>{systemLine.body}</p>}
            </div>
          </section>

          {tvExpanded && state.tv && (
            <div className={styles.tvModalBackdrop} onClick={() => setTvExpanded(false)} />
          )}

          {showDoor && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>{t('doorTitle')}</h2>
              <p className={styles.muted}>
                {t('doorIntro')}
                {!state.piero.awake && t('doorSleeping')}
              </p>
              <p className={styles.muted}>{t('doorRegisteredOnly')}</p>
              <div className={styles.doorActions}>
                <Link href="/login?next=/talks" className={styles.primaryButton}>
                  {t('loginCta')}
                </Link>
                <Link href="/login?mode=register&next=/talks" className={styles.ghostButton}>
                  {t('registerCta')}
                </Link>
              </div>
            </section>
          )}

          {showFull && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>{t('fullTitle')}</h2>
              <p className={styles.muted}>{t('fullBody')}</p>
            </section>
          )}

          {showChoose && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>{t('doorTitle')}</h2>
              <p className={styles.muted}>{t('chooseIntro', { name: me.name })}</p>
              {seatLostNotice && (
                <p className={styles.notice} role="status">
                  {t('seatLostNotice')}
                </p>
              )}
            </section>
          )}

          <div className={styles.seatsLine}>
            <span>
              {t('seatsLine', { occupied, free: Math.max(0, state.seats.length - occupied) })}
            </span>
            <span className={styles.dawnLine} aria-hidden="true">
              {t('dawnLine')}
            </span>
          </div>

          <SeatMap
            seats={state.seats}
            selectedSeat={selectedSeat}
            pokedRecently={pokedRecently}
            interactive={!showOutside}
            language={language}
            onTap={onSeatTap}
          />

          {showChoose && selectedSeat !== null && (
            <div className={styles.confirmBar}>
              <span className={styles.monoLabel}>{t('seatLabel', { seat: selectedSeat })}</span>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={busy === 'seat'}
                onClick={() => void claimSeat(selectedSeat)}
              >
                {busy === 'seat' ? t('seatChoosing') : t('seatChoose')}
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => setSelectedSeat(null)}
              >
                {t('anotherSeat')}
              </button>
            </div>
          )}

          {(seated || (me && !banned)) && (
            <div className={styles.chatBoard}>
              {seated && (
                <section className={styles.chatPanel} aria-label={t('feedAria')}>
                  <div
                    className={styles.feed}
                    ref={chatScrollRef}
                    role="log"
                    aria-live="off"
                    onScroll={(event) => {
                      const el = event.currentTarget;
                      chatNearBottomRef.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    }}
                  >
                    {chatLines.length === 0 && (
                      <p className={styles.muted}>{t('quietPlaceholder')}</p>
                    )}
                    {chatLines.map((message) => (
                      <div
                        key={message.id}
                        className={`${styles.feedItem} ${message.kind === 'system' ? styles.feedSystem : ''}`}
                        data-delivery={message.delivery}
                        data-line-id={message.id}
                      >
                        <span className={styles.feedMeta}>
                          {message.kind === 'system'
                            ? t('barName')
                            : (message.name ?? t('guest'))}
                          {' · '}
                          {formatTime(message.createdAt, language)}
                        </span>
                        <span className={styles.feedBody}>{message.body}</span>
                        {message.delivery && (
                          <span
                            className={`${styles.deliveryState} ${
                              message.delivery === 'failed'
                                ? styles.deliveryFailed
                                : message.delivery === 'sent'
                                  ? styles.deliverySent
                                  : styles.deliverySending
                            }`}
                          >
                            {message.delivery === 'failed'
                              ? t('messageFailed')
                              : message.delivery === 'sent'
                                ? t('messageSent')
                                : t('messageSending')}
                          </span>
                        )}
                        {message.delivery === 'failed' && message.clientId && (
                          <button
                            type="button"
                            className={styles.retryLink}
                            disabled={sendingMessage}
                            aria-label={t('retryMessage')}
                            title={message.body}
                            onClick={() => retryOutgoing(message.clientId as string)}
                          >
                            {t('retryMessage')}
                          </button>
                        )}
                        {message.kind === 'guest' &&
                          !message.delivery &&
                          message.seatId !== me.seatId && (
                            <button
                              type="button"
                              className={styles.reportLink}
                              disabled={busy === 'report-message'}
                              onClick={() => void reportMessage(message)}
                            >
                              {t('reportLink')}
                            </button>
                          )}
                      </div>
                    ))}
                  </div>

                  <form
                    className={styles.composer}
                    onSubmit={(event) => {
                      event.preventDefault();
                      sendMessage();
                    }}
                  >
                    <input
                      className={styles.input}
                      value={draft}
                      maxLength={MAX_MESSAGE_LENGTH}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                        event.preventDefault();
                        if (event.shiftKey) return;
                        sendMessage();
                      }}
                      enterKeyHint="send"
                      placeholder={t('composerPlaceholder')}
                      aria-label={t('composerAria')}
                      autoComplete="off"
                    />
                    <span className={styles.counter}>
                      {draft.length}/{MAX_MESSAGE_LENGTH}
                    </span>
                    <button
                      type="submit"
                      className={styles.primaryButton}
                      disabled={!draft.trim() || sendingMessage}
                      aria-label={t('sayButton')}
                      aria-busy={sendingMessage}
                    >
                      {t('sayButton')}
                    </button>
                    <button
                      type="button"
                      className={styles.ghostButton}
                      disabled={busy === 'leave'}
                      onClick={() => void leaveSeat()}
                    >
                      {t('leaveButton')}
                    </button>
                  </form>
                  <p className={styles.hint}>
                    <span
                      className={`${styles.connectionState} ${connectionClassName}`}
                      role="status"
                      aria-live="polite"
                    >
                      <span className={styles.connectionDot} aria-hidden="true" />
                      {t(connectionLabelKey)}
                    </span>
                    {' · '}
                    {t('hint')}
                  </p>
                </section>
              )}

              {me && !banned && boardOpen && (
                <div
                  className={styles.boardBackdrop}
                  role="presentation"
                  onClick={() => setBoardOpen(false)}
                />
              )}
              {me && !banned && boardOpen && (
                <section className={styles.boardPanel} aria-label={t('boardTitle')} role="dialog" aria-modal="true">
                  <div className={styles.boardHead}>
                    <span className={styles.monoLabel}>{t('boardTitle')}</span>
                    <div className={styles.boardTabs} role="group" aria-label={t('boardTitle')}>
                      <button
                        type="button"
                        className={`${styles.boardTab} ${boardTab === 'notice' ? styles.boardTabActive : ''}`}
                        aria-pressed={boardTab === 'notice'}
                        onClick={() => setBoardTab('notice')}
                      >
                        {t('boardNotices')}
                      </button>
                      <button
                        type="button"
                        className={`${styles.boardTab} ${boardTab === 'news' ? styles.boardTabActive : ''}`}
                        aria-pressed={boardTab === 'news'}
                        onClick={() => setBoardTab('news')}
                      >
                        {t('boardNews')}
                      </button>
                    </div>
                    <button
                      type="button"
                      className={styles.boardClose}
                      onClick={() => setBoardOpen(false)}
                      aria-label={t('close')}
                    >
                      ×
                    </button>
                  </div>
                  <div className={styles.boardList}>
                    {state.board.filter((post) => post.kind === boardTab).length === 0 && (
                      <p className={styles.muted}>{t('boardEmpty')}</p>
                    )}
                    {state.board
                      .filter((post) => post.kind === boardTab)
                      .map((post) => (
                        <article key={post.id} className={styles.boardPost}>
                          <p className={styles.boardBody}>{post.body}</p>
                          <p className={styles.feedMeta}>
                            {post.name ?? t('guest')} ·{' '}
                            {t('boardHangsUntil', {
                              time: formatDateTime(post.expiresAt, language),
                            })}
                            {(post.mine || me.isAdmin) && (
                              <button
                                type="button"
                                className={styles.reportLink}
                                disabled={busy === `board-${post.id}`}
                                onClick={() => void deleteBoard(post)}
                              >
                                {t('boardDelete')}
                              </button>
                            )}
                          </p>
                        </article>
                      ))}
                  </div>
                  {(boardTab === 'notice' ? seated || me.isAdmin : me.isAdmin) ? (
                    <form
                      className={styles.boardForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void postBoard();
                      }}
                    >
                      <input
                        className={styles.input}
                        value={boardDraft}
                        maxLength={500}
                        onChange={(event) => setBoardDraft(event.target.value)}
                        placeholder={
                          boardTab === 'news'
                            ? t('boardNewsPlaceholder')
                            : t('boardNoticePlaceholder')
                        }
                        aria-label={
                          boardTab === 'news'
                            ? t('boardNewsPlaceholder')
                            : t('boardNoticePlaceholder')
                        }
                        autoComplete="off"
                      />
                      <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={!boardDraft.trim() || busy === 'board'}
                      >
                        {t('boardPost')}
                      </button>
                    </form>
                  ) : (
                    boardTab === 'notice' && <p className={styles.hint}>{t('boardSeatFirst')}</p>
                  )}
                </section>
              )}
            </div>
          )}

          {me?.isAdmin && (
            <section className={styles.admin}>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => setAdminOpen((open) => !open)}
                aria-expanded={adminOpen}
              >
                {adminOpen ? t('adminHide') : t('adminShow')}
              </button>
              {adminOpen && (
                <div
                  className={styles.adminModalBackdrop}
                  role="presentation"
                  onClick={() => setAdminOpen(false)}
                >
                  <div
                    className={styles.adminModal}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="bar-admin-title"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className={styles.adminModalHeader}>
                      <span id="bar-admin-title" className={styles.monoLabel}>
                        {t('adminShow')}
                      </span>
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => setAdminOpen(false)}
                        aria-label="Закрыть админку"
                      >
                        ×
                      </button>
                    </div>
                    <div className={styles.adminModalBody}>
                      <div className={styles.adminPanel}>
                        {adminError && <p className={styles.muted}>{adminError}</p>}
                        {!adminData && !adminError && (
                          <p className={styles.muted}>{t('adminLoading')}</p>
                        )}

                        {adminData?.ops && (
                          <div className={styles.adminSection}>
                            <span className={styles.monoLabel}>{t('adminStateTitle')}</span>
                            <div className={styles.opsGrid}>
                              <div className={styles.opsCard}>
                                <span className={styles.opsLabel}>{t('adminHall')}</span>
                                <span className={styles.opsValue}>
                                  {adminData.ops.occupancy.occupied} /{' '}
                                  {adminData.ops.occupancy.total}
                                </span>
                                <span className={styles.opsMeta}>
                                  {t('adminActiveSessions', {
                                    count: adminData.ops.sessions.active,
                                  })}
                                </span>
                              </div>
                              <div className={styles.opsCard}>
                                <span className={styles.opsLabel}>{t('adminPiero')}</span>
                                <span className={styles.opsValue}>
                                  {pieroStateLabel(language, adminData.ops.piero.state)}
                                </span>
                                <span className={styles.opsMeta}>
                                  {t('adminUsage', {
                                    calls: adminData.ops.piero.callsThisHour,
                                    max: adminData.ops.piero.limits.maxCallsPerHour,
                                    spent: adminData.ops.piero.spentTodayUsd.toFixed(4),
                                    budget: adminData.ops.piero.limits.dailyBudgetUsd,
                                  })}
                                  {adminData.ops.piero.limitedReason
                                    ? t('adminLimitReason', {
                                        reason: adminData.ops.piero.limitedReason,
                                      })
                                    : ''}
                                </span>
                                <span className={styles.opsMeta}>
                                  {adminData.ops.piero.modelConfigured
                                    ? t('adminModelConfigured', {
                                        model: adminData.ops.piero.limits.model,
                                      })
                                    : t('adminModelMissing')}
                                </span>
                                {adminData.ops.piero.lastErrorAt ? (
                                  <span className={styles.opsError}>
                                    {t('adminErrorLine', {
                                      code: adminData.ops.piero.lastErrorCode ?? 'AI',
                                      time: formatDateTime(
                                        adminData.ops.piero.lastErrorAt,
                                        language
                                      ),
                                    })}
                                  </span>
                                ) : (
                                  <span className={styles.opsMeta}>{t('adminNoErrors')}</span>
                                )}
                              </div>
                              <div className={styles.opsCard}>
                                <span className={styles.opsLabel}>{t('adminModeration')}</span>
                                <span className={styles.opsValue}>
                                  {t('adminReportsCount', {
                                    count: adminData.ops.moderation.unresolvedReports,
                                  })}
                                </span>
                                <span className={styles.opsMeta}>
                                  {t('adminActiveBans', {
                                    count: adminData.ops.moderation.activeBans,
                                  })}
                                </span>
                              </div>
                            </div>

                            {adminData.ops.recentActivity.messages.length > 0 && (
                              <div className={styles.activityList}>
                                <span className={styles.monoLabel}>{t('adminRecentActivity')}</span>
                                {adminData.ops.recentActivity.messages.slice(0, 5).map((item) => (
                                  <div key={item.id} className={styles.activityRow}>
                                    <span className={styles.feedMeta}>
                                      {formatDateTime(item.createdAt, language)} ·{' '}
                                      {item.kind === 'piero'
                                        ? t('pieroName')
                                        : item.kind === 'system'
                                          ? t('barName')
                                          : (item.name ?? t('guest'))}
                                      {item.seatId !== null
                                        ? t('seatSuffix', { seat: item.seatId })
                                        : ''}
                                    </span>
                                    {item.body && (
                                      <span className={styles.activityBody}>{item.body}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {adminData && (
                          <div className={styles.adminSection}>
                            <div className={styles.adminHead}>
                              <span className={styles.monoLabel}>
                                {t('adminAtBar', { count: adminData.seats.length })}
                              </span>
                            </div>
                            {adminData.seats.length === 0 && (
                              <p className={styles.muted}>{t('adminEmptyHall')}</p>
                            )}
                            {adminData.seats.map((seat) => (
                              <div key={seat.id} className={styles.adminSeatRow}>
                                <div className={styles.reportInfo}>
                                  <span className={styles.seatBadge}>
                                    {t('adminSeatBadge', {
                                      seat: seat.id,
                                      name: seat.name ?? t('guest'),
                                    })}
                                  </span>
                                  <span className={styles.mutedLeft}>
                                    {seat.fresh
                                      ? formatLastSeen(language, seat.lastSeenAt, now)
                                      : t('adminStaleSeat')}
                                  </span>
                                </div>
                                {seat.userId && (
                                  <div className={styles.reportActions}>
                                    <button
                                      type="button"
                                      className={styles.ghostButton}
                                      disabled={busy !== null || seat.userId === me.id}
                                      onClick={() =>
                                        void adminAction('kick', {
                                          userId: seat.userId ?? undefined,
                                        })
                                      }
                                    >
                                      {seat.userId === me.id ? t('adminYou') : t('adminKick')}
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.dangerButton}
                                      disabled={busy !== null || seat.userId === me.id}
                                      onClick={() =>
                                        void adminAction('ban', {
                                          userId: seat.userId ?? undefined,
                                        })
                                      }
                                    >
                                      {t('adminBan')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {adminData && (
                          <div className={styles.adminSection}>
                            <div className={styles.adminHead}>
                              <span className={styles.monoLabel}>
                                {t('adminReports', { count: activeReports.length })}
                              </span>
                              <div className={styles.adminControls}>
                                <label className={styles.banTerm}>
                                  {t('adminBanTerm')}
                                  <select
                                    value={banTerm}
                                    onChange={(event) =>
                                      setBanTerm(event.target.value as typeof banTerm)
                                    }
                                  >
                                    <option value="forever">{t('adminBanForever')}</option>
                                    <option value="day">{t('adminBanDay')}</option>
                                    <option value="week">{t('adminBanWeek')}</option>
                                  </select>
                                </label>
                                <input
                                  className={styles.banReasonInput}
                                  value={banReason}
                                  maxLength={240}
                                  onChange={(event) => setBanReason(event.target.value)}
                                  placeholder={t('adminBanReasonPlaceholder')}
                                  aria-label={t('adminBanReasonAria')}
                                />
                              </div>
                            </div>
                            {activeReports.length === 0 && (
                              <p className={styles.muted}>{t('adminNoReports')}</p>
                            )}
                            {activeReports.map((report) => (
                              <div key={report.id} className={styles.reportRow}>
                                <div className={styles.reportInfo}>
                                  <span className={styles.feedMeta}>
                                    {formatDateTime(report.createdAt, language)}
                                    {report.createdAt ? ' · ' : ''}
                                    {t('reporterArrow', {
                                      reporter: report.reporterName ?? t('guest'),
                                      target: report.targetName ?? t('guest'),
                                    })}
                                    {report.targetSeatId !== null
                                      ? t('seatSuffix', { seat: report.targetSeatId })
                                      : ''}
                                  </span>
                                  {report.reason ? (
                                    <span className={styles.reportReason}>{report.reason}</span>
                                  ) : (
                                    <span className={styles.mutedLeft}>{t('adminNoReason')}</span>
                                  )}
                                  {report.messageBody ? (
                                    <span className={styles.reportContext}>
                                      «{report.messageBody}»
                                      <span className={styles.feedMeta}>
                                        {' '}
                                        —{' '}
                                        {report.messageAuthorName ??
                                          report.targetName ??
                                          t('guest')}
                                        {report.messageCreatedAt
                                          ? `, ${formatDateTime(report.messageCreatedAt, language)}`
                                          : ''}
                                      </span>
                                    </span>
                                  ) : report.messageId ? (
                                    <span className={styles.mutedLeft}>
                                      {t('adminMessageGone')}
                                    </span>
                                  ) : null}
                                </div>
                                <div className={styles.reportActions}>
                                  {report.targetUserId && (
                                    <>
                                      <button
                                        type="button"
                                        className={styles.ghostButton}
                                        disabled={busy !== null}
                                        onClick={() =>
                                          void adminAction('kick', {
                                            userId: report.targetUserId ?? undefined,
                                            reportId: report.id,
                                          })
                                        }
                                      >
                                        {t('adminKick')}
                                      </button>
                                      <button
                                        type="button"
                                        className={styles.dangerButton}
                                        disabled={busy !== null}
                                        onClick={() =>
                                          void adminAction('ban', {
                                            userId: report.targetUserId ?? undefined,
                                            reportId: report.id,
                                            reason: report.reason,
                                          })
                                        }
                                      >
                                        {t('adminBan')}
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    className={styles.ghostButton}
                                    disabled={busy !== null}
                                    onClick={() =>
                                      void adminAction('resolve', { reportId: report.id })
                                    }
                                  >
                                    {t('adminCloseReport')}
                                  </button>
                                </div>
                              </div>
                            ))}

                            {resolvedReports.length > 0 && (
                              <details className={styles.adminResolved}>
                                <summary>
                                  {t('adminResolvedSummary', {
                                    count: resolvedReports.length,
                                  })}
                                </summary>
                                {resolvedReports.slice(0, 10).map((report) => (
                                  <div key={report.id} className={styles.reportRow}>
                                    <div className={styles.reportInfo}>
                                      <span className={styles.feedMeta}>
                                        {formatDateTime(report.createdAt, language)} ·{' '}
                                        {t('reporterArrow', {
                                          reporter: report.reporterName ?? t('guest'),
                                          target: report.targetName ?? t('guest'),
                                        })}{' '}
                                        ·{' '}
                                        {t('adminClosedAt', {
                                          time: formatDateTime(report.resolvedAt, language),
                                        })}
                                        {report.resolution ? ` (${report.resolution})` : ''}
                                      </span>
                                      {report.reason && (
                                        <span className={styles.mutedLeft}>{report.reason}</span>
                                      )}
                                      {report.messageBody && (
                                        <span className={styles.mutedLeft}>
                                          «{report.messageBody}»
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </details>
                            )}
                          </div>
                        )}

                        {adminData && adminData.bans.length > 0 && (
                          <div className={styles.adminSection}>
                            <span className={styles.monoLabel}>{t('adminBannedTitle')}</span>
                            {adminData.bans.map((ban) => (
                              <div key={ban.userId} className={styles.reportRow}>
                                <div className={styles.reportInfo}>
                                  <span>
                                    {ban.name ?? t('guest')}
                                    <span
                                      className={`${styles.statusBadge} ${
                                        ban.active ? styles.statusActive : styles.statusExpired
                                      }`}
                                    >
                                      {ban.active ? t('adminBanActive') : t('adminBanExpired')}
                                    </span>
                                  </span>
                                  <span className={styles.mutedLeft}>
                                    {ban.until
                                      ? t('adminBanUntil', {
                                          time: formatDateTime(ban.until, language),
                                        })
                                      : t('adminBanForeverLabel')}
                                    {ban.reason ? ` · ${ban.reason}` : ''}
                                    {ban.createdAt
                                      ? t('adminBanSince', {
                                          time: formatDateTime(ban.createdAt, language),
                                        })
                                      : ''}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className={styles.ghostButton}
                                  disabled={busy !== null}
                                  onClick={() => void adminAction('unban', { userId: ban.userId })}
                                >
                                  {t('adminUnban')}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {cardSeat && (
        <div className={styles.cardBackdrop} onClick={() => setCardSeat(null)}>
          <div
            className={styles.card}
            role="dialog"
            aria-label={t('cardSeatLabel', { seat: cardSeat.id })}
            onClick={(event) => event.stopPropagation()}
          >
            <p className={styles.monoLabel}>{t('cardSeatLabel', { seat: cardSeat.id })}</p>
            <h3 className={styles.cardName}>{cardSeat.name ?? t('guest')}</h3>
            {seated && !reporting && (
              <div className={styles.cardActions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={busy === 'poke'}
                  onClick={() => void pokeSeat(cardSeat)}
                >
                  {t('pokeButton')}
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => setReporting(true)}
                >
                  {t('reportButton')}
                </button>
              </div>
            )}
            {seated && reporting && (
              <div className={styles.cardActions}>
                <input
                  className={styles.input}
                  value={reportReason}
                  maxLength={240}
                  onChange={(event) => setReportReason(event.target.value)}
                  placeholder={t('reportReasonPlaceholder')}
                  aria-label={t('reportReasonAria')}
                />
                <button
                  type="button"
                  className={styles.dangerButton}
                  disabled={busy === 'report'}
                  onClick={() => void reportSeat(cardSeat)}
                >
                  {t('sendReport')}
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => setReporting(false)}
                >
                  {t('back')}
                </button>
              </div>
            )}
            {!seated && <p className={styles.muted}>{t('notSeatedPoke')}</p>}
            <button type="button" className={styles.reportLink} onClick={() => setCardSeat(null)}>
              {t('close')}
            </button>
          </div>
        </div>
      )}

      <div className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <div className={styles.toasts} aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={styles.toast}>
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- subviews */

function PieroFigure({
  pose,
  fading,
  awake,
  thinking,
  caption,
  alt,
}: {
  pose: BarPose;
  fading: boolean;
  awake: boolean;
  thinking: boolean;
  caption: string;
  alt: string;
}) {
  return (
    <figure className={styles.piero}>
      <div className={`${styles.pieroCircle} ${awake ? '' : styles.pieroAsleep}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- local pose sheet, swapped by the governor */}
        <img
          src={POSE_FILES[pose]}
          alt={alt}
          width={512}
          height={512}
          className={`${styles.pieroPhoto} ${fading ? styles.pieroPhotoFading : ''}`}
          draggable={false}
        />
      </div>
      <figcaption className={styles.pieroCaption}>
        <span
          className={`${styles.dot} ${thinking ? styles.dotThinking : ''}`}
          aria-hidden="true"
        />
        {caption}
      </figcaption>
    </figure>
  );
}

function SeatMap({
  seats,
  selectedSeat,
  pokedRecently,
  interactive,
  language,
  onTap,
}: {
  seats: Seat[];
  selectedSeat: number | null;
  pokedRecently: boolean;
  interactive: boolean;
  language: BarLanguage;
  onTap: (seat: Seat) => void;
}) {
  const seatLabel = (key: BarCopyKey, vars?: Record<string, string | number>) =>
    translateBar(language, key, vars);
  return (
    <div className={styles.seats} role="group" aria-label={seatLabel('seatsGroup')}>
      {seats.map((seat) => {
        const occupiedSeat = seat.occupied;
        const ariaLabel = occupiedSeat
          ? seat.name
            ? seatLabel('seatAriaTaken', { seat: seat.id, name: seat.name }) +
              (seat.mine ? seatLabel('seatAriaYouSuffix') : '')
            : seatLabel('seatAriaOccupied', { seat: seat.id })
          : seatLabel('seatAriaFree', { seat: seat.id });
        return (
          <button
            key={seat.id}
            type="button"
            disabled={!interactive}
            onClick={() => onTap(seat)}
            title={occupiedSeat ? (seat.name ?? seatLabel('seatTaken')) : seatLabel('seatFree')}
            aria-label={ariaLabel}
            className={[
              styles.seat,
              occupiedSeat ? styles.seatTaken : styles.seatFree,
              seat.mine ? styles.seatMine : '',
              selectedSeat === seat.id ? styles.seatSelected : '',
              seat.mine && pokedRecently ? styles.seatPoked : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <span className={styles.diamond}>
              <span className={styles.initials}>{occupiedSeat ? (seat.initials ?? '·') : ''}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
