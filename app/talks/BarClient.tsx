'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Maximize2, Minimize2 } from 'lucide-react';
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

type Poke = { id: string; fromName: string; createdAt: string };

type BarState = {
  me: Me | null;
  seats: Seat[];
  messages: BarMessage[];
  piero: { awake: boolean; thinking: boolean; limited?: boolean };
  pokes: Poke[];
  full: boolean;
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
const POLL_MS = 4_000;
const HEARTBEAT_MS = 30_000;
const PRESENCE_TIMEOUT_MS = 180_000;
const TRUSTFM_AMBIENT_STREAM = 'https://radio1.trustfm.net/';

const NIGHT_STOPS = [
  { city: 'Reykjavík', zone: 'Atlantic/Reykjavik' },
  { city: 'New York', zone: 'America/New_York' },
  { city: 'Mexico City', zone: 'America/Mexico_City' },
  { city: 'Tokyo', zone: 'Asia/Tokyo' },
  { city: 'Sydney', zone: 'Australia/Sydney' },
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

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    cache: 'no-store',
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

function NightTerminalLine({ now, language }: { now: number; language: BarLanguage }) {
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
      className={styles.nightTerminal}
      aria-label={`${translateBar(language, 'nightNow')}: ${active.map((location) => location.city).join(', ')}`}
    >
      <span className={styles.terminalPrompt}>night@pierrot:~$</span>
      <span className={styles.terminalCommand}>whereis-night</span>
      <span className={styles.terminalDivider} aria-hidden="true">
        ·
      </span>
      <span className={styles.terminalStatus}>
        {translateBar(language, 'nightNow')} {active.length > 0 ? active.map((location) => (
          <strong key={location.city} className={styles.nightCity}>
            {location.city} {location.time}
          </strong>
        )) : <strong>{translateBar(language, 'nightNone')}</strong>}
      </span>
      <span className={styles.terminalDivider} aria-hidden="true">
        →
      </span>
      <span className={styles.terminalStatus}>
        {translateBar(language, 'nightNext')} <strong>{next?.stop.city ?? '—'}</strong>{' '}
        {next && <span className={styles.terminalEta}>+{Math.max(1, Math.round(next.minutes / 60))}h</span>}
      </span>
      <span className={styles.worldTimes} aria-label="World local times">
        {locations.map((location) => (
          <span key={location.city} className={location.night ? styles.worldTimeActive : styles.worldTime}>
            <span>{location.city}</span> <strong>{location.time}</strong>
          </span>
        ))}
      </span>
      <span className={styles.terminalCursor} aria-hidden="true">
        _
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

  const inFlightRef = useRef(false);
  const stateFailureStreakRef = useRef(0);
  const nextStateAttemptAtRef = useRef(0);
  const adminInFlightRef = useRef(false);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const seenPokesRef = useRef<Set<string> | null>(null);
  const prevSeatRef = useRef<number | null>(null);
  const intentionalLeaveRef = useRef(false);
  const toastSeqRef = useRef(0);
  const lastHeartbeatAtRef = useRef<number | null>(null);

  const t = useCallback(
    (key: BarCopyKey, vars?: Record<string, string | number>) => translateBar(language, key, vars),
    [language]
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

  const fetchState = useCallback(async (force = false) => {
    if (document.visibilityState === 'hidden' && !force) return;
    if (!force && Date.now() < nextStateAttemptAtRef.current) return;
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const raw = await api<BarState>('/api/talks/state');
      const next: BarState = {
        ...raw,
        seats: raw.seats.map((seat) => ({
          ...seat,
          occupied:
            typeof seat.occupied === 'boolean'
              ? seat.occupied
              : seat.name !== null || seat.initials !== null,
        })),
        piero: { ...raw.piero, limited: raw.piero.limited === true },
      };
      setFailures(0);
      stateFailureStreakRef.current = 0;
      nextStateAttemptAtRef.current = 0;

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

      setState(next);
    } catch {
      stateFailureStreakRef.current += 1;
      const backoff = Math.min(
        POLL_MS * 2 ** Math.min(stateFailureStreakRef.current - 1, 3),
        30_000
      );
      nextStateAttemptAtRef.current = Date.now() + backoff;
      setFailures((prev) => prev + 1);
    } finally {
      inFlightRef.current = false;
    }
  }, [pushToast, t]);

  useEffect(() => {
    void fetchState(true);
    const id = window.setInterval(() => void fetchState(), POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchState(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchState]);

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

  // Heartbeat, пока сидит (в т.ч. вторая вкладка — место одно, просто держим его).
  useEffect(() => {
    if (!seated) return;
    const beat = async () => {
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
    void beat();
    const id = window.setInterval(() => void beat(), HEARTBEAT_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void beat();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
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
    if (!adminOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAdminOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminOpen]);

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

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || busy === 'message') return;
    setBusy('message');
    try {
      await api('/api/talks/message', { method: 'POST', body: JSON.stringify({ body }) });
      setDraft('');
      await fetchState();
    } catch (err) {
      pushToast(describeError(language, err, 'toastMessageFailed'));
    } finally {
      setBusy(null);
    }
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
    } catch (err) {
      pushToast(describeError(language, err, 'toastReportFailed'));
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

  const latestBySeat = useMemo(() => {
    const map = new Map<number, BarMessage>();
    for (const message of visibleMessages) {
      if (message.kind === 'guest' && message.seatId !== null) map.set(message.seatId, message);
    }
    return map;
  }, [visibleMessages]);

  const pieroLine = useMemo(() => {
    const lines = visibleMessages.filter((m) => m.kind === 'piero');
    return lines.length ? lines[lines.length - 1] : null;
  }, [visibleMessages]);

  const systemLine = useMemo(() => {
    const lines = visibleMessages.filter((m) => m.kind === 'system');
    return lines.length ? lines[lines.length - 1] : null;
  }, [visibleMessages]);

  const feed = useMemo(() => visibleMessages.slice(-8), [visibleMessages]);

  const offline = failures >= 2;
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

  return (
    <div className={styles.bar} lang={language} data-bar-shell="true">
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
        <span className={styles.monoLabel}>{t('headerOpen')}</span>
        <div className={styles.headerRight}>
          <span className={styles.monoLabel}>{t('occupiedCount', { occupied })}</span>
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

      <NightTerminalLine now={clockNow} language={language} />

      <h1 className={styles.title}>{t('title')}</h1>

      {showOutside ? (
        <section className={styles.centerScreen}>
          <PieroFigure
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
          <PieroFigure
            awake={state.piero.awake}
            thinking={state.piero.thinking}
            caption={pieroCaption}
            alt={t('pieroName')}
          />

          {pieroLine && (
            <blockquote
              className={styles.pieroLine}
              style={{ opacity: messageOpacity(pieroLine.createdAt, now) }}
              aria-live="polite"
            >
              «{pieroLine.body}»
            </blockquote>
          )}

          {systemLine && <p className={styles.systemLine}>{systemLine.body}</p>}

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

          <SeatMap
            seats={state.seats}
            latestBySeat={latestBySeat}
            now={now}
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

          {seated && (
            <>
              <div className={styles.feed} aria-label={t('feedAria')}>
                {feed.length === 0 && <p className={styles.muted}>{t('quietPlaceholder')}</p>}
                {feed.map((message) => (
                  <div
                    key={message.id}
                    className={`${styles.feedItem} ${message.kind === 'piero' ? styles.feedPiero : ''} ${message.kind === 'system' ? styles.feedSystem : ''}`}
                    style={{ opacity: Math.max(0.08, messageOpacity(message.createdAt, now)) }}
                  >
                    <span className={styles.feedMeta}>
                      {message.kind === 'piero'
                        ? t('pieroName')
                        : message.kind === 'system'
                          ? t('barName')
                          : `${message.name ?? t('guest')}${
                              message.seatId !== null
                                ? t('seatSuffix', { seat: message.seatId })
                                : ''
                            }`}
                      {' · '}
                      {formatTime(message.createdAt, language)}
                    </span>
                    <span className={styles.feedBody}>{message.body}</span>
                    {message.kind === 'guest' && message.seatId !== me.seatId && (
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
                  void sendMessage();
                }}
              >
                <input
                  className={styles.input}
                  value={draft}
                  maxLength={MAX_MESSAGE_LENGTH}
                  onChange={(event) => setDraft(event.target.value)}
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
                  disabled={!draft.trim() || busy === 'message'}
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
              <p className={styles.hint}>{t('hint')}</p>
            </>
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
  awake,
  thinking,
  caption,
  alt,
}: {
  awake: boolean;
  thinking: boolean;
  caption: string;
  alt: string;
}) {
  return (
    <figure className={styles.piero}>
      <div className={`${styles.pieroPhotoWrap} ${awake ? '' : styles.pieroAsleep}`}>
        <Image
          src="https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/artifacts/IMG_2119.png"
          alt={alt}
          width={512}
          height={512}
          className={styles.pieroPhoto}
          priority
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
  latestBySeat,
  now,
  selectedSeat,
  pokedRecently,
  interactive,
  language,
  onTap,
}: {
  seats: Seat[];
  latestBySeat: Map<number, BarMessage>;
  now: number;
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
        const line = latestBySeat.get(seat.id);
        const opacity = line ? messageOpacity(line.createdAt, now) : 0;
        const occupiedSeat = seat.occupied;
        const ariaLabel = occupiedSeat
          ? seat.name
            ? seatLabel('seatAriaTaken', { seat: seat.id, name: seat.name }) +
              (seat.mine ? seatLabel('seatAriaYouSuffix') : '')
            : seatLabel('seatAriaOccupied', { seat: seat.id })
          : seatLabel('seatAriaFree', { seat: seat.id });
        return (
          <div key={seat.id} className={styles.seatCell}>
            {line && opacity > 0 && (
              <div
                className={`${styles.bubble} ${seat.mine ? styles.bubbleMine : ''}`}
                style={{ opacity, zIndex: Math.round(opacity * 10) }}
              >
                <span className={styles.bubbleName}>
                  {line.name ?? seat.name ?? seatLabel('guest')}
                </span>
                {line.body}
              </div>
            )}
            <button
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
                <span className={styles.initials}>
                  {occupiedSeat ? (seat.initials ?? '·') : ''}
                </span>
              </span>
            </button>
            <span className={`${styles.seatNumber} ${occupiedSeat ? styles.seatNumberTaken : ''}`}>
              {seat.id}
            </span>
          </div>
        );
      })}
    </div>
  );
}
