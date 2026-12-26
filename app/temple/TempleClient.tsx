// app/temple/page.tsx

'use client';

import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import SoundToggle from '@/components/SoundToggle';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Flame,
  Radio,
  Compass,
  ShieldCheck,
  Moon,
  Trash2,
  X,
  Activity,
  Heart,
  Send,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import useIsTelegram from '@/components/useIsTelegram';
import { registerTelegramBackHandler } from '@/lib/telegram/backHandler';
import { hapticImpact, hapticSelection } from '@/lib/telegram/webApp';
import { useTelegramBottomButton } from '@/components/telegram/useTelegramBottomButton';
import AddToHomePrompt from '@/components/temple/AddToHomePrompt';
import RitualLink from '@/components/temple/RitualLink';
import TempleChronicles from '@/components/temple/TempleChronicles';
import { useDialogFocus } from '@/components/temple/useDialogFocus';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';
import { sendTempleAnalyticsEvent } from '@/lib/temple/analyticsClient';
import { consumeLeftWithoutTrace } from '@/lib/temple/visitTrace';
import { TEMPLE_RITUAL_LINKS } from '@/lib/temple/ritualMenu';
import { TEMPLE_HOME_ASSETS } from '@/lib/temple/homeAssets';
import { resolveTempleHeartGlow } from './heartGlow';
import { vigilRingProgress } from './vigilRing';
import { VIGIL_COOLDOWN_MS } from '@/lib/vigil/cooldown';
import { resolveVigilFlame, VIGIL_FLAME_WINDOW_MS } from '@/lib/vigil/flame';
import { VIGIL_CANONICAL_HEART_ID } from '@/lib/vigil/heart';
import { useVigilSupporters } from '@/hooks/useVigilSupporters';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import { useTempleFeed } from '@/hooks/useTempleFeed';
import { supabase } from '@/lib/supabase-browser';
import { TEMPLE_TRACE_LIMIT, type TempleFeedPayload } from '@/lib/temple/feed';
import { trackTributeCheckoutCreated, trackTributeSupportView } from '@/lib/tributes/analytics';
import {
  captureTributeUtm,
  createTributeCheckout,
  openSecureCheckout,
} from '@/lib/tributes/checkoutClient';
import { TRIBUTE_PRESETS } from '@/lib/tributes/amount';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import { usePierrotOptional } from '@/components/pierrot/PierrotContext';
import TempleLanguageSwitcher from '@/components/i18n/TempleLanguageSwitcher';
import type { TempleCopy } from '@/lib/i18n/temple';
import { templeRouteFromPath, TEMPLE_DATE_LOCALES, type TempleLanguage } from '@/lib/i18n/config';
import styles from './temple.module.css';

type RitualIcon = React.ComponentType<{ size?: number; className?: string }>;

/**
 * Display copy introduced by the night-chapel altar. It is intentionally kept
 * beside the composition instead of widening the shared dictionary during a
 * visual-only change; every business label still comes from `TempleCopy`.
 */
type TempleHomeCopy = {
  primaryGuest: string;
  primaryVerified: string;
  tributeHeading: string;
  chronicleHeading: string;
  pierrotQuestion: string;
  pierrotCta: string;
  telegramNote: string;
  footerNote: string;
  enter: string;
  soundTrack: string;
  angelCaption: string;
  demonCaption: string;
  ritualDescriptions: Record<'calm' | 'letitgo' | 'absolution' | 'cast', string>;
};

const TEMPLE_HOME_COPY: Record<TempleLanguage, TempleHomeCopy> = {
  en: {
    primaryGuest: 'Enter the Vigil',
    primaryVerified: 'Hold the heart to send a spark',
    tributeHeading: 'Light a candle',
    chronicleHeading: 'The last seven traces',
    pierrotQuestion: 'Carrying something? Say it to Pierrot.',
    pierrotCta: 'Talk to Pierrot',
    telegramNote: 'The Temple also lives in Telegram.',
    footerNote: 'Made with AI. Potential hallucinations apply.',
    enter: 'Enter',
    soundTrack: 'Drift of Glass',
    angelCaption: 'Angel',
    demonCaption: 'Demon',
    ritualDescriptions: {
      calm: 'Hold the heart gently and breathe.',
      letitgo: 'Release your burdens into the digital sky.',
      absolution: 'Confess your digital sins and receive absolution from Pierrot.',
      cast: 'Ten questions. Are you Noise, Stone, or Void?',
    },
  },
  ru: {
    primaryGuest: 'Войти в Бдение',
    primaryVerified: 'Удерживайте сердце, чтобы послать искру',
    tributeHeading: 'Зажечь свечу',
    chronicleHeading: 'Последние семь следов',
    pierrotQuestion: 'Что-то несёте с собой? Скажите об этом Пьеро.',
    pierrotCta: 'Поговорить с Пьеро',
    telegramNote: 'Храм живёт и в Telegram.',
    footerNote: 'Создано с помощью ИИ. Возможны галлюцинации.',
    enter: 'Войти',
    soundTrack: 'Drift of Glass',
    angelCaption: 'Ангел',
    demonCaption: 'Демон',
    ritualDescriptions: {
      calm: 'Держите сердце бережно и дышите.',
      letitgo: 'Отпустите свои тяготы в цифровое небо.',
      absolution: 'Исповедуйте свои цифровые грехи и получите отпущение от Пьеро.',
      cast: 'Десять вопросов. Вы — Шум, Камень или Пустота?',
    },
  },
  de: {
    primaryGuest: 'Vigil betreten',
    primaryVerified: 'Halten Sie das Herz, um einen Funken zu senden',
    tributeHeading: 'Eine Kerze entzünden',
    chronicleHeading: 'Die letzten sieben Spuren',
    pierrotQuestion: 'Tragen Sie etwas mit sich? Sagen Sie es Pierrot.',
    pierrotCta: 'Mit Pierrot sprechen',
    telegramNote: 'Der Tempel lebt auch in Telegram.',
    footerNote: 'Mit KI gemacht. Halluzinationen sind möglich.',
    enter: 'Eintreten',
    soundTrack: 'Drift of Glass',
    angelCaption: 'Engel',
    demonCaption: 'Dämon',
    ritualDescriptions: {
      calm: 'Halten Sie das Herz sanft und atmen Sie.',
      letitgo: 'Lassen Sie Ihre Lasten in den digitalen Himmel los.',
      absolution: 'Bekennen Sie Ihre digitalen Sünden und empfangen Sie Absolution von Pierrot.',
      cast: 'Zehn Fragen. Sind Sie Rauschen, Stein oder Leere?',
    },
  },
  fr: {
    primaryGuest: 'Entrer dans la Veille',
    primaryVerified: 'Maintenez le cœur appuyé pour envoyer une étincelle',
    tributeHeading: 'Allumer une bougie',
    chronicleHeading: 'Les sept dernières traces',
    pierrotQuestion: 'Vous portez quelque chose\u00A0? Dites-le à Pierrot.',
    pierrotCta: 'Parler à Pierrot',
    telegramNote: 'Le Temple vit aussi dans Telegram.',
    footerNote: 'Créé avec de l’IA. Des hallucinations restent possibles.',
    enter: 'Entrer',
    soundTrack: 'Drift of Glass',
    angelCaption: 'Ange',
    demonCaption: 'Démon',
    ritualDescriptions: {
      calm: 'Tenez le cœur avec douceur et respirez.',
      letitgo: 'Confiez vos fardeaux au ciel numérique.',
      absolution: 'Confessez vos fautes numériques et recevez l’absolution de Pierrot.',
      cast: 'Dix questions. Êtes-vous Bruit, Pierre ou Vide\u00A0?',
    },
  },
  es: {
    primaryGuest: 'Entrar en la Vigilia',
    primaryVerified: 'Mantén pulsado el corazón para enviar una chispa',
    tributeHeading: 'Encender una vela',
    chronicleHeading: 'Las siete últimas huellas',
    pierrotQuestion: '¿Llevas algo contigo? Díselo a Pierrot.',
    pierrotCta: 'Hablar con Pierrot',
    telegramNote: 'El Templo también vive en Telegram.',
    footerNote: 'Hecho con IA. Puede haber alucinaciones.',
    enter: 'Entrar',
    soundTrack: 'Drift of Glass',
    angelCaption: 'Ángel',
    demonCaption: 'Demonio',
    ritualDescriptions: {
      calm: 'Sostén el corazón con suavidad y respira.',
      letitgo: 'Confía tus cargas al cielo digital.',
      absolution: 'Confiesa tus faltas digitales y recibe la absolución de Pierrot.',
      cast: 'Diez preguntas. ¿Eres Ruido, Piedra o Vacío?',
    },
  },
};

/*
 * Ritual sigils are drawn here rather than imported as generic UI icons. They
 * are abstract engravings — an opening crescent, a falling curl, a sealed
 * circle and a cast star — so the four entrances belong to the Temple's own
 * symbolic language instead of a dashboard icon set. No new figure is drawn.
 */
const SIGIL_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.1,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: 'false' as const,
};

function CalmSigil({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg {...SIGIL_PROPS} width={size} height={size} className={className}>
      <path d="M19.6 15.1A8.4 8.4 0 0 1 8.9 4.4a7 7 0 1 0 10.7 10.7Z" />
      <path d="M16.7 11.9a5.4 5.4 0 0 1-5.1-5.1" opacity="0.55" />
    </svg>
  );
}

function LetItGoSigil({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg {...SIGIL_PROPS} width={size} height={size} className={className}>
      <path d="M12.4 3.2c3.4 2 5.4 5 5.4 8.6 0 4.2-2.8 7.3-6.2 7.3-2.6 0-4.6-1.8-4.6-4.3 0-2.4 1.8-4.1 4.1-4.1 2.1 0 3.6 1.5 3.6 3.5" />
      <path d="M7.1 20.5c1.5-.9 2.6-2 3.2-3.4" opacity="0.55" />
    </svg>
  );
}

function AbsolutionSigil({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg {...SIGIL_PROPS} width={size} height={size} className={className}>
      <circle cx="12" cy="12" r="7.6" />
      <circle cx="12" cy="12" r="5.1" opacity="0.45" />
      <circle cx="12" cy="10.7" r="2" />
      <path d="M12 12.7v3.6" />
    </svg>
  );
}

function CastSigil({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg {...SIGIL_PROPS} width={size} height={size} className={className}>
      <circle cx="12" cy="12" r="7.4" opacity="0.45" />
      <path d="M12 3.6v16.8M3.6 12h16.8M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6" opacity="0.55" />
      <path d="m12 8.2 1.2 2.6 2.6 1.2-2.6 1.2L12 15.8l-1.2-2.6L8.2 12l2.6-1.2Z" />
    </svg>
  );
}

const RITUAL_META: Record<
  string,
  {
    key: 'calm' | 'letitgo' | 'absolution' | 'cast' | 'ritual';
    descriptor: string;
    /** Used for the ritual-specific reveal and focus state. */
    accent: string;
    /** Only ever a low-opacity ritual light, never a category colour. */
    atmosphere: string;
    /** Each door keeps its own arch silhouette. */
    radius: string;
    icon: RitualIcon;
  }
> = {
  '/heartandangel/calm': {
    key: 'calm',
    descriptor: 'Hold the heart gently and breathe.',
    accent: '#8fa9d8',
    atmosphere: '#b7c8ea',
    radius: '50% 50% 16px 16px / 34% 34% 16px 16px',
    icon: CalmSigil,
  },
  '/heartandangel/letitgo': {
    key: 'letitgo',
    descriptor: 'Release your burdens into the digital sky.',
    accent: '#d19a86',
    atmosphere: '#e8c2ad',
    radius: '46% 54% 16px 16px / 32% 37% 16px 16px',
    icon: LetItGoSigil,
  },
  '/absolution': {
    key: 'absolution',
    descriptor: 'Confess your digital sins and receive absolution from Pierrot.',
    accent: '#9dbf9f',
    atmosphere: '#c8ddc4',
    radius: '54% 46% 16px 16px / 37% 32% 16px 16px',
    icon: AbsolutionSigil,
  },
  '/cast': {
    key: 'cast',
    descriptor: 'Ten questions. Are you Noise, Stone, or Void?',
    accent: '#b7a8df',
    atmosphere: '#d7cdef',
    radius: '50% 50% 16px 16px / 40% 40% 16px 16px',
    icon: CastSigil,
  },
};

const RITUAL_ROUTE_BY_HREF = {
  '/heartandangel/calm': 'calm',
  '/heartandangel/letitgo': 'letitgo',
  '/absolution': 'absolution',
  '/cast': 'cast',
} as const;

interface TemplePost {
  id: string | number;
  type: string;
  label: string;
  author: string;
  time: string;
  createdAt: string;
  content: string;
  audioUrl?: string | null;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  accent?: string;
}

function getEventVisuals(eventType: string, copy: TempleCopy) {
  const label = copy.sanctuary.eventLabels[eventType?.toUpperCase()];
  switch (eventType?.toUpperCase()) {
    case 'VIGIL':
    case 'VIGIL_SPARK':
      return {
        icon: Flame,
        accent: '#b77c1f',
        label: label ?? 'Vigil',
      };

    case 'ASH':
      return {
        icon: Trash2,
        accent: '#a24c55',
        label: label ?? 'Let It Go',
      };

    case 'CAST':
      return {
        icon: Compass,
        accent: '#5f699f',
        label: label ?? 'Cast',
      };

    case 'ABSOLUTION':
      return {
        icon: ShieldCheck,
        accent: '#4f7a58',
        label: label ?? 'Absolution',
      };

    case 'TRIBUTE':
      return {
        icon: Heart,
        accent: '#a9752c',
        label: label ?? 'Tribute',
      };

    case 'HEARTANDANGEL':
    case 'MEDITATION':
    case 'SILENCE':
      return {
        icon: Moon,
        accent: '#7d62a1',
        label: label ?? 'Calm',
      };

    case 'WHISPER':
      return {
        icon: Sparkles,
        accent: '#9a7437',
        label: label ?? 'Whisper',
      };

    default:
      return {
        icon: Radio,
        accent: '#85786b',
        label: eventType || 'Ritual',
      };
  }
}

function getTraceAction(type: string, copy: TempleCopy) {
  return copy.sanctuary.traceActions[type.toUpperCase()] ?? copy.sanctuary.traceDefault;
}

function formatTime(iso: string | undefined, locale: string) {
  if (!iso) return '';

  const d = new Date(iso);

  if (isNaN(d.getTime())) return '';

  // Stable UTC output keeps the server-rendered HTML identical to the first
  // client render (no timezone/locale hydration difference) and matches the
  // UTC boundaries documented for the Chronicles window.
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(d);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(d);

  return `${date}, ${time} UTC`;
}

/**
 * The Temple page transition leaves a transformed ancestor around this page.
 * A fixed dialog rendered inside it is positioned against that ancestor and
 * can be clipped after the page scrolls on a phone. The portal keeps the
 * Chronicles dialog anchored to the real viewport on iPhone, iPad and
 * Telegram WebView.
 */
function ModalPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return createPortal(children, document.body);
}


// The heart button used to wait for a session read, a profile POST and the
// full /you server render before anything moved. The resolved profile href
// is stable per identity, so cache it and prefetch: a repeat click navigates
// instantly, and app/you/[username]/loading.tsx covers the first visit.
const HEART_PROFILE_HREF_KEY = 'temple_heart_profile_href_v1';

function readCachedHeartProfileHref(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const href = window.localStorage.getItem(HEART_PROFILE_HREF_KEY);
    return href && href.startsWith('/you/') ? href : null;
  } catch {
    return null;
  }
}

function cacheHeartProfileHref(href: string) {
  try {
    window.localStorage.setItem(HEART_PROFILE_HREF_KEY, href);
  } catch {
    // A blocked localStorage must not block the profile.
  }
}

export default function TempleClient({
  initialFeed = null,
}: {
  /** Server-read feed so the seven traces are present in the first HTML. */
  initialFeed?: TempleFeedPayload | null;
}) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { language, copy, path } = useTempleLocale();
  const t = copy.sanctuary;
  const homeCopy = TEMPLE_HOME_COPY[language];
  const dateLocale = TEMPLE_DATE_LOCALES[language];
  const [isChroniclesOpen, setIsChroniclesOpen] = useState(false);
  const chroniclesDialogRef = useRef<HTMLDivElement>(null);
  const chroniclesCloseRef = useRef<HTMLButtonElement>(null);
  const closeChronicles = useCallback(() => setIsChroniclesOpen(false), []);
  const pierrot = usePierrotOptional();
  const [tgUser, setTgUser] = useState<any>(null);
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const isTelegramApp = useIsTelegram();

  const {
    payload: templeFeed,
    status: feedStatus,
    error: feedError,
    refresh: refreshFeed,
  } = useTempleFeed(initialFeed);

  const [vigilNow, setVigilNow] = useState(() => Date.now());
  const [leftWithoutTrace, setLeftWithoutTrace] = useState(false);

  const {
    supporterCount,
    lifetimeTotal,
    analyticsAvailable,
    lastLitAt,
    flameExpiresAt,
    flameLit: serverFlameLit,
    status: vigilStatus,
    refresh: refreshSupporters,
  } = useVigilSupporters();

  const identity = useTempleIdentity();
  const isAuthenticated = identity.status === 'verified' && Boolean(identity.displayName);
  const [heartProfileOpening, setHeartProfileOpening] = useState(false);
  const heartProfileOpeningRef = useRef(false);
  const heartProfileAutoOpenRef = useRef(false);
  const heartProfileAutoOpenTimerRef = useRef<number | null>(null);
  const [sparkStatus, setSparkStatus] = useState<
    'idle' | 'holding' | 'sending' | 'sent' | 'cooldown' | 'error'
  >('idle');
  const [sparkMessage, setSparkMessage] = useState('');
  const holdTimerRef = useRef<number | null>(null);
  const lastHoldAtRef = useRef(0);
  const sendingRef = useRef(false);
  const [cooldownEndsAt, setCooldownEndsAt] = useState<number | null>(null);

  const posts = useMemo<TemplePost[]>(() => {
    const traces = templeFeed?.data ?? [];

    return traces.map((item, index) => {
      const type = (item.canonical_type || item.event_type || 'WHISPER').toUpperCase();

      const visuals = getEventVisuals(type, copy);

      // The public API already projects an allowlisted description. Keep a
      // local guard for older cached payloads: Absolution never exposes
      // confession text or a name.
      const isPublicIdentity = item.public_identity === true && type !== 'ABSOLUTION';
      // `item.description` is an English allowlisted projection produced by
      // the server. English keeps that canonical wording; RU, DE, FR and ES
      // use the localized ritual wording instead. It is never user content.
      const description =
        language === 'en'
          ? item.description || getTraceAction(type, copy)
          : type === 'ABSOLUTION'
            ? t.absolutionTrace
            : getTraceAction(type, copy);

      return {
        id: item.id ?? `${item.created_at}-${index}`,
        type,
        label: visuals.label,
        author: isPublicIdentity ? item.author || '' : '',
        time: formatTime(item.created_at, dateLocale),
        createdAt: item.created_at,
        content: description,
        audioUrl: item.audio_url || null,
        icon: visuals.icon,
        accent: visuals.accent,
      };
    });
  }, [templeFeed, copy, t.absolutionTrace, dateLocale, language]);

  const loaded = feedStatus !== 'loading';

  useEffect(() => {
    if (typeof window !== 'undefined' && isTelegramApp) {
      const tg = (window as any).Telegram?.WebApp;

      try {
        tg?.ready?.();
        tg?.expand?.();
      } catch (e) {}

      const user = tg?.initDataUnsafe?.user;

      if (user) {
        setTgUser(user);
        localStorage.setItem('tg_user', JSON.stringify(user));

        const displayName = user.username || user.first_name || 'Pilgrim';

        localStorage.setItem('temple_user', displayName);
      }
    }
  }, [isTelegramApp]);

  useDialogFocus({
    open: isChroniclesOpen,
    onClose: closeChronicles,
    dialogRef: chroniclesDialogRef,
    initialFocusRef: chroniclesCloseRef,
  });

  useEffect(() => {
    if (!isChroniclesOpen) return;

    return registerTelegramBackHandler(() => {
      closeChronicles();
      return true;
    });
  }, [closeChronicles, isChroniclesOpen]);

  useEffect(() => {
    if (!isChroniclesOpen) return;

    // Opening the panel is a user action, not a polling tick. The hook
    // refreshes only when its documented TTL has expired.
    void refreshFeed();
  }, [isChroniclesOpen, refreshFeed]);

  useEffect(() => {
    const tick = () => setVigilNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    captureTributeUtm(window.location.search);
    trackTributeSupportView('temple_home');
  }, []);

  // The home heart and /vigil share one server-side cooldown. Read this
  // identity's remaining window so a returning visitor sees the same state on
  // both surfaces instead of discovering it through a rejected tap.
  useEffect(() => {
    if (!isAuthenticated) {
      // Defer the reset so signing out does not schedule a synchronous state
      // update inside the effect body.
      const reset = window.setTimeout(() => setCooldownEndsAt(null), 0);

      return () => window.clearTimeout(reset);
    }

    let cancelled = false;

    const loadCooldown = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        const response = await fetch('/api/vigil/claim', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : undefined,
        });

        if (!response.ok) return;

        const payload = (await response.json().catch(() => null)) as {
          authenticated?: boolean;
          remainingMs?: number;
        } | null;

        if (cancelled || payload?.authenticated !== true) return;

        const remaining = typeof payload.remainingMs === 'number' ? payload.remainingMs : 0;

        setCooldownEndsAt(
          remaining > 0 ? Date.now() + Math.min(remaining, VIGIL_COOLDOWN_MS) : null
        );
      } catch {
        // A status read never blocks the ritual; the claim route still owns
        // the authoritative cooldown decision.
      }
    };

    void loadCooldown();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (templeRouteFromPath(pathname)?.route !== 'sanctuary') return;

    if (!consumeLeftWithoutTrace()) return;

    setLeftWithoutTrace(true);

    const timer = window.setTimeout(() => setLeftWithoutTrace(false), 8000);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  const hasVigilState = vigilStatus === 'ready' || vigilStatus === 'stale';
  // One authoritative snapshot + one shared calculation. Client time only
  // interpolates between the server timestamps, so the heart fades to exactly
  // zero at the shared expiry even if a refresh is briefly delayed.
  const heartVisuals = useMemo(
    () =>
      resolveVigilFlame(
        {
          flameLit: hasVigilState ? serverFlameLit : false,
          lastLitAt,
          flameExpiresAt,
          supporterCount: hasVigilState ? supporterCount : 0,
        },
        vigilNow
      ),
    [flameExpiresAt, hasVigilState, lastLitAt, serverFlameLit, supporterCount, vigilNow]
  );
  const flameActive = hasVigilState && heartVisuals.active;
  const heartGlow = resolveTempleHeartGlow(heartVisuals);
  const vigilRemaining = heartVisuals.remainingMs;
  const vigilRing = hasVigilState ? vigilRingProgress(vigilRemaining, VIGIL_FLAME_WINDOW_MS) : 0;
  const vigilRingState = !hasVigilState ? 'unknown' : flameActive ? 'lit' : 'extinguished';
  const vigilLabel = !hasVigilState
    ? vigilStatus === 'error'
      ? t.vigils.resting
      : t.vigils.waking
    : flameActive
      ? t.vigils.duration(vigilRemaining) || t.vigils.extinguished
      : t.vigils.extinguished;
  const supporterLabel = hasVigilState
    ? t.vigils.supporters(supporterCount)
    : t.vigils.supportersLabel;
  const lifetimeLabel =
    analyticsAvailable && typeof lifetimeTotal === 'number'
      ? t.vigils.lifetimeOffered(lifetimeTotal)
      : '';
  const vigilStateProblem =
    vigilStatus === 'stale' || vigilStatus === 'error' ? t.vigils.catchingUp : null;

  const cooldownRemainingMs = cooldownEndsAt
    ? Math.max(0, Math.min(VIGIL_COOLDOWN_MS, cooldownEndsAt - vigilNow))
    : 0;
  const isOnCooldown = isAuthenticated && cooldownRemainingMs > 0;
  const cooldownLabel = isOnCooldown ? t.vigils.duration(cooldownRemainingMs) : '';

  const heartInstruction = isAuthenticated
    ? isOnCooldown
      ? t.vigils.sparkReturns(cooldownLabel)
      : t.vigils.tapToSend
    : t.vigils.tapHeart;

  const primaryLabel = !isAuthenticated
    ? homeCopy.primaryGuest
    : isOnCooldown
      ? t.vigils.sparkReturns(cooldownLabel)
      : homeCopy.primaryVerified;

  // Keep the localized title intact for assistive technology while letting the
  // final word carry the coral italic accent from the altar mockup.
  const titleParts = useMemo(() => {
    const splitAt = t.title.lastIndexOf(' ');

    if (splitAt < 0) {
      return { prefix: '', accent: t.title };
    }

    return {
      prefix: t.title.slice(0, splitAt + 1),
      accent: t.title.slice(splitAt + 1),
    };
  }, [t.title]);

  /**
   * A clicked amount is a complete instruction. It starts the existing secure
   * Stripe Checkout session for that exact amount immediately; the visitor
   * still confirms the payment on Stripe's hosted page. Nothing is charged
   * from this page, and the server validates the amount again.
   */
  const startAmountCheckout = useCallback(
    async (amount: number) => {
      if (pendingAmount !== null) return;

      setPendingAmount(amount);
      setPaymentError(null);

      try {
        const donorName =
          typeof window !== 'undefined'
            ? localStorage.getItem('temple_user') || 'Pilgrim'
            : 'Pilgrim';

        const { url } = await createTributeCheckout({
          amount,
          donorName,
          message: t.tributeCopy,
          locale: language,
          publicIdentity: readPublicIdentityPreference(),
          search: typeof window !== 'undefined' ? window.location.search : null,
          source: 'temple_home',
        });

        trackTributeCheckoutCreated(amount, 'temple_home');
        openSecureCheckout(url);

        // Keep the button in its pending state while the browser or Telegram
        // WebView leaves for Stripe. A slow hand-off can be retried after the
        // timeout without risking a second automatic charge.
        window.setTimeout(() => setPendingAmount(null), 20_000);
      } catch (error) {
        console.error('Temple tribute checkout error:', error);
        setPendingAmount(null);
        setPaymentError(error instanceof Error ? error.message : copy.tribute.errors.checkout);
      }
    },
    [copy.tribute.errors.checkout, language, pendingAmount, t.tributeCopy]
  );

  const clearHeartHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    setSparkStatus((current) => (current === 'holding' ? 'idle' : current));
    setSparkMessage((current) => (current === t.vigils.holding ? '' : current));
  }, [t.vigils.holding]);

  const sendHeartSpark = useCallback(async () => {
    if (!isAuthenticated || sendingRef.current) return;

    if (isOnCooldown) {
      setSparkStatus('cooldown');
      setSparkMessage(cooldownLabel ? t.vigils.cooldown(cooldownLabel) : t.vigils.notReady);
      return;
    }

    sendingRef.current = true;
    setSparkStatus('sending');
    setSparkMessage(t.vigils.sending);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const response = await fetch('/api/vigil/claim', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          id: VIGIL_CANONICAL_HEART_ID,
          show_identity: readPublicIdentityPreference(),
        }),
      });

      const payload = await response.json().catch(() => null);

      if (response.status === 429) {
        // The route returns a technical English message; build the visible one
        // from the localized cooldown copy instead.
        const remainingLabel =
          typeof payload?.remainingMs === 'number'
            ? t.vigils.duration(payload.remainingMs)
            : cooldownLabel;
        const message = remainingLabel ? t.vigils.sparkReturns(remainingLabel) : t.vigils.notReady;

        setSparkStatus('cooldown');
        setSparkMessage(message);
        return;
      }

      if (!response.ok) {
        throw new Error(typeof payload?.error === 'string' ? payload.error : t.vigils.didNotReach);
      }

      // Only a confirmed server response may change the success state or
      // trigger the refreshed statistics/flame. The cooldown starts on the
      // server; mirroring it here prevents a second same-session tap.
      setSparkStatus('sent');
      setSparkMessage(t.vigils.sent);
      setCooldownEndsAt(Date.now() + VIGIL_COOLDOWN_MS);

      await Promise.allSettled([refreshSupporters(), refreshFeed({ force: true })]);
    } catch (error) {
      console.error('Temple heart spark error:', error instanceof Error ? error.message : error);
      setSparkStatus('error');
      setSparkMessage(t.vigils.couldNotSend);
    } finally {
      sendingRef.current = false;
    }
  }, [cooldownLabel, isAuthenticated, isOnCooldown, refreshFeed, refreshSupporters, t.vigils]);

  const startHeartHold = useCallback(() => {
    if (!isAuthenticated || sendingRef.current) return;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }

    setSparkStatus('holding');
    setSparkMessage(t.vigils.holding);

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      lastHoldAtRef.current = Date.now();
      void sendHeartSpark();
    }, 650);
  }, [isAuthenticated, sendHeartSpark, t.vigils.holding]);

  const handleHeartClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      // A guest keeps the existing route into the ritual. A verified visitor
      // lights the shared heart with one tap and stays on the Temple home.
      if (!isAuthenticated) return;

      event.preventDefault();

      // The long-press path already consumed this gesture.
      if (Date.now() - lastHoldAtRef.current < 1200) {
        lastHoldAtRef.current = 0;
        return;
      }

      void sendHeartSpark();
    },
    [isAuthenticated, sendHeartSpark]
  );

  const handleHeartKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLAnchorElement>) => {
      if (!isAuthenticated) return;
      if (event.key !== ' ' && event.key !== 'Enter') return;

      event.preventDefault();

      if (!event.repeat) startHeartHold();
    },
    [isAuthenticated, startHeartHold]
  );

  const handleHeartKeyUp = useCallback(
    (event: React.KeyboardEvent<HTMLAnchorElement>) => {
      if (!isAuthenticated) return;
      if (event.key !== ' ' && event.key !== 'Enter') return;

      event.preventDefault();
      const didHold = Date.now() - lastHoldAtRef.current < 1200;

      clearHeartHold();

      // A hold has already sent the spark. A short Enter or Space sends it
      // now, matching the single-tap mouse/touch gesture. Use the Temple
      // navigation to open the full ritual.
      if (!didHold) {
        void sendHeartSpark();
      }
    },
    [clearHeartHold, isAuthenticated, sendHeartSpark]
  );

  const openHeartProfile = useCallback(async () => {
    if (heartProfileOpeningRef.current) return;

    if (!isAuthenticated) {
      // A Telegram shell without a verified session can retry the existing
      // signed initData exchange. A browser guest keeps the existing login
      // flow and returns to the Temple, where the marker opens the profile.
      if (identity.isTelegram) {
        void identity.refresh({ force: true });
        return;
      }

      const next = `${pathname || '/temple'}?heart=profile`;
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }

    const cachedHref = readCachedHeartProfileHref();
    if (cachedHref) {
      router.push(cachedHref);
      return;
    }

    heartProfileOpeningRef.current = true;
    setHeartProfileOpening(true);

    try {
      let accessToken =
        identity.source === 'telegram' ? identity.getAuthToken() : null;

      if (identity.source === 'supabase') {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        accessToken = session?.access_token ?? null;
      }

      const response = await fetch('/api/temple/profile', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({}),
      });

      const payload = await response.json().catch(() => null);
      const href =
        typeof payload?.href === 'string' ? payload.href.trim() : '';

      if (!response.ok || !href.startsWith('/you/')) {
        throw new Error(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Heart profile is unavailable'
        );
      }

      cacheHeartProfileHref(href);
      router.push(href);
    } catch (error) {
      console.error(
        'Temple heart profile error:',
        error instanceof Error ? error.message : error
      );
    } finally {
      heartProfileOpeningRef.current = false;
      setHeartProfileOpening(false);
    }
  }, [identity, isAuthenticated, pathname, router]);

  useEffect(() => {
    if (heartProfileAutoOpenRef.current || !isAuthenticated) return;

    const marker =
      typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get('heart');

    if (marker !== 'profile') return;

    heartProfileAutoOpenRef.current = true;

    heartProfileAutoOpenTimerRef.current = window.setTimeout(() => {
      heartProfileAutoOpenTimerRef.current = null;
      void openHeartProfile();
    }, 0);
  }, [isAuthenticated, openHeartProfile]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const cachedHref = readCachedHeartProfileHref();
    if (cachedHref) router.prefetch?.(cachedHref);
  }, [isAuthenticated, router]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }

      if (heartProfileAutoOpenTimerRef.current !== null) {
        window.clearTimeout(heartProfileAutoOpenTimerRef.current);
        heartProfileAutoOpenTimerRef.current = null;
      }
    };
  }, []);

  // In Telegram, the native MainButton is the single primary Temple action.
  // It is hidden while an in-page modal/payment surface owns the screen — and
  // while an intercepted ritual route (for example /vigil) is open above the
  // Temple — so the ritual's own Send Spark button can own the native action
  // instead of leaving a stale "ENTER THE VIGIL" label on screen.
  const modalOpen = isChroniclesOpen;
  const templeActionOwnsRoute = templeRouteFromPath(pathname)?.route === 'sanctuary' && !modalOpen;

  useTelegramBottomButton({
    text: t.enterVigil,
    visible: isTelegramApp && templeActionOwnsRoute,
    enabled: hasVigilState,
    onClick: () => {
      hapticImpact('vigil');
      router.push(path('vigil'));
    },
  });

  return (
    <div className={`${styles.stage} temple-screen telegram-viewport-min`} data-temple-theme="dark">
      {/*
       * The supplied stained-glass photographs include a strip of studio wall
       * around the glass. The clip follows the arch of the artwork itself so
       * the figures stay open and unframed and the blue backlight remains
       * visible behind them. The source files are never modified.
       */}
      <svg aria-hidden="true" focusable="false" className={styles.archDefs}>
        <defs>
          <clipPath id="temple-window-arch-left" clipPathUnits="objectBoundingBox">
            <path d="M0.5 0.012 L0.47 0.014 L0.381 0.052 L0.318 0.082 L0.285 0.102 L0.217 0.152 L0.167 0.202 L0.131 0.252 L0.104 0.302 L0.093 0.332 L0.077 0.402 L0.075 0.5 L0.075 0.972 L0.925 0.972 L0.925 0.5 L0.923 0.402 L0.907 0.332 L0.896 0.302 L0.869 0.252 L0.833 0.202 L0.783 0.152 L0.715 0.102 L0.682 0.082 L0.619 0.052 L0.53 0.014 Z" />
          </clipPath>
          <clipPath id="temple-window-arch-right" clipPathUnits="objectBoundingBox">
            <path d="M0.5 0.016 L0.474 0.018 L0.374 0.052 L0.306 0.082 L0.269 0.102 L0.199 0.152 L0.148 0.202 L0.113 0.252 L0.088 0.302 L0.078 0.332 L0.066 0.402 L0.065 0.5 L0.065 0.997 L0.935 0.997 L0.935 0.5 L0.934 0.402 L0.921 0.332 L0.911 0.302 L0.886 0.252 L0.852 0.202 L0.801 0.152 L0.731 0.102 L0.695 0.082 L0.626 0.052 L0.526 0.018 Z" />
          </clipPath>
        </defs>
      </svg>

      {/*
       * The page is the document column now, not a nested scroll pane. The
       * historic test id is kept so existing selectors keep resolving while
       * the layout itself stays a normal page scroll.
       */}
      <div className={styles.page} data-testid="temple-center-scroll">
        <header className={styles.header} data-testid="temple-topbar">
          {!isTelegramApp ? (
            <Link
              href="/heartandangel/world"
              className={styles.navGhost}
              aria-label={copy.nav.backToWorld}
            >
              <span aria-hidden="true">←</span>
              <span>{copy.nav.world}</span>
            </Link>
          ) : (
            <span />
          )}

          {isTelegramApp && tgUser ? (
            <div className={styles.identityBadge}>
              <Send size={12} className="text-emerald-500" aria-hidden="true" />
              <span>@{tgUser.username || tgUser.first_name}</span>
            </div>
          ) : (
            <span className={styles.brandMark}>Heart &amp; Angel</span>
          )}

          <div className={styles.headerTools}>
            <button
              type="button"
              onClick={() => void openHeartProfile()}
              disabled={heartProfileOpening}
              aria-label="Open your Heart Profile"
              title="Heart Profile"
              data-testid="temple-heart-profile"
              className={styles.heartProfileButton}
            >
              <Heart size={16} strokeWidth={1.4} aria-hidden="true" />
            </button>
            <TempleLanguageSwitcher />
            {!isTelegramApp && (
              <div className={styles.soundWrap}>
                <SoundToggle
                  className={styles.soundButton}
                  iconClassName={styles.soundIcon}
                  showTextOnMobile
                />
                <span className={styles.soundTrack} aria-hidden="true">
                  · {homeCopy.soundTrack}
                </span>
              </div>
            )}
          </div>
        </header>

        <main className={styles.main}>
          <section className={styles.hero} aria-label={t.livingHeart}>
            <div className={styles.triptych}>
              <figure
                className={`${styles.window} ${styles.windowLeft}`}
                data-testid="temple-left-rail"
                aria-label={t.angel}
              >
                <div className={`${styles.windowFrame} ${styles.windowFrameLeft}`}>
                  <Image
                    data-testid="temple-left-panel"
                    src={TEMPLE_HOME_ASSETS.left}
                    alt={t.angel}
                    width={896}
                    height={1200}
                    sizes="(min-width: 1024px) 418px, 168px"
                    className={styles.windowImage}
                    priority
                  />
                </div>
                <figcaption className={styles.windowCaption}>
                  {homeCopy.angelCaption}
                </figcaption>
              </figure>

              <div className={styles.altar} data-testid="temple-altar">
                {flameActive && (
                  <div
                    className={styles.ripples}
                    aria-hidden="true"
                    style={{ opacity: 0.3 + heartVisuals.intensity * 0.7 }}
                  >
                    {[0, 1, 2].map((ripple) => (
                      <svg
                        key={ripple}
                        className={styles.ripple}
                        viewBox="0 0 100 100"
                        focusable="false"
                        style={{
                          animationDelay: ripple === 0 ? '0s' : ripple === 1 ? '-2.7s' : '-5.4s',
                        }}
                      >
                        <path d="M50 84C20 62 10 44 10 30C10 16 22 8 34 8C42 8 48 13 50 19C52 13 58 8 66 8C78 8 90 16 90 30C90 44 80 62 50 84Z" />
                      </svg>
                    ))}
                  </div>
                )}

                <RitualLink
                  href={path('vigil')}
                  onClick={(event) => {
                    handleHeartClick(event);
                    hapticImpact('vigil');
                  }}
                  onPointerDown={(event) => {
                    if (typeof event.button === 'number' && event.button !== 0) {
                      return;
                    }
                    lastHoldAtRef.current = 0;
                    startHeartHold();
                  }}
                  onPointerUp={clearHeartHold}
                  onPointerLeave={clearHeartHold}
                  onPointerCancel={clearHeartHold}
                  onKeyDown={handleHeartKeyDown}
                  onKeyUp={handleHeartKeyUp}
                  onContextMenu={(event) => {
                    if (isAuthenticated) event.preventDefault();
                  }}
                  aria-label={`${copy.vigil.title}. ${t.vigils.heartAria({
                    lifetime: lifetimeLabel,
                    supporters: supporterLabel,
                    vigil: vigilLabel,
                    instruction: heartInstruction,
                  })}`}
                  data-testid="temple-heart-link"
                  data-heart-auth={isAuthenticated ? 'authenticated' : 'anonymous'}
                  data-spark-status={sparkStatus}
                  className={styles.heartLink}
                  style={{ '--c': '#ff6b6b' } as React.CSSProperties}
                >
                  <span className={styles.heartStage}>
                    <span
                      aria-hidden="true"
                      className={styles.heartRedGlow}
                      data-testid="temple-heart-glow"
                      style={{
                        opacity: heartGlow.auraOpacity,
                        filter:
                          heartGlow.active && heartGlow.auraBlurPx > 0
                            ? `blur(${heartGlow.auraBlurPx}px)`
                            : undefined,
                      }}
                    />
                    <span
                      className={styles.heartPulse}
                      data-testid="temple-heart-pulse"
                      data-vigil-flame-state={
                        hasVigilState ? (flameActive ? 'lit' : 'extinguished') : 'unknown'
                      }
                      data-vigil-intensity={heartVisuals.intensity.toFixed(4)}
                      data-vigil-aura-opacity={heartGlow.auraOpacity.toFixed(3)}
                      data-vigil-glow-alpha={heartGlow.shadowAlpha.toFixed(3)}
                      data-vigil-glow-blur={heartGlow.shadowBlurPx}
                      data-vigil-glow-spread={heartGlow.shadowSpreadPx}
                      data-vigil-remaining-ms={Math.floor(heartVisuals.remainingMs)}
                      style={
                        {
                          '--vigil-glow-alpha': heartGlow.shadowAlpha.toFixed(3),
                          '--vigil-glow-blur': `${heartGlow.shadowBlurPx}px`,
                          '--vigil-glow-spread': `${heartGlow.shadowSpreadPx}px`,
                        } as React.CSSProperties
                      }
                    >
                      <Image
                        data-testid="temple-heart"
                        src={TEMPLE_HOME_ASSETS.heart}
                        alt={t.heartAlt}
                        width={672}
                        height={672}
                        sizes="(min-width: 1024px) 340px, 230px"
                        className={styles.heartImage}
                        style={{
                          filter: `brightness(${heartVisuals.brightness.toFixed(
                            3
                          )}) saturate(${heartVisuals.saturate.toFixed(
                            3
                          )}) grayscale(${heartVisuals.grayscale.toFixed(3)})`,
                          transform: `scale(${heartVisuals.scale.toFixed(3)})`,
                        }}
                        priority
                      />
                    </span>

                    {/*
                     * The arc is a projection of the authoritative shared
                     * flame, not an independent countdown. `pathLength=1` lets
                     * the server-derived remaining fraction drive the gold
                     * stroke directly, so the arc and the heart's glow agree.
                     */}
                    <svg
                      aria-hidden="true"
                      focusable="false"
                      viewBox="0 0 100 100"
                      className={styles.vigilRing}
                      data-testid="temple-vigil-ring"
                      data-vigil-ring-state={vigilRingState}
                      data-vigil-ring-progress={vigilRing.toFixed(4)}
                      data-vigil-ring-remaining-ms={Math.floor(vigilRemaining)}
                    >
                      <circle className={styles.vigilRingTrack} cx="50" cy="50" r="47" />
                      <circle
                        className={styles.vigilRingArc}
                        cx="50"
                        cy="50"
                        r="47"
                        pathLength={1}
                        strokeDasharray="1 1"
                        strokeDashoffset={1 - vigilRing}
                        transform="rotate(-90 50 50)"
                      />
                    </svg>
                  </span>

                  <span className={styles.heartCaption}>{t.heartCaption}</span>

                  <span className={styles.heartInstruction}>
                    {heartInstruction}
                    <span aria-hidden="true"> →</span>
                  </span>

                  {sparkMessage && (
                    <span
                      data-testid="temple-heart-spark-status"
                      className={styles.vigilProblem}
                      role="status"
                      aria-live="polite"
                    >
                      {sparkMessage}
                    </span>
                  )}

                  {vigilStateProblem && (
                    <span className={styles.vigilProblem} role="status" aria-live="polite">
                      {vigilStateProblem}
                    </span>
                  )}
                </RitualLink>

                <div className={styles.heroCopy}>
                  <p className={styles.eyebrow}>{t.sanctuaryEyebrow}</p>
                  <h1 className={styles.title}>
                    {titleParts.prefix}
                    <span className={styles.titleAccent}>{titleParts.accent}</span>
                  </h1>
                  <p className={styles.lede}>{t.lede}</p>

                  <Link
                    href={path('vigil')}
                    onClick={() => hapticImpact('vigil')}
                    className={styles.primaryCta}
                  >
                    {primaryLabel}
                  </Link>

                  <div className={styles.heroStatus}>
                    <p className={styles.statusLine}>{vigilLabel}</p>
                    <p
                      className={styles.statusLine}
                      data-supporter-count={hasVigilState ? supporterCount : undefined}
                    >
                      {supporterLabel}
                      {lifetimeLabel && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span
                            data-testid="temple-lifetime-total"
                            data-lifetime-total={String(lifetimeTotal)}
                          >
                            {lifetimeLabel}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <figure
                className={`${styles.window} ${styles.windowRight}`}
                data-testid="temple-right-rail"
                aria-label={t.demon}
              >
                <div className={`${styles.windowFrame} ${styles.windowFrameRight}`}>
                  <Image
                    data-testid="temple-right-panel"
                    src={TEMPLE_HOME_ASSETS.right}
                    alt={t.demon}
                    width={896}
                    height={1200}
                    sizes="(min-width: 1024px) 418px, 168px"
                    className={styles.windowImage}
                    priority
                  />
                </div>
                <figcaption className={styles.windowCaption}>
                  {homeCopy.demonCaption}
                </figcaption>
              </figure>
            </div>
          </section>

          <section className={styles.section} aria-label={t.ritualsTitle}>
            <div className={styles.sectionHead}>
              <div>
                <p className={styles.sectionEyebrow}>{t.ritualsTitle}</p>
                <h2 id="rituals-title" className={styles.sectionTitle}>
                  {t.ritualsNote}
                </h2>
              </div>
            </div>

            <div className={styles.ritualGrid}>
              {TEMPLE_RITUAL_LINKS.map((ritual, index) => {
                const routeKey = RITUAL_ROUTE_BY_HREF[ritual.href];
                const href = path(routeKey);
                const meta = RITUAL_META[ritual.href] ?? {
                  key: 'ritual' as const,
                  descriptor: 'Ritual',
                  accent: '#9a7437',
                  atmosphere: '#b39a74',
                  radius: '50% 50% 16px 16px / 34% 34% 16px 16px',
                  icon: Sparkles,
                };
                const label = meta.key === 'ritual' ? ritual.label : t.ritualNames[meta.key];
                const description =
                  meta.key === 'ritual' ? meta.descriptor : homeCopy.ritualDescriptions[meta.key];
                const Icon = meta.icon;

                return (
                  <RitualLink
                    key={ritual.href}
                    href={href}
                    onClick={() => {
                      hapticImpact('ritual-select');
                      void sendTempleAnalyticsEvent({
                        event: 'ritual_nav',
                        ritual: meta.key,
                        path: href,
                      });
                    }}
                    className={styles.ritualCard}
                    data-ritual={meta.key}
                    aria-label={`${label}. ${description}`}
                    style={
                      {
                        '--accent': meta.accent,
                        '--c': meta.accent,
                        '--atmosphere': meta.atmosphere,
                        '--door-radius': meta.radius,
                      } as React.CSSProperties
                    }
                  >
                    <span className={styles.ritualNumeral} aria-hidden="true">
                      {['I', 'II', 'III', 'IV'][index]}
                    </span>
                    <span className={styles.ritualIcon} aria-hidden="true">
                      <Icon size={30} />
                    </span>
                    <span className={styles.ritualName}>{label}</span>
                    <span className={styles.ritualDesc}>{description}</span>
                    <span className={styles.ritualEnter}>
                      {homeCopy.enter} <span aria-hidden="true">→</span>
                    </span>
                  </RitualLink>
                );
              })}
            </div>
          </section>

          <section
            className={`${styles.section} ${styles.candlesSection}`}
            aria-label={t.tributeTitle}
          >
            <div className={styles.sectionHead}>
              <div>
                <p className={styles.sectionEyebrow}>{t.tributeTitle}</p>
                <h2 id="support-title" className={styles.sectionTitle}>
                  {homeCopy.tributeHeading}
                </h2>
                <p className={styles.sectionNote}>{t.tributeCopy}</p>
              </div>
              <a
                href={path('tribute')}
                onClick={() => hapticSelection()}
                className={styles.candleSupport}
                data-testid="support-temple-generic"
              >
                {t.supportTemple} <span aria-hidden="true">→</span>
              </a>
            </div>

            <div className={styles.candleRow} role="group" aria-label={t.supportAmountGroup}>
              {TRIBUTE_PRESETS.map((amount) => (
                <div key={amount} className={styles.candle}>
                  <div className={styles.candleAltar} aria-hidden="true">
                    <span className={styles.candleFlame} />
                    <span className={styles.candleBody} />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      void startAmountCheckout(amount);
                    }}
                    disabled={pendingAmount !== null}
                    className={styles.candleAmount}
                    aria-label={t.supportAmount(amount)}
                    title={t.supportAmountTitle(amount)}
                  >
                    {pendingAmount === amount ? t.opening : `$${amount}`}
                  </button>
                </div>
              ))}
            </div>

            {paymentError && (
              <p className={styles.candleError} role="alert">
                {paymentError}
              </p>
            )}

            <p className={styles.checkoutNote} aria-live="polite">
              {pendingAmount !== null ? t.openingCheckout : t.checkoutNote}
            </p>

            {leftWithoutTrace && (
              <p className={styles.leftWithoutTrace} role="status">
                {t.leftWithoutTrace}
              </p>
            )}
          </section>

          {!isTelegramApp && (
            <p className={styles.telegramLine}>
              {homeCopy.telegramNote}{' '}
              <a
                href="https://t.me/Love_Temple_bot"
                target="_blank"
                rel="noreferrer"
                className={styles.telegramLink}
                data-testid="temple-telegram-bot"
              >
                @Love_Temple_bot <span aria-hidden="true">→</span>
              </a>
            </p>
          )}

          <AddToHomePrompt className={styles.homeHintSection} />

          <section className={styles.section} aria-label={t.tracesTitle}>
            <div className={styles.sectionHead}>
              <div>
                <p className={styles.sectionEyebrow}>{t.tracesTitle}</p>
                <h2 id="traces-title" className={styles.sectionTitle}>
                  {homeCopy.chronicleHeading}
                </h2>
                <p className={styles.sectionNote}>{t.tracesNote(TEMPLE_TRACE_LIMIT)}</p>
              </div>

              <div className={styles.tracesActions}>
                <button
                  type="button"
                  onClick={() => void refreshFeed({ force: true })}
                  className={styles.ghostButton}
                  aria-label={t.refreshAria}
                >
                  {t.refresh}
                </button>
                <button
                  type="button"
                  onClick={() => setIsChroniclesOpen(true)}
                  className={`${styles.ghostButton} ${styles.chroniclesLink}`}
                  aria-label={t.chroniclesAria}
                  data-testid="traces-chronicles"
                >
                  <Activity size={14} aria-hidden="true" />
                  {t.chronicles}
                  <span className={styles.chroniclesArrow} aria-hidden="true">
                    →
                  </span>
                </button>
              </div>
            </div>

            <svg
              className={styles.heartbeat}
              viewBox="0 0 1200 28"
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M0 15H320L338 15L350 5L366 24L382 10L396 15H590L604 15L616 7L630 21L644 15H900L912 15L924 9L936 19L948 15H1200" />
            </svg>

            <div className={styles.tracePanel}>
              {feedError && (
                <p role="status" aria-live="polite" className={styles.traceNotice}>
                  {feedStatus === 'stale' ? t.tracesStale : ''}
                  {t.tracesCatchUp}
                </p>
              )}

              {!loaded ? (
                <p className={styles.traceEmpty}>{t.tracesOpening}</p>
              ) : feedStatus === 'error' && posts.length === 0 ? (
                <p className={styles.traceEmpty}>{t.tracesResting}</p>
              ) : posts.length === 0 ? (
                <p className={styles.traceEmpty}>{t.tracesEmpty}</p>
              ) : (
                <ol className={styles.traceFeed} aria-label={t.latestTraces}>
                  {posts.map((post) => {
                    const IconComponent = post.icon || Radio;
                    const fullText = [
                      post.label,
                      post.content || getTraceAction(post.type, copy),
                      post.author || null,
                    ]
                      .filter(Boolean)
                      .join(' — ');

                    return (
                      <li
                        key={post.id}
                        className={styles.traceItem}
                        title={fullText}
                        aria-label={fullText}
                        style={
                          {
                            '--accent': post.accent,
                          } as React.CSSProperties
                        }
                      >
                        <span className={styles.traceDot} aria-hidden="true" />
                        <span className={styles.traceType}>
                          <IconComponent
                            size={15}
                            aria-hidden="true"
                            className={styles.traceIcon}
                          />
                          {post.label}
                        </span>
                        <span className={styles.traceText}>
                          {post.content || getTraceAction(post.type, copy)}
                          {post.author && (
                            <span className={styles.traceAuthor}> · {post.author}</span>
                          )}
                        </span>
                        <time dateTime={post.createdAt} className={styles.traceTime}>
                          {post.time}
                        </time>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>

          <section className={styles.pierrotBand} aria-labelledby="temple-pierrot-title">
            <p id="temple-pierrot-title" className={styles.pierrotQuestion}>
              {homeCopy.pierrotQuestion}
            </p>

            {pierrot ? (
              <button
                type="button"
                onClick={() => {
                  hapticSelection();
                  pierrot.openConversation();
                }}
                className={styles.pierrotCta}
                data-testid="temple-pierrot-cta"
                aria-haspopup="dialog"
              >
                <span className={styles.pierrotMark} aria-hidden="true" />
                <span>{homeCopy.pierrotCta}</span>
                <span className={styles.pierrotArrow} aria-hidden="true">
                  →
                </span>
              </button>
            ) : (
              <Link href="/question" className={styles.pierrotCta} data-testid="temple-pierrot-cta">
                <span className={styles.pierrotMark} aria-hidden="true" />
                <span>{homeCopy.pierrotCta}</span>
                <span className={styles.pierrotArrow} aria-hidden="true">
                  →
                </span>
              </Link>
            )}
          </section>

          <footer className={styles.footer}>
            <p className={styles.footerMark}>{t.footerMark}</p>
            <p className={styles.footerNote}>{homeCopy.footerNote}</p>
          </footer>
        </main>
      </div>

      <ModalPortal>
        <AnimatePresence>
          {isChroniclesOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeChronicles}
              role="presentation"
              className={styles.modalOverlay}
            >
              <motion.div
                ref={chroniclesDialogRef}
                initial={{ scale: 0.97, y: 8 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.97, y: 8 }}
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="temple-chronicles-title"
                tabIndex={-1}
                className={styles.modalPanel}
              >
                <div className={styles.modalHead}>
                  <div>
                    <h3 id="temple-chronicles-title" className={styles.modalTitle}>
                      {copy.chronicles.title}
                    </h3>
                    <p className={styles.supportStatus} style={{ textAlign: 'left' }}>
                      {copy.chronicles.subtitle}
                    </p>
                  </div>

                  <button
                    ref={chroniclesCloseRef}
                    type="button"
                    onClick={closeChronicles}
                    aria-label={copy.chronicles.close}
                    className={styles.modalClose}
                    style={{ position: 'static' }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                <TempleChronicles initialAggregates={templeFeed?.stats ?? null} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
