'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { registerTelegramBackHandler } from '@/lib/telegram/backHandler';
import { logTempleEvent } from '@/lib/templeLogger';
import { useModalReveal } from '@/lib/temple/useModalReveal';
import {
  markLeftWithoutTrace,
  shouldRecordRitualTrace,
  visitDurationMinutes,
} from '@/lib/temple/visitTrace';
import { TEMPLE_RITUAL_LINKS } from '@/lib/temple/ritualMenu';
import {
  RITUAL_TIMER_EVENT,
  getRitualTimerLabel,
} from './useRitualModalTimer';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import { templeRouteFromPath } from '@/lib/i18n/config';

const MODAL_ACCENTS: Record<string, string> = {
  '/heartandangel/calm': '#5d7f9b',
  '/heartandangel/letitgo': '#9b6761',
  '/absolution': '#67836b',
  '/cast': '#796fa0',
  '/vigil': '#c8202b',
  '/tribute': '#9a7437',
};

export default function RitualModal({
  title,
  canonicalPath,
  scene = false,
  children,
}: {
  title: string;
  canonicalPath: string;
  /**
   * Immersive rituals (Keep Calm, Let It Go) draw a single scene. They must
   * fill the space between this shell's header and ritual dock instead of
   * asking for the viewport size, and must never make the content scroll.
   */
  scene?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { copy, path } = useTempleLocale();
  const goBack = router.back;
  const isActiveRoute = pathname === canonicalPath;
  const dialogRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const startedAtRef = useRef<number>(0);
  const finalizedRef = useRef(false);
  const [timerLabel, setTimerLabel] = useState<string | null>(null);

  const finalizeVisit = useCallback(() => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;

    const endedAt = Date.now();
    const duration = endedAt - startedAtRef.current;

    if (!shouldRecordRitualTrace(startedAtRef.current, endedAt)) {
      markLeftWithoutTrace();
      return;
    }

    // A visit long enough to matter becomes a trace. This uses the existing
    // MODAL_OPEN event type; no new database event or schema change is needed.
    void logTempleEvent({
      event_type: 'MODAL_OPEN',
      message: `Visited ${title} for ${visitDurationMinutes(
        startedAtRef.current,
        endedAt
      )} min (${Math.round(duration / 1000)}s).`,
    });
  }, [title]);

  const close = useCallback(() => {
    finalizeVisit();
    goBack();
  }, [finalizeVisit, goBack]);

  const { open: revealOpen, close: closeWithReveal } = useModalReveal({
    path: canonicalPath,
    overlayRef,
    accent: MODAL_ACCENTS[canonicalPath],
    onClosed: close,
  });

  useEffect(() => {
    if (!revealOpen || !isActiveRoute) return;

    closeButtonRef.current?.focus();
  }, [isActiveRoute, revealOpen]);

  useEffect(() => {
    // Parallel-route slots can keep their last intercepted page mounted while
    // the URL moves on. A ritual must never remain as an overlay above an
    // unrelated route (for example /login), or the destination looks inert.
    if (!isActiveRoute) return;

    startedAtRef.current = Date.now();
    finalizedRef.current = false;
    returnFocusRef.current = document.activeElement as HTMLElement | null;

    document.body.classList.add('ritual-modal-open');

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeWithReveal();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const dialog = dialogRef.current;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
        )
      );

      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleTimer = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail;
      setTimerLabel(typeof detail === 'string' && detail ? detail : null);
    };

    document.addEventListener('keydown', handleKey);
    window.addEventListener(RITUAL_TIMER_EVENT, handleTimer);

    // The child ritual published its first label before this effect ran.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTimerLabel(getRitualTimerLabel());

    const unregisterBack = registerTelegramBackHandler(() => {
      closeWithReveal();
      return true;
    });

    return () => {
      finalizeVisit();
      document.body.classList.remove('ritual-modal-open');
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener(RITUAL_TIMER_EVENT, handleTimer);
      unregisterBack();
      returnFocusRef.current?.focus?.();
    };
  }, [closeWithReveal, finalizeVisit, isActiveRoute]);

  if (!isActiveRoute) return null;

  return (
    <div
      ref={overlayRef}
      className={`temple-modal${revealOpen ? ' on' : ''}`}
      role="presentation"
      data-testid="temple-modal"
      data-state={revealOpen ? 'open' : 'closed'}
    >
      <div
        ref={dialogRef}
        className="temple-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} ${copy.nav.ritualSuffix}`}
        tabIndex={-1}
      >
        <header className="temple-modal__header">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeWithReveal}
          >
            {copy.ritualModal.backToTemple}
          </button>
          <strong>{title}</strong>
          {timerLabel && (
            <span
              className="temple-modal__timer font-mono text-[10px] uppercase tracking-[.14em] text-amber-200/80"
              role="timer"
            >
              {timerLabel}
            </span>
          )}
          <Link href={canonicalPath} replace>
            {copy.ritualModal.fullPage}
          </Link>
        </header>

        <div
          className={`temple-modal__content${
            scene ? ' temple-modal__content--scene' : ''
          }`}
          data-ritual-scene={scene ? 'immersive' : 'scroll'}
        >
          {children}
        </div>

        <nav className="temple-modal__dock" aria-label={copy.nav.switchRitual}>
          {TEMPLE_RITUAL_LINKS.map(({ label, href }) => {
            const route = templeRouteFromPath(href)?.route;
            const localizedHref = route ? path(route) : href;
            const key = route ?? href;
            const localizedLabel =
              route === 'calm'
                ? copy.sanctuary.ritualNames.calm
                : route === 'letitgo'
                  ? copy.sanctuary.ritualNames.letitgo
                  : route === 'absolution'
                    ? copy.sanctuary.ritualNames.absolution
                    : route === 'cast'
                      ? copy.sanctuary.ritualNames.cast
                      : label;

            return (
              <Link
                key={key}
                href={localizedHref}
                replace
                aria-current={localizedHref === canonicalPath ? 'page' : undefined}
              >
                {localizedLabel}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
