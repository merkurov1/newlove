/**
 * Telegram Mini App fullscreen policy.
 *
 * Fullscreen is an optional Bot API 8.0 capability. Telegram clients differ by
 * platform and app version, so this module:
 *
 * - detects the method at runtime instead of assuming a version implies it;
 * - asks at most once per WebApp instance (navigation and re-renders must never
 *   create a request loop, flicker or layout jumps);
 * - falls back to `expand()` when the client has no fullscreen API or rejects
 *   the request; and
 * - exposes which surfaces should be immersive without touching the ordinary
 *   web layout.
 *
 * The actual event wiring lives in `lifecycle.ts`; this file only owns the
 * one-shot request/exit state.
 */

import { isTelegramFlowRoute, isTelegramTempleRoute } from './navigation';
import type { TelegramWebApp } from './webApp';

export type TelegramFullscreenStatus =
  | 'already-fullscreen'
  | 'requested'
  | 'unsupported'
  | 'failed'
  | 'exited'
  | 'not-telegram';

export type TelegramFullscreenResult = {
  status: TelegramFullscreenStatus;
  /** True only when this call actually invoked `requestFullscreen`. */
  requested: boolean;
  /** True when this call used `expand()` as the fallback. */
  expanded: boolean;
};

type FullscreenAttempt = {
  attempted: boolean;
  unsupported: boolean;
  failed: boolean;
};

const attempts = new WeakMap<TelegramWebApp, FullscreenAttempt>();

function attemptFor(webApp: TelegramWebApp): FullscreenAttempt {
  const existing = attempts.get(webApp);

  if (existing) return existing;

  const next: FullscreenAttempt = {
    attempted: false,
    unsupported: false,
    failed: false,
  };

  attempts.set(webApp, next);

  return next;
}

function callExpand(webApp: TelegramWebApp): boolean {
  if (typeof webApp.expand !== 'function') return false;

  try {
    webApp.expand.call(webApp);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sanctuary, its rituals, the World and Flow are all one immersive Mini App.
 * Ordinary pages (journal, portfolio, the public web) keep the regular browser
 * layout.
 */
export function isTelegramFullscreenRoute(pathname: string): boolean {
  return isTelegramFlowRoute(pathname) || isTelegramTempleRoute(pathname);
}

/**
 * Enter fullscreen once. Repeated calls on the same WebApp (route changes,
 * strict-mode remounts, resize events) are deliberate no-ops.
 */
export function enterTelegramFullscreen(
  webApp: TelegramWebApp | null | undefined
): TelegramFullscreenResult {
  if (!webApp) {
    return { status: 'not-telegram', requested: false, expanded: false };
  }

  const attempt = attemptFor(webApp);

  if (webApp.isFullscreen === true) {
    // Launched fullscreen, or the user already granted it: remember that so a
    // later route change cannot ask again after the user taps Telegram's own
    // close control.
    attempt.attempted = true;
    return { status: 'already-fullscreen', requested: false, expanded: false };
  }

  if (attempt.attempted) {
    return {
      status: attempt.unsupported ? 'unsupported' : attempt.failed ? 'failed' : 'requested',
      requested: false,
      expanded: false,
    };
  }

  // A client without the method is not broken: Telegram still supports the
  // expanded sheet, which is the tallest viewport it can offer.
  if (typeof webApp.requestFullscreen !== 'function') {
    attempt.attempted = true;
    attempt.unsupported = true;

    return {
      status: 'unsupported',
      requested: false,
      expanded: callExpand(webApp),
    };
  }

  attempt.attempted = true;

  try {
    // Keep the SDK receiver: some Telegram WebView builds bind state to it.
    webApp.requestFullscreen.call(webApp);

    return { status: 'requested', requested: true, expanded: false };
  } catch {
    attempt.failed = true;

    return {
      status: 'failed',
      requested: false,
      expanded: callExpand(webApp),
    };
  }
}

/**
 * Leave fullscreen when a route deliberately leaves the immersive surfaces.
 * This is not called for user-tapped Telegram chrome, so it cannot fight the
 * client's own close control.
 */
export function exitTelegramFullscreen(
  webApp: TelegramWebApp | null | undefined
): TelegramFullscreenResult {
  if (!webApp) {
    return { status: 'not-telegram', requested: false, expanded: false };
  }

  if (webApp.isFullscreen !== true || typeof webApp.exitFullscreen !== 'function') {
    return { status: 'exited', requested: false, expanded: false };
  }

  try {
    webApp.exitFullscreen.call(webApp);
  } catch {
    /* Fullscreen is optional; never break navigation. */
  }

  return { status: 'exited', requested: false, expanded: false };
}

/** Test-only reset; production state is scoped to the WebApp object. */
export function __resetTelegramFullscreenForTests(webApp: TelegramWebApp) {
  attempts.delete(webApp);
}
