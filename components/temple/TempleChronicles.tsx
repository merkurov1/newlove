'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Compass,
  Flame,
  Heart,
  Moon,
  Radio,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useTempleChronicles } from '@/hooks/useTempleChronicles';
import {
  groupTempleChronicleEvents,
  type TempleChronicleDay,
} from '@/lib/temple/chronicles';
import type {
  TempleChronicleEvent,
  TemplePublicAggregates,
} from '@/lib/temple/feed';
import {
  readPublicIdentityPreference,
  writePublicIdentityPreference,
} from '@/lib/temple/publicIdentity';
import styles from '@/app/temple/temple.module.css';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import { TEMPLE_DATE_LOCALES } from '@/lib/i18n/config';

type IconComponent = React.ComponentType<{
  size?: number;
  className?: string;
}>;

const RITUAL_VISUALS: Record<
  string,
  { icon: IconComponent; accent: string }
> = {
  VIGIL: { icon: Flame, accent: '#b77c1f' },
  VIGIL_SPARK: { icon: Flame, accent: '#b77c1f' },
  ASH: { icon: Trash2, accent: '#a24c55' },
  CAST: { icon: Compass, accent: '#5f699f' },
  ABSOLUTION: { icon: ShieldCheck, accent: '#4f7a58' },
  TRIBUTE: { icon: Heart, accent: '#a9752c' },
  MEDITATION: { icon: Moon, accent: '#7d62a1' },
  SILENCE: { icon: Moon, accent: '#7d62a1' },
  HEARTANDANGEL: { icon: Moon, accent: '#7d62a1' },
  WHISPER: { icon: Sparkles, accent: '#9a7437' },
};

function visualsFor(event: TempleChronicleEvent) {
  return (
    RITUAL_VISUALS[event.ritual] ?? {
      icon: Radio,
      accent: '#85786b',
    }
  );
}

function formatEventTime(iso: string): string {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) return '';

  // Fixed UTC output keeps server and client HTML identical.
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(date);
}

function EventRow({ event }: { event: TempleChronicleEvent }) {
  const { language, copy } = useTempleLocale();
  const visuals = visualsFor(event);
  const Icon = visuals.icon;
  // The public projection is deliberately English. English keeps its
  // canonical wording; RU, DE, FR and ES translate the ritual label and
  // allowlisted description. The visitor's own name is never translated.
  const ritualLabel =
    language === 'en'
      ? event.ritualLabel
      : (copy.sanctuary.eventLabels[event.ritual] ?? event.ritualLabel);
  const description =
    language === 'en'
      ? event.description
      : (copy.sanctuary.traceActions[event.ritual] ??
        copy.sanctuary.traceDefault);
  const fullText = [ritualLabel, description, event.visitor ?? null]
    .filter(Boolean)
    .join(' — ');

  return (
    <li
      className={styles.chronicleEvent}
      aria-label={fullText}
      title={fullText}
    >
      <span
        className={styles.chronicleEventIcon}
        style={{ color: visuals.accent }}
        aria-hidden="true"
      >
        <Icon size={14} />
      </span>

      <span className={styles.chronicleEventBody}>
        <span className={styles.chronicleEventRitual}>
          {ritualLabel}
        </span>
        <span className={styles.chronicleEventText}>{description}</span>
        {event.visitor && (
          <span className={styles.chronicleEventVisitor}>
            · {event.visitor}
          </span>
        )}
      </span>

      <time
        dateTime={event.occurredAt}
        className={styles.chronicleEventTime}
      >
        {formatEventTime(event.occurredAt)}
      </time>
    </li>
  );
}

function DayGroup({ day }: { day: TempleChronicleDay }) {
  return (
    <section className={styles.chronicleDay} aria-label={day.label}>
      <h4 className={styles.chronicleDayTitle}>{day.label}</h4>
      <ol className={styles.chronicleList}>
        {day.events.map((event) => (
          <EventRow key={event.id} event={event} />
        ))}
      </ol>
    </section>
  );
}

export default function TempleChronicles({
  initialAggregates = null,
}: {
  initialAggregates?: TemplePublicAggregates | null;
}) {
  const {
    events,
    aggregates,
    status,
    error,
    hasMore,
    loadingMore,
    live,
    loadMore,
  } = useTempleChronicles();

  const [publicIdentity, setPublicIdentity] = useState(false);
  const { language, copy } = useTempleLocale();
  const t = copy.chronicles;
  const dateLocale = TEMPLE_DATE_LOCALES[language];

  useEffect(() => {
    setPublicIdentity(readPublicIdentityPreference());
  }, []);

  const days = useMemo(
    () => groupTempleChronicleEvents(events, dateLocale),
    [events, dateLocale]
  );

  const memory = aggregates ?? initialAggregates;
  const namedVisitors = memory?.namedAuthors ?? 0;
  const completedRituals = memory?.completedRituals ?? 0;
  const vigilSparks = memory?.vigilSparks ?? 0;

  const handleIdentityToggle = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const next = event.target.checked;
    setPublicIdentity(next);
    writePublicIdentityPreference(next);
  };

  return (
    <div className={styles.chronicleBody}>
      <section
        className={styles.statGrid}
        aria-label={t.memoryAria}
      >
        <div className={styles.stat}>
          <Activity size={18} aria-hidden="true" />
          <span className={styles.statValue}>{completedRituals}</span>
          <span className={styles.statLabel}>{t.ritualsKept}</span>
          <span className={styles.statNote}>{t.ritualsKeptNote}</span>
        </div>

        <div className={styles.stat}>
          <Flame
            size={18}
            className="text-amber-600"
            aria-hidden="true"
          />
          <span className={styles.statValue}>{vigilSparks}</span>
          <span className={styles.statLabel}>{t.vigilSparks}</span>
          <span className={styles.statNote}>{t.vigilSparksNote}</span>
        </div>

        <div className={styles.stat}>
          <Users size={18} aria-hidden="true" />
          <span className={styles.statValue}>{namedVisitors}</span>
          <span className={styles.statLabel}>{t.namedPilgrims}</span>
          <span className={styles.statNote}>{t.namedPilgrimsNote}</span>
        </div>
      </section>

      <p className={styles.chronicleLive} role="status" aria-live="polite">
        <span
          className={
            live
              ? styles.chronicleLiveDot
              : `${styles.chronicleLiveDot} ${styles.chronicleLiveDotIdle}`
          }
          aria-hidden="true"
        />
        {live
          ? t.live
          : t.refreshing}
      </p>

      <label className={styles.chronicleIdentity}>
        <input
          type="checkbox"
          checked={publicIdentity}
          onChange={handleIdentityToggle}
        />
        <span>{t.showName}</span>
      </label>

      {status === 'stale' && events.length > 0 && (
        <p className={styles.chronicleNotice} role="status">
          {t.stale}
        </p>
      )}

      {status === 'error' && events.length === 0 && (
        <p className={styles.chronicleEmpty} role="status">
          {t.error}
        </p>
      )}

      {status === 'loading' && events.length === 0 && (
        <p className={styles.chronicleEmpty} role="status">
          {t.loading}
        </p>
      )}

      {status !== 'loading' &&
        status !== 'error' &&
        events.length === 0 && (
          <p className={styles.chronicleEmpty}>{t.empty}</p>
        )}

      {days.length > 0 && (
        <div className={styles.chronicleTimeline}>
          {days.map((day) => (
            <DayGroup key={day.key} day={day} />
          ))}
        </div>
      )}

      {hasMore && (
        <button
          type="button"
          className={styles.chronicleMore}
          onClick={() => void loadMore()}
          disabled={loadingMore}
        >
          {loadingMore ? t.readingOlder : t.readOlder}
        </button>
      )}

      {error && events.length > 0 && status !== 'stale' && (
        <p className={styles.chronicleNotice} role="status">
          {t.newestOnWay}
        </p>
      )}
    </div>
  );
}
