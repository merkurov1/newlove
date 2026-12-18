'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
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
  piero: { awake: boolean; thinking: boolean };
  pokes: Poke[];
  full: boolean;
};

type AdminReport = {
  id: string;
  reporterName: string | null;
  targetName: string | null;
  targetUserId: string | null;
  reason: string | null;
  messageBody: string | null;
  createdAt: string | null;
};

type AdminBan = {
  userId: string;
  name: string | null;
  until: string | null;
  reason: string | null;
};

type Toast = { id: number; text: string };

const MAX_MESSAGE_LENGTH = 240;
const MESSAGE_LIFE_MS = 60_000;
const POLL_MS = 2_000;
const HEARTBEAT_MS = 30_000;

/* ---------------------------------------------------------------- helpers */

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
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? ((data as { error: string }).error as string)
        : `Ошибка ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

function messageOpacity(createdAt: string, now: number): number {
  const age = now - new Date(createdAt).getTime();
  if (Number.isNaN(age) || age >= MESSAGE_LIFE_MS) return 0;
  if (age <= 30_000) return 1;
  // Тает во второй половине минуты, к 60-й секунде почти невидима.
  return Math.max(0.08, 1 - ((age - 30_000) / 30_000) * 0.92);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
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

/** GET /api/talks/admin: форма ответа контрактом не зафиксирована — читаем защитно. */
function parseAdmin(data: unknown): { reports: AdminReport[]; bans: AdminBan[] } {
  const root = asRecord(data);
  const rawReports = Array.isArray(data)
    ? data
    : Array.isArray(root.reports)
      ? root.reports
      : Array.isArray(root.complaints)
        ? root.complaints
        : [];
  const rawBans = Array.isArray(root.bans) ? root.bans : [];

  const reports = rawReports.map((item, index) => {
    const r = asRecord(item);
    return {
      id: pickString(r, ['id']) ?? `report-${index}`,
      reporterName: pickString(r, ['reporterName', 'reporter_name', 'fromName', 'reporter']),
      targetName: pickString(r, ['targetName', 'target_name', 'target', 'userName']),
      targetUserId: pickString(r, ['targetUserId', 'target_user_id', 'userId', 'user_id']),
      reason: pickString(r, ['reason']),
      messageBody: pickString(r, ['messageBody', 'message_body', 'body']),
      createdAt: pickString(r, ['createdAt', 'created_at']),
    };
  });

  const bans = rawBans
    .map((item) => {
      const b = asRecord(item);
      const userId = pickString(b, ['userId', 'user_id', 'id']);
      if (!userId) return null;
      return {
        userId,
        name: pickString(b, ['name', 'userName', 'targetName']),
        until: pickString(b, ['until']),
        reason: pickString(b, ['reason']),
      };
    })
    .filter((b): b is AdminBan => b !== null);

  return { reports, bans };
}

/* ------------------------------------------------------------------ client */

export default function BarClient() {
  const [state, setState] = useState<BarState | null>(null);
  const [failures, setFailures] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [cardSeat, setCardSeat] = useState<Seat | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pokedAt, setPokedAt] = useState<number | null>(null);
  const [kickedOut, setKickedOut] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminData, setAdminData] = useState<{ reports: AdminReport[]; bans: AdminBan[] } | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [banTerm, setBanTerm] = useState<'forever' | 'day' | 'week'>('forever');

  const inFlightRef = useRef(false);
  const seenPokesRef = useRef<Set<string> | null>(null);
  const prevSeatRef = useRef<number | null>(null);
  const intentionalLeaveRef = useRef(false);
  const toastSeqRef = useRef(0);

  const pushToast = useCallback((text: string) => {
    const id = ++toastSeqRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6_000);
  }, []);

  const fetchState = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const next = await api<BarState>('/api/talks/state');
      setFailures(0);

      // Poke-тосты: на первой загрузке старые не показываем.
      if (seenPokesRef.current === null) {
        seenPokesRef.current = new Set(next.pokes.map((p) => p.id));
      } else {
        for (const poke of next.pokes) {
          if (!seenPokesRef.current.has(poke.id)) {
            seenPokesRef.current.add(poke.id);
            pushToast(`${poke.fromName} тронул тебя за плечо`);
            setPokedAt(Date.now());
          }
        }
      }

      // Выгнали: сидел — и вдруг не сидит, хотя сам не вставал.
      const prevSeat = prevSeatRef.current;
      const nextSeat = next.me?.seatId ?? null;
      if (prevSeat !== null && nextSeat === null && next.me && !intentionalLeaveRef.current) {
        setKickedOut(true);
      }
      if (nextSeat !== null) setKickedOut(false);
      prevSeatRef.current = nextSeat;

      setState(next);
    } catch {
      setFailures((prev) => prev + 1);
    } finally {
      inFlightRef.current = false;
    }
  }, [pushToast]);

  useEffect(() => {
    void fetchState();
    const id = window.setInterval(() => void fetchState(), POLL_MS);
    return () => window.clearInterval(id);
  }, [fetchState]);

  // Секундный тик для таяния реплик и подсветки poke.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const me = state?.me ?? null;
  const seated = me?.seatId != null;

  // Heartbeat, пока сидит (в т.ч. вторая вкладка — место одно, просто держим его).
  useEffect(() => {
    if (!seated) return;
    const beat = () => {
      void api('/api/talks/heartbeat', { method: 'POST' }).catch(() => undefined);
    };
    beat();
    const id = window.setInterval(beat, HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [seated]);

  const fetchAdmin = useCallback(async () => {
    try {
      const data = await api<unknown>('/api/talks/admin');
      setAdminData(parseAdmin(data));
      setAdminError(null);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Не удалось загрузить жалобы');
    }
  }, []);

  useEffect(() => {
    if (!adminOpen || !me?.isAdmin) return;
    void fetchAdmin();
    const id = window.setInterval(() => void fetchAdmin(), 10_000);
    return () => window.clearInterval(id);
  }, [adminOpen, me?.isAdmin, fetchAdmin]);

  /* -------------------------------------------------------------- actions */

  const claimSeat = async (seatId: number) => {
    setBusy('seat');
    try {
      await api('/api/talks/seat', { method: 'POST', body: JSON.stringify({ seatId }) });
      setSelectedSeat(null);
      intentionalLeaveRef.current = false;
      await fetchState();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Место уже занято');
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
      pushToast(err instanceof Error ? err.message : 'Не удалось встать');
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
      pushToast(err instanceof Error ? err.message : 'Реплика не ушла');
    } finally {
      setBusy(null);
    }
  };

  const pokeSeat = async (seat: Seat) => {
    setBusy('poke');
    try {
      await api('/api/talks/poke', { method: 'POST', body: JSON.stringify({ seatId: seat.id }) });
      pushToast(`Ты тронул ${seat.name ?? 'соседа'} за плечо`);
      setCardSeat(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Не получилось тронуть');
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
      pushToast('Жалоба у хозяина. Спасибо.');
      setCardSeat(null);
      setReporting(false);
      setReportReason('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Жалоба не ушла');
    } finally {
      setBusy(null);
    }
  };

  const reportMessage = async (message: BarMessage) => {
    try {
      await api('/api/talks/report', {
        method: 'POST',
        body: JSON.stringify({ messageId: message.id, targetSeatId: message.seatId ?? undefined }),
      });
      pushToast('Жалоба у хозяина. Спасибо.');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Жалоба не ушла');
    }
  };

  const adminAction = async (action: 'kick' | 'ban' | 'unban', userId: string) => {
    setBusy(`admin-${action}-${userId}`);
    try {
      const until =
        action === 'ban' && banTerm !== 'forever'
          ? new Date(Date.now() + (banTerm === 'day' ? 86_400_000 : 7 * 86_400_000)).toISOString()
          : undefined;
      await api('/api/talks/admin', {
        method: 'POST',
        body: JSON.stringify({ action, userId, until }),
      });
      pushToast(
        action === 'kick' ? 'Гость выгнан' : action === 'ban' ? 'Гость забанен' : 'Бан снят',
      );
      await Promise.all([fetchAdmin(), fetchState()]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Действие не удалось');
    } finally {
      setBusy(null);
    }
  };

  /* -------------------------------------------------------------- derived */

  const occupied = useMemo(
    () => (state ? state.seats.filter((s) => s.name !== null).length : 0),
    [state],
  );

  const sortedMessages = useMemo(
    () =>
      state
        ? [...state.messages].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          )
        : [],
    [state],
  );

  const latestBySeat = useMemo(() => {
    const map = new Map<number, BarMessage>();
    for (const message of sortedMessages) {
      if (message.kind === 'guest' && message.seatId !== null) map.set(message.seatId, message);
    }
    return map;
  }, [sortedMessages]);

  const pieroLine = useMemo(() => {
    const lines = sortedMessages.filter((m) => m.kind === 'piero');
    return lines.length ? lines[lines.length - 1] : null;
  }, [sortedMessages]);

  const systemLine = useMemo(() => {
    const lines = sortedMessages.filter((m) => m.kind === 'system');
    const last = lines.length ? lines[lines.length - 1] : null;
    return last && messageOpacity(last.createdAt, now) > 0 ? last : null;
  }, [sortedMessages, now]);

  const feed = useMemo(() => sortedMessages.slice(-8), [sortedMessages]);

  const offline = failures >= 2;
  const pokedRecently = pokedAt !== null && now - pokedAt < 5_000;

  /* ---------------------------------------------------------------- views */

  if (!state) {
    return (
      <div className={styles.centerScreen}>
        <p className={styles.monoLabel}>Бар «У Пьеро»</p>
        {offline ? (
          <>
            <h1 className={styles.title}>Связь потеряна</h1>
            <p className={styles.muted}>
              Не можем достучаться до бара. Проверь соединение — мы переподключаемся сами.
            </p>
            <button type="button" className={styles.primaryButton} onClick={() => void fetchState()}>
              Переподключиться
            </button>
          </>
        ) : (
          <p className={styles.muted}>Открываем дверь…</p>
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
      if (seat.name !== null && !seat.mine) setCardSeat(seat);
      return;
    }
    if (seated) {
      if (!seat.mine && seat.name !== null) {
        setCardSeat(seat);
        setReporting(false);
        setReportReason('');
      }
      return;
    }
    // Выбор места
    if (seat.name === null) {
      setSelectedSeat(seat.id);
    } else if (!seat.mine) {
      setCardSeat(seat);
      setReporting(false);
      setReportReason('');
    }
  };

  const pieroCaption = !state.piero.awake
    ? 'Пьеро дремлет'
    : state.piero.thinking
      ? 'Пьеро задумался…'
      : 'Пьеро за стойкой';

  return (
    <div className={styles.bar}>
      {offline && (
        <div className={styles.offlineBanner} role="alert">
          <span>
            Связь потеряна. Переподключаемся…
            {seated ? ' Твоё место пока держится за тобой.' : ''}
          </span>
          <button type="button" className={styles.ghostButton} onClick={() => void fetchState()}>
            Переподключиться
          </button>
        </div>
      )}

      <header className={styles.header}>
        <span className={styles.monoLabel}>Открыто · здесь всегда ночь</span>
        <span className={styles.monoLabel}>В баре {occupied} / 15</span>
      </header>

      <h1 className={styles.title}>У Пьеро</h1>

      {showOutside ? (
        <section className={styles.centerScreen}>
          <PieroFigure awake={false} thinking={false} caption="Пьеро молчит" />
          <h2 className={styles.subtitle}>Ты вне бара</h2>
          <p className={styles.muted}>
            {banned
              ? 'Хозяин закрыл для тебя дверь. Если это ошибка — напиши Антону.'
              : 'Тебя вывели из зала. Дверь снова откроется, когда хозяин решит.'}
          </p>
          {!banned && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setKickedOut(false)}
            >
              Вернуться к двери
            </button>
          )}
        </section>
      ) : (
        <>
          <PieroFigure
            awake={state.piero.awake}
            thinking={state.piero.thinking}
            caption={pieroCaption}
          />

          {pieroLine && messageOpacity(pieroLine.createdAt, now) > 0 && (
            <blockquote
              className={styles.pieroLine}
              style={{ opacity: messageOpacity(pieroLine.createdAt, now) }}
            >
              «{pieroLine.body}»
            </blockquote>
          )}

          {systemLine && <p className={styles.systemLine}>{systemLine.body}</p>}

          {showDoor && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>Добро пожаловать к Пьеро</h2>
              <p className={styles.muted}>
                Пятнадцать мест, реплики тают за минуту, история не хранится.
                {!state.piero.awake && ' Сейчас в зале пусто — Пьеро дремлет.'}
              </p>
              <p className={styles.muted}>Вход только для зарегистрированных.</p>
              <div className={styles.doorActions}>
                <Link href="/login?next=/talks" className={styles.primaryButton}>
                  Войти и сесть за стойку
                </Link>
                <Link href="/login?mode=register&next=/talks" className={styles.ghostButton}>
                  Зарегистрироваться
                </Link>
              </div>
            </section>
          )}

          {showFull && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>Бар полон</h2>
              <p className={styles.muted}>
                Все пятнадцать мест заняты. Карта живая: как только кто-то встанет, место можно
                будет занять.
              </p>
            </section>
          )}

          {showChoose && (
            <section className={styles.door}>
              <h2 className={styles.subtitle}>Добро пожаловать к Пьеро</h2>
              <p className={styles.muted}>
                Ты войдёшь как <span className={styles.cream}>{me.name}</span> · имя из профиля
                сайта. Выбери свободное место.
              </p>
            </section>
          )}

          <SeatMap
            seats={state.seats}
            latestBySeat={latestBySeat}
            now={now}
            selectedSeat={selectedSeat}
            pokedRecently={pokedRecently}
            interactive={!showOutside}
            onTap={onSeatTap}
          />

          {showChoose && selectedSeat !== null && (
            <div className={styles.confirmBar}>
              <span className={styles.monoLabel}>Место {selectedSeat}</span>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={busy === 'seat'}
                onClick={() => void claimSeat(selectedSeat)}
              >
                {busy === 'seat' ? 'Садимся…' : 'Сесть за стойку'}
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => setSelectedSeat(null)}
              >
                Другое место
              </button>
            </div>
          )}

          {seated && (
            <>
              <div className={styles.feed} aria-label="Последние реплики">
                {feed.length === 0 && (
                  <p className={styles.muted}>Тихо. Скажи что-нибудь — Пьеро проснётся.</p>
                )}
                {feed.map((message) => (
                  <div
                    key={message.id}
                    className={`${styles.feedItem} ${message.kind === 'piero' ? styles.feedPiero : ''} ${message.kind === 'system' ? styles.feedSystem : ''}`}
                    style={{ opacity: Math.max(0.35, messageOpacity(message.createdAt, now)) }}
                  >
                    <span className={styles.feedMeta}>
                      {message.kind === 'piero'
                        ? 'Пьеро'
                        : message.kind === 'system'
                          ? 'Бар'
                          : `${message.name ?? 'Гость'}${message.seatId !== null ? ` · место ${message.seatId}` : ''}`}
                      {' · '}
                      {formatTime(message.createdAt)}
                    </span>
                    <span className={styles.feedBody}>{message.body}</span>
                    {message.kind === 'guest' && message.seatId !== me.seatId && (
                      <button
                        type="button"
                        className={styles.reportLink}
                        onClick={() => void reportMessage(message)}
                      >
                        пожаловаться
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
                  placeholder="Сказать за стойкой…"
                  aria-label="Реплика"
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
                  Сказать
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  disabled={busy === 'leave'}
                  onClick={() => void leaveSeat()}
                >
                  Встать
                </button>
              </form>
              <p className={styles.hint}>
                Реплика живёт минуту над твоим местом. Позови Пьеро по имени — он ответит.
              </p>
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
                {adminOpen ? 'Скрыть админку' : 'Админка бара'}
              </button>
              {adminOpen && (
                <div className={styles.adminPanel}>
                  <div className={styles.adminHead}>
                    <span className={styles.monoLabel}>
                      Жалобы{adminData ? ` · ${adminData.reports.length}` : ''}
                    </span>
                    <label className={styles.banTerm}>
                      Бан:
                      <select
                        value={banTerm}
                        onChange={(event) => setBanTerm(event.target.value as typeof banTerm)}
                      >
                        <option value="forever">навсегда</option>
                        <option value="day">на сутки</option>
                        <option value="week">на неделю</option>
                      </select>
                    </label>
                  </div>
                  {adminError && <p className={styles.muted}>{adminError}</p>}
                  {!adminData && !adminError && <p className={styles.muted}>Загружаем жалобы…</p>}
                  {adminData && adminData.reports.length === 0 && (
                    <p className={styles.muted}>Жалоб нет. Тихая ночь.</p>
                  )}
                  {adminData?.reports.map((report) => (
                    <div key={report.id} className={styles.reportRow}>
                      <div className={styles.reportInfo}>
                        <span className={styles.feedMeta}>
                          {report.createdAt ? `${formatTime(report.createdAt)} · ` : ''}
                          {report.reporterName ?? 'Кто-то'} → {report.targetName ?? 'гость'}
                        </span>
                        {report.reason && <span>{report.reason}</span>}
                        {report.messageBody && (
                          <span className={styles.muted}>«{report.messageBody}»</span>
                        )}
                      </div>
                      {report.targetUserId ? (
                        <div className={styles.reportActions}>
                          <button
                            type="button"
                            className={styles.ghostButton}
                            disabled={busy !== null}
                            onClick={() => void adminAction('kick', report.targetUserId as string)}
                          >
                            Выгнать
                          </button>
                          <button
                            type="button"
                            className={styles.dangerButton}
                            disabled={busy !== null}
                            onClick={() => void adminAction('ban', report.targetUserId as string)}
                          >
                            Бан
                          </button>
                        </div>
                      ) : (
                        <span className={styles.muted}>нет userId</span>
                      )}
                    </div>
                  ))}
                  {adminData && adminData.bans.length > 0 && (
                    <>
                      <p className={styles.monoLabel}>Забанены</p>
                      {adminData.bans.map((ban) => (
                        <div key={ban.userId} className={styles.reportRow}>
                          <div className={styles.reportInfo}>
                            <span>{ban.name ?? ban.userId}</span>
                            <span className={styles.muted}>
                              {ban.until ? `до ${new Date(ban.until).toLocaleString('ru-RU')}` : 'навсегда'}
                              {ban.reason ? ` · ${ban.reason}` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            className={styles.ghostButton}
                            disabled={busy !== null}
                            onClick={() => void adminAction('unban', ban.userId)}
                          >
                            Разбанить
                          </button>
                        </div>
                      ))}
                    </>
                  )}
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
            aria-label={`Место ${cardSeat.id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <p className={styles.monoLabel}>Место {cardSeat.id}</p>
            <h3 className={styles.cardName}>{cardSeat.name ?? 'Гость'}</h3>
            {seated && !reporting && (
              <div className={styles.cardActions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={busy === 'poke'}
                  onClick={() => void pokeSeat(cardSeat)}
                >
                  Тронуть за плечо
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => setReporting(true)}
                >
                  Пожаловаться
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
                  placeholder="Причина (необязательно)"
                  aria-label="Причина жалобы"
                />
                <button
                  type="button"
                  className={styles.dangerButton}
                  disabled={busy === 'report'}
                  onClick={() => void reportSeat(cardSeat)}
                >
                  Отправить жалобу
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => setReporting(false)}
                >
                  Назад
                </button>
              </div>
            )}
            {!seated && <p className={styles.muted}>Сядь за стойку — тогда можно тронуть соседа.</p>}
            <button type="button" className={styles.reportLink} onClick={() => setCardSeat(null)}>
              закрыть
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
}: {
  awake: boolean;
  thinking: boolean;
  caption: string;
}) {
  return (
    <figure className={styles.piero}>
      <div className={`${styles.pieroPhotoWrap} ${awake ? '' : styles.pieroAsleep}`}>
        <Image
          src="/pierrot/pierrot-avatar-512.jpg"
          alt="Пьеро, хозяин бара"
          width={512}
          height={512}
          className={styles.pieroPhoto}
          priority
        />
      </div>
      <figcaption className={styles.pieroCaption}>
        <span className={`${styles.dot} ${thinking ? styles.dotThinking : ''}`} aria-hidden="true" />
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
  onTap,
}: {
  seats: Seat[];
  latestBySeat: Map<number, BarMessage>;
  now: number;
  selectedSeat: number | null;
  pokedRecently: boolean;
  interactive: boolean;
  onTap: (seat: Seat) => void;
}) {
  return (
    <div className={styles.seats} role="group" aria-label="Места за стойкой">
      {seats.map((seat) => {
        const line = latestBySeat.get(seat.id);
        const opacity = line ? messageOpacity(line.createdAt, now) : 0;
        const occupiedSeat = seat.name !== null;
        return (
          <div key={seat.id} className={styles.seatCell}>
            {line && opacity > 0 && (
              <div
                className={`${styles.bubble} ${seat.mine ? styles.bubbleMine : ''}`}
                style={{ opacity, zIndex: Math.round(opacity * 10) }}
              >
                <span className={styles.bubbleName}>{line.name ?? seat.name ?? 'Гость'}</span>
                {line.body}
              </div>
            )}
            <button
              type="button"
              disabled={!interactive}
              onClick={() => onTap(seat)}
              aria-label={
                occupiedSeat
                  ? `Место ${seat.id}: ${seat.name}${seat.mine ? ' (ты)' : ''}`
                  : `Место ${seat.id}: свободно`
              }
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
            <span className={styles.seatNumber}>{seat.id}</span>
          </div>
        );
      })}
    </div>
  );
}
