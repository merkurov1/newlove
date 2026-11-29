/**
 * Telegram native chrome palette.
 *
 * Sanctuary home is the night chapel, so its native header, background and
 * bottom bar must match the dark canvas. The rest of the Temple family keeps
 * the daylight chrome used by its own routes.
 */

import { normalizeRoute } from '@/lib/temple/routes';

export const TEMPLE_LIGHT_CHROME = {
  header: '#f6f1e8',
  background: '#f6f1e8',
  bottomBar: '#efe7da',
} as const;

export const TEMPLE_NIGHT_CHROME = {
  header: '#080817',
  background: '#080817',
  bottomBar: '#080817',
} as const;

export const DEFAULT_DARK_CHROME = {
  header: '#141210',
  background: '#141210',
  bottomBar: '#141210',
} as const;

/** Every real Sanctuary home URL; child routes own their daylight chrome. */
const SANCTUARY_HOME_ROUTES = new Set(['/temple']);

export type TelegramChrome = {
  header: string;
  background: string;
  bottomBar: string;
};

function normalize(pathname: string) {
  return normalizeRoute(pathname);
}

export function isTempleFamilyRoute(pathname: string): boolean {
  const path = normalize(pathname);

  if (path === '/flow' || path.startsWith('/flow/')) return true;

  return [
    '/temple',
    '/vigil',
    '/cast',
    '/absolution',
    '/tribute',
    '/heartandangel',
  ].some((route) => path === route || path.startsWith(`${route}/`));
}

export function resolveTelegramChrome(pathname: string): {
  tone: 'temple' | 'default';
  colors: TelegramChrome;
} {
  const path = normalize(pathname);

  if (SANCTUARY_HOME_ROUTES.has(path)) {
    return { tone: 'temple', colors: TEMPLE_NIGHT_CHROME };
  }

  return isTempleFamilyRoute(pathname)
    ? { tone: 'temple', colors: TEMPLE_LIGHT_CHROME }
    : { tone: 'default', colors: DEFAULT_DARK_CHROME };
}
