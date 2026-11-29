/**
 * Preserve the Telegram launch context across a deliberate full-document
 * navigation.
 *
 * The Temple language switcher must be a real anchor: a client-side `Link`
 * can be intercepted by the ritual modal slots, which leaves the wrong
 * `<html lang>` and stacks two layouts. A real document load, however, does
 * not keep the URL fragment Telegram used to hand `initData` to the SDK.
 *
 * This module keeps the signed launch payload (and any ordinary query string)
 * on the target URL while dropping the entry-only `startapp` keys. Replaying
 * `startapp` after an in-app language change would route the visitor back to
 * the English entry page and undo the choice.
 */

import { templeRouteFromPath } from '@/lib/i18n/config';
import { TELEGRAM_LAUNCH_KEYS, isTelegramLaunchLocation } from './sdkBootstrap';
import { getTelegramWebApp, type TelegramWebApp } from './webApp';

/** Entry-only keys. They select a route once and must not be replayed. */
export const TELEGRAM_START_PARAM_KEYS = [
  'startapp',
  'tgWebAppStartParam',
] as const;

/** One-shot marker: the next document load is a language choice, not a launch. */
export const LANGUAGE_SWITCH_NAVIGATION_KEY =
  'merkurov.temple-language-switch';

type MutableStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type LaunchWebApp = Pick<
  TelegramWebApp,
  'initData' | 'version' | 'platform'
> | null;

const LAUNCH_HASH_KEYS = TELEGRAM_LAUNCH_KEYS.filter(
  (key) =>
    key !== 'tgWebAppStartParam' &&
    key !== 'tgWebAppThemeParams'
) as readonly string[];

function readTelegramWebApp(): LaunchWebApp {
  return getTelegramWebApp();
}

function browserStorage(): MutableStorage | null {
  if (typeof window === 'undefined') return null;

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function browserHref(): string {
  return typeof window === 'undefined' ? '' : window.location.href;
}

/**
 * True when the current page is really running inside Telegram. A signed
 * `initData` string or any Telegram launch marker counts; untyped query data
 * alone does not.
 */
export function hasTelegramLaunchContext(
  webApp: LaunchWebApp = readTelegramWebApp(),
  href: string = browserHref()
): boolean {
  if (typeof webApp?.initData === 'string' && webApp.initData.length > 0) {
    return true;
  }

  return href ? isTelegramLaunchLocation(href) : false;
}

/**
 * The query/hash suffix that carries the current context to a sibling URL.
 *
 * - ordinary query parameters survive for both browser and Telegram visitors;
 * - `startapp` / `tgWebAppStartParam` are dropped because they are entry
 *   routing instructions, not page state;
 * - Telegram's launch fragment is copied, or reconstructed from the live SDK
 *   when a previous soft navigation already removed it from `location.href`.
 */
export function buildTempleLanguageContextSuffix(
  href: string,
  webApp: LaunchWebApp = readTelegramWebApp()
): string {
  let url: URL;

  try {
    url = new URL(href || 'https://www.merkurov.love', 'https://www.merkurov.love');
  } catch {
    return '';
  }

  const search = new URLSearchParams(url.search);
  const hash = new URLSearchParams(
    url.hash.startsWith('#') ? url.hash.slice(1) : url.hash
  );

  for (const key of TELEGRAM_START_PARAM_KEYS) {
    search.delete(key);
    hash.delete(key);
  }

  const launchInSearch = TELEGRAM_LAUNCH_KEYS.some((key) => search.has(key));

  if (!launchInSearch) {
    for (const key of LAUNCH_HASH_KEYS) {
      if (hash.has(key)) continue;

      const value =
        key === 'tgWebAppData'
          ? webApp?.initData
          : key === 'tgWebAppVersion'
            ? webApp?.version
            : key === 'tgWebAppPlatform'
              ? webApp?.platform
              : undefined;

      if (typeof value === 'string' && value.length > 0) {
        hash.set(key, value);
      }
    }
  }

  const query = search.toString();
  const fragment = hash.toString();

  return `${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
}

/**
 * Remember that the next load is an in-app language choice. Only Telegram
 * loads need the marker, so browsers keep an untouched session storage.
 */
export function markLanguageSwitchNavigation(
  targetPath: string,
  storage: MutableStorage | null = browserStorage(),
  webApp: LaunchWebApp = readTelegramWebApp(),
  href: string = browserHref()
): void {
  if (!storage || !targetPath) return;
  if (!hasTelegramLaunchContext(webApp, href)) return;

  try {
    storage.setItem(LANGUAGE_SWITCH_NAVIGATION_KEY, targetPath);
  } catch {
    // A blocked sessionStorage must never break the navigation.
  }
}

/**
 * Consume the marker once. It only applies when the document that actually
 * loaded is the language target the visitor chose.
 */
export function consumeLanguageSwitchNavigation(
  pathname: string,
  storage: MutableStorage | null = browserStorage()
): boolean {
  if (!storage) return false;

  try {
    const target = storage.getItem(LANGUAGE_SWITCH_NAVIGATION_KEY);

    if (!target) return false;

    storage.removeItem(LANGUAGE_SWITCH_NAVIGATION_KEY);

    return target === pathname;
  } catch {
    return false;
  }
}

/**
 * A launch deep link must not pull a visitor out of the same Temple ritual they
 * are already reading in another language. Example: `startapp=temple` opens
 * `/temple`, the visitor switches to `/de/temple`, and the next start-param
 * pass must leave the German Sanctuary alone.
 */
export function isSameTempleSection(
  currentPath: string,
  targetPath: string
): boolean {
  const current = templeRouteFromPath(currentPath);
  const target = templeRouteFromPath(targetPath);

  return Boolean(current && target && current.route === target.route);
}
