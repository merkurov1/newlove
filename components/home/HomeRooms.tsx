'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  INTENTS,
  PIERROT_FALLBACK,
  PIERROT_GREETING,
  ROOMS,
  ROOM_BY_ID,
  routeQuestion,
  type IntentId,
  type Room,
  type RoomId,
} from './rooms';
import {
  HOST_QUESTION_MAX_LENGTH,
  askPierrotHost,
  type HostAction,
} from './hostAsk';
import styles from './home-rooms.module.css';

type ActiveIntent = IntentId | 'any' | null;

function PierrotMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="16" r="11" fill="#fff" stroke="#1B1A17" />
      <path d="M6 11Q15 0 24 11Q15 8 6 11Z" fill="#1B1A17" />
      <path
        d="M9.5 16q2-1.6 4 0M16.5 16q2-1.6 4 0"
        stroke="#1B1A17"
        fill="none"
      />
      <path d="M11 18.5q.9 1.6 0 2.6-.9-1 0-2.6Z" fill="#C0392B" />
    </svg>
  );
}

function SelectionMotif() {
  const cells = [0, 1, 2].flatMap((row) =>
    [0, 1, 2].map((col) => ({ row, col })),
  );
  return (
    <svg
      className={styles.motif}
      viewBox="0 0 240 240"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      aria-hidden="true"
    >
      {cells.map(({ row, col }) => (
        <rect
          key={`${row}-${col}`}
          x={30 + col * 68}
          y={30 + row * 68}
          width="44"
          height="44"
          fill={row === 1 && col === 1 ? '#C0392B' : 'none'}
          stroke={row === 1 && col === 1 ? 'none' : 'currentColor'}
        />
      ))}
    </svg>
  );
}

function RoomTile({
  room,
  index,
  state,
  tileRef,
}: {
  room: Room;
  index: number;
  state: 'hit' | 'dim' | 'idle';
  tileRef: (id: RoomId, el: HTMLAnchorElement | null) => void;
}) {
  const className = [
    styles.room,
    room.large ? styles.large : '',
    state === 'hit' ? styles.hit : '',
    state === 'dim' ? styles.dim : '',
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {room.image ? (
        <>
          <Image
            src={room.image}
            alt={room.imageAlt}
            fill
            sizes={
              room.large
                ? '(max-width: 900px) 100vw, 42vw'
                : '(max-width: 900px) 50vw, 25vw'
            }
            className={styles.roomImg}
          />
          <span className={styles.roomScrim} aria-hidden="true" />
        </>
      ) : room.id === 'selection' ? (
        <SelectionMotif />
      ) : (
        <span className={styles.archiveFigures} aria-hidden="true">
          <b>571</b> records
          <br />
          <b>145</b> publications
          <br />
          <b>26</b> years
        </span>
      )}
      <span className={styles.roomIn}>
        <span className={styles.roomMeta}>
          <span>{String(index + 1).padStart(2, '0')}</span>
          <span className={room.live ? styles.liveNote : undefined}>
            {room.live ? '● ' : ''}
            {room.note}
          </span>
        </span>
        <span>
          <span className={styles.roomName}>{room.name}</span>
          {room.short ? (
            <span className={styles.roomShort}>{room.short}</span>
          ) : null}
        </span>
      </span>
    </>
  );
  const ariaLabel = `${room.name} — ${room.description}`;
  const style = { gridArea: room.area };

  return room.external ? (
    <a
      ref={(el) => tileRef(room.id, el)}
      href={room.href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={style}
      aria-label={ariaLabel}
    >
      {content}
    </a>
  ) : (
    <Link
      ref={(el) => tileRef(room.id, el)}
      href={room.href}
      className={className}
      style={style}
      aria-label={ariaLabel}
    >
      {content}
    </Link>
  );
}

export default function HomeRooms() {
  const [message, setMessage] = useState(PIERROT_GREETING);
  const [activeIntent, setActiveIntent] = useState<ActiveIntent>(null);
  const [hit, setHit] = useState<RoomId[]>([]);
  const [route, setRoute] = useState<RoomId[]>([]);
  const [question, setQuestion] = useState('');
  const [linePath, setLinePath] = useState('');
  const [hostAction, setHostAction] = useState<HostAction | null>(null);
  const [asking, setAsking] = useState(false);

  const fieldRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef(new Map<RoomId, HTMLAnchorElement>());
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const tileRef = useCallback((id: RoomId, el: HTMLAnchorElement | null) => {
    if (el) tileRefs.current.set(id, el);
    else tileRefs.current.delete(id);
  }, []);

  const reducedMotion = useCallback(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  const say = useCallback(
    (text: string) => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      if (reducedMotion()) {
        setMessage(text);
        return;
      }
      timers.current.push(
        setTimeout(() => setMessage('…'), 0),
        setTimeout(() => {
          let i = 0;
          const step = () => {
            i += 1;
            setMessage(text.slice(0, i));
            if (i < text.length) timers.current.push(setTimeout(step, 14));
          };
          step();
        }, 320),
      );
    },
    [reducedMotion],
  );

  useEffect(() => {
    // Typewriter greeting on mount; say() only schedules timers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    say(PIERROT_GREETING);
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
    // Greeting types itself once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawLine = useCallback(
    (ids: RoomId[]) => {
      if (ids.length < 2 || window.innerWidth <= 900) {
        setLinePath('');
        return;
      }
      const points = ids
        .map((id) => tileRefs.current.get(id))
        .filter((el): el is HTMLAnchorElement => Boolean(el))
        .map((el) => [
          el.offsetLeft + el.offsetWidth / 2,
          el.offsetTop + el.offsetHeight / 2,
        ]);
      if (points.length < 2) {
        setLinePath('');
        return;
      }
      let d = `M${points[0][0]},${points[0][1]}`;
      for (let i = 1; i < points.length; i += 1) {
        const [x1, y1] = points[i - 1];
        const [x2, y2] = points[i];
        const mid = (x1 + x2) / 2;
        d += ` C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
      }
      setLinePath(d);
    },
    [],
  );

  useEffect(() => {
    const onResize = () => drawLine(route);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawLine, route]);

  const pick = useCallback(
    (hitIds: RoomId[], routeIds: RoomId[], line: string) => {
      setHit(hitIds);
      setRoute(routeIds);
      say(line);
      // Let the hit/dim transform settle before measuring tile centres.
      setTimeout(() => drawLine(routeIds), 60);
    },
    [drawLine, say],
  );

  const chooseIntent = useCallback(
    (id: IntentId | 'any') => {
      setHostAction(null);
      setActiveIntent(id);
      if (id === 'any') {
        const room = ROOMS[Math.floor(Math.random() * ROOMS.length)];
        pick([room.id], [room.id], `Take this one: ${room.name}. ${room.description}`);
        return;
      }
      const intent = INTENTS.find((item) => item.id === id);
      if (!intent?.route || !intent.line) return;
      pick(
        ROOMS.filter((room) => room.intents.includes(id)).map((room) => room.id),
        intent.route,
        intent.line,
      );
    },
    [pick],
  );

  const fallbackAsk = useCallback(
    (value: string) => {
      setHostAction(null);
      const result = routeQuestion(value);
      if (result.kind === 'intent') {
        chooseIntent(result.intent);
      } else if (result.kind === 'room') {
        const room = ROOM_BY_ID[result.room];
        setActiveIntent(null);
        pick([room.id], [room.id], `${room.name}. ${room.description}`);
      } else {
        say(PIERROT_FALLBACK);
      }
    },
    [chooseIntent, pick, say],
  );

  const onAsk = async (event: FormEvent) => {
    event.preventDefault();
    const value = question.trim();
    if (!value || asking) return;
    setQuestion('');
    setAsking(true);
    setHostAction(null);
    say('One moment…');
    // Live host answer first (the model mirrors the visitor's language, so
    // a Russian question gets a Russian reply). Any failure — timeout,
    // rate limit, network — falls back to the keyword routing below.
    const answer = await askPierrotHost(value);
    setAsking(false);
    if (!answer) {
      fallbackAsk(value);
      return;
    }
    setActiveIntent(null);
    setHit([]);
    setRoute([]);
    setLinePath('');
    setHostAction(answer.action);
    say(answer.text);
  };

  const hint =
    hit.length > 1
      ? `ROUTE: ${route.map((id) => ROOM_BY_ID[id].name.toUpperCase()).join(' → ')}`
      : hit.length === 1
        ? `ROOM: ${ROOM_BY_ID[hit[0]].name.toUpperCase()}`
        : 'THE WORLD, AS IT IS TODAY';

  return (
    <>
      <section className={styles.hero} aria-labelledby="home-heading">
        <div>
          <h1 id="home-heading" className={styles.title}>
            Anton Merkurov
          </h1>
          <p className={styles.formula}>
            Technology<span className={styles.dot}>.</span> Culture
            <span className={styles.dot}>.</span> Capital
            <span className={styles.dot}>.</span>
          </p>
          <p className={styles.lede}>
            Artist and art dealer, creator of Heart &amp; Angel, a living
            digital mythology — working where technology, culture and capital
            meet. Structure is the antidote to chaos.
          </p>
        </div>

        <aside className={styles.panel} aria-label="Pierrot, the host">
          <div className={styles.panelHead}>
            <PierrotMark />
            <span className={styles.mono}>PIERROT · HOST</span>
          </div>
          <p className={styles.msg} aria-live="polite">
            {message}
          </p>
          <div className={styles.route}>
            {hostAction ? (
              hostAction.external ? (
                <a
                  href={hostAction.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.chip}
                >
                  <span>{hostAction.label}</span> →
                </a>
              ) : (
                <Link href={hostAction.href} className={styles.chip}>
                  <span>{hostAction.label}</span> →
                </Link>
              )
            ) : null}
            {route.map((id, i) => {
              const room = ROOM_BY_ID[id];
              const chip = (
                <>
                  <b>{i + 1}</b>
                  <span>{room.name}</span> →
                </>
              );
              return room.external ? (
                <a
                  key={id}
                  href={room.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.chip}
                >
                  {chip}
                </a>
              ) : (
                <Link key={id} href={room.href} className={styles.chip}>
                  {chip}
                </Link>
              );
            })}
          </div>
          <div className={styles.intents}>
            {INTENTS.map((intent) => (
              <button
                key={intent.id}
                type="button"
                className={styles.intentBtn}
                aria-pressed={activeIntent === intent.id}
                onClick={() => chooseIntent(intent.id)}
              >
                {intent.label}
              </button>
            ))}
          </div>
          <form className={styles.askForm} onSubmit={onAsk}>
            <input
              className={styles.askInput}
              type="text"
              value={question}
              maxLength={HOST_QUESTION_MAX_LENGTH}
              disabled={asking}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Or ask Pierrot anything…"
              aria-label="Ask Pierrot"
            />
            <button
              type="submit"
              className={styles.askBtn}
              aria-label="Send"
              disabled={asking}
            >
              ↵
            </button>
          </form>
        </aside>
      </section>

      <div className={`${styles.fieldHead} ${styles.mono}`}>
        <span>12 ROOMS · TAP ONE</span>
        <span>{hint}</span>
      </div>
      <div className={styles.field} ref={fieldRef}>
        <svg className={styles.routeLine} aria-hidden="true">
          {linePath ? (
            <path
              key={linePath}
              className={styles.routePath}
              pathLength={1}
              d={linePath}
              fill="none"
              stroke="#C0392B"
              strokeWidth="1.5"
            />
          ) : null}
        </svg>
        {ROOMS.map((room, index) => (
          <RoomTile
            key={room.id}
            room={room}
            index={index}
            state={
              hit.length === 0 ? 'idle' : hit.includes(room.id) ? 'hit' : 'dim'
            }
            tileRef={tileRef}
          />
        ))}
      </div>
      <a className={`${styles.cue} ${styles.mono}`} href="#index">
        <span>INDEX, FLOW AND THE REST ↓</span>
      </a>
    </>
  );
}
