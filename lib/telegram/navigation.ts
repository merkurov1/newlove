/**
 * The Telegram Mini App navigation model.
 *
 * One route-aware system serves both products:
 *
 * - Temple / Heart & Angel keeps the sanctuary map: World, the Temple home and
 *   the four canonical rituals.
 * - Flow keeps the editorial index: the stream and its issues archive.
 *
 * The destinations below are canonical first-party routes. Temple rituals are
 * imported from the shared ritual menu so the Telegram sheet, the Temple home
 * and the ritual pages can never drift apart.
 */

import { TEMPLE_RITUAL_LINKS } from '@/lib/temple/ritualMenu';
import {
  DEFAULT_LANGUAGE,
  languageFromPathname,
  localizedRoute,
  type Language,
} from '@/lib/i18n/config';
import { getTempleCopy, type TempleLanguage } from '@/lib/i18n/temple';

/** The Temple navigation only has real RU and DE variants. */
function templeNavigationLanguage(pathname: string): TempleLanguage {
  const language = languageFromPathname(pathname);
  return language === 'ru' || language === 'de' ? language : 'en';
}

export const TELEGRAM_NAV_WORLD_HREF = '/heartandangel/world';
export const TELEGRAM_NAV_TEMPLE_HREF = '/temple';
export const TELEGRAM_NAV_FLOW_HREF = '/flow';
export const TELEGRAM_NAV_FLOW_ISSUES_HREF = '/flow-issues';

export type TelegramNavigationContext = 'flow' | 'temple';

export type TelegramNavigationIcon =
  | 'world'
  | 'temple'
  | 'calm'
  | 'release'
  | 'absolution'
  | 'cast'
  | 'flow'
  | 'issues';

export type TelegramNavigationLink = {
  href: string;
  label: string;
  description: string;
  icon: TelegramNavigationIcon;
  /**
   * Extra canonical aliases for the same destination. `/en/flow-issues` is an
   * interface variant of the Russian archive, not a second page.
   */
  match?: readonly string[];
};

export type TelegramNavigationGroup = {
  id: string;
  label: string;
  links: readonly TelegramNavigationLink[];
};

export type TelegramNavigationModel = {
  context: TelegramNavigationContext;
  /** Short word used inside the compact trigger. */
  triggerLabel: string;
  triggerAriaLabel: string;
  eyebrow: string;
  title: string;
  note: string;
  groups: readonly TelegramNavigationGroup[];
  crossSpace?: TelegramNavigationLink;
  /** Resolved canonical href of the current destination, if any. */
  activeHref: string | null;
};

type NavigationDefinition = Omit<TelegramNavigationModel, 'activeHref'>;

const RITUAL_COPY: Record<string, { description: string; icon: TelegramNavigationIcon }> = {
  '/heartandangel/calm': {
    description: 'Stillness · Breathe',
    icon: 'calm',
  },
  '/heartandangel/letitgo': {
    description: 'Release · Ash',
    icon: 'release',
  },
  '/absolution': {
    description: 'Confession · Mercy',
    icon: 'absolution',
  },
  '/cast': {
    description: 'The question · Fate',
    icon: 'cast',
  },
};

const RITUAL_LINKS: TelegramNavigationLink[] = TEMPLE_RITUAL_LINKS.map((ritual) => ({
  href: ritual.href,
  label: ritual.label,
  description: RITUAL_COPY[ritual.href]?.description ?? 'Ritual',
  icon: RITUAL_COPY[ritual.href]?.icon ?? 'temple',
}));

const WORLD_LINK: TelegramNavigationLink = {
  href: TELEGRAM_NAV_WORLD_HREF,
  label: 'World',
  description: 'The living landscape',
  icon: 'world',
};

const TEMPLE_LINK: TelegramNavigationLink = {
  href: TELEGRAM_NAV_TEMPLE_HREF,
  label: 'Temple',
  description: 'The sanctuary',
  icon: 'temple',
};

const FLOW_LINK: TelegramNavigationLink = {
  href: TELEGRAM_NAV_FLOW_HREF,
  label: 'Flow',
  description: 'Stream of thoughts & media',
  icon: 'flow',
};

const FLOW_ISSUES_LINK: TelegramNavigationLink = {
  href: TELEGRAM_NAV_FLOW_ISSUES_HREF,
  label: 'Flow Issues',
  description: 'Editorial issues archive',
  icon: 'issues',
  match: ['/en/flow-issues'],
};

const TEMPLE_NAVIGATION: NavigationDefinition = {
  context: 'temple',
  triggerLabel: 'Temple',
  triggerAriaLabel: 'Open Temple navigation',
  eyebrow: 'Heart & Angel',
  title: 'Temple',
  note: 'The sanctuary, its rituals, and the World.',
  groups: [
    {
      id: 'place',
      label: 'Place',
      links: [WORLD_LINK, TEMPLE_LINK],
    },
    {
      id: 'rituals',
      label: 'Rituals',
      links: RITUAL_LINKS,
    },
  ],
};

const FLOW_NAVIGATION: NavigationDefinition = {
  context: 'flow',
  triggerLabel: 'Flow',
  triggerAriaLabel: 'Open Flow navigation',
  eyebrow: 'Index',
  title: 'Flow',
  note: 'The stream and its editorial issues.',
  groups: [
    {
      id: 'index',
      label: 'Index',
      links: [FLOW_LINK, FLOW_ISSUES_LINK],
    },
  ],
  crossSpace: {
    href: TELEGRAM_NAV_TEMPLE_HREF,
    label: 'Temple',
    description: 'Visit the sanctuary',
    icon: 'temple',
  },
};

const FLOW_ROUTE_PREFIXES = ['/flow', '/flow-issues', '/en/flow-issues'] as const;

export function normalizeTelegramNavigationPath(pathname: string): string {
  return pathname.replace(/\/$/, '') || '/';
}

function isRouteOrChild(pathname: string, route: string): boolean {
  const current = normalizeTelegramNavigationPath(pathname);
  const target = normalizeTelegramNavigationPath(route);

  return current === target || current.startsWith(`${target}/`);
}

/**
 * Flow owns its editorial surfaces. `/flow-issues` and its English interface
 * variant are part of the same product even though they do not live under
 * `/flow/`.
 */
export function isTelegramFlowRoute(pathname: string): boolean {
  const current = normalizeTelegramNavigationPath(pathname);

  return FLOW_ROUTE_PREFIXES.some(
    (prefix) => current === prefix || current.startsWith(`${prefix}/`)
  );
}

export function isTelegramTempleRoute(pathname: string): boolean {
  const language = templeNavigationLanguage(pathname);
  const current = normalizeTelegramNavigationPath(
    language === 'en'
      ? pathname
      : pathname.replace(new RegExp(`^/${language}(?=/|$)`), '') || '/'
  );

  return ['/temple', '/vigil', '/cast', '/absolution', '/tribute', '/heartandangel'].some(
    (route) => current === route || current.startsWith(`${route}/`)
  );
}

/**
 * Resolve the predictable "up" destination for a nested first-party route.
 *
 * Telegram's native BackButton is the primary navigation control inside the
 * Mini App. On a cold deep-link launch there is no in-app history to go back
 * to, so a Flow publication must return to the Flow index instead of closing
 * the Mini App or falling through to the Lobby.
 */
export function resolveTelegramSectionHome(pathname: string): string | null {
  const current = normalizeTelegramNavigationPath(pathname);

  if (current === '/flow-issues' || current === '/en/flow-issues') return null;

  if (isRouteOrChild(current, '/en/flow-issues')) return '/en/flow-issues';

  if (isRouteOrChild(current, '/flow-issues')) return '/flow-issues';

  if (current !== '/flow' && isRouteOrChild(current, '/flow')) return '/flow';

  return null;
}

/**
 * Minimal in-app route stack for the native BackButton.
 *
 * `window.history.length` is not a reliable signal: Telegram WebViews can start
 * with a blank entry, server redirects can add one, and `router.replace` keeps
 * the same length. This stack records only client-side route transitions the
 * Mini App actually made, so Back can distinguish "return to the previous Flow
 * screen" from "there is nowhere to go; close the Mini App".
 */
export function pushTelegramNavigationRoute(
  stack: readonly string[],
  nextPathname: string
): string[] {
  const next = normalizeTelegramNavigationPath(nextPathname);

  if (stack.length === 0) return [next];

  const current = stack[stack.length - 1];

  if (current === next) return [...stack];

  const existing = stack.lastIndexOf(next);

  // A browser Back/Forward landed on a route that is already in the stack.
  if (existing >= 0) return stack.slice(0, existing + 1);

  return [...stack, next];
}

/** A `router.replace` must not create a second entry for the same route. */
export function replaceTelegramNavigationRoute(
  stack: readonly string[],
  nextPathname: string
): string[] {
  const next = normalizeTelegramNavigationPath(nextPathname);

  if (stack.length === 0) return [next];

  const existing = stack.lastIndexOf(next);

  if (existing >= 0) return stack.slice(0, existing + 1);

  return [...stack.slice(0, -1), next];
}

export function resolveTelegramNavigationContext(pathname: string): TelegramNavigationContext {
  return isTelegramFlowRoute(pathname) ? 'flow' : 'temple';
}

function matchesLink(
  pathname: string,
  link: TelegramNavigationLink,
  language: Language
): boolean {
  return [link.href, ...(link.match ?? [])].some(
    (route) =>
      isRouteOrChild(pathname, route) ||
      isRouteOrChild(pathname, localizedRoute(route, language))
  );
}

export function findActiveTelegramNavigationHref(
  pathname: string,
  definition: NavigationDefinition
): string | null {
  const language = templeNavigationLanguage(pathname);

  for (const group of definition.groups) {
    for (const link of group.links) {
      if (matchesLink(pathname, link, language)) return link.href;
    }
  }

  return null;
}

function localizeTempleLink(
  link: TelegramNavigationLink,
  language: TempleLanguage
): TelegramNavigationLink {
  if (language === 'en') return link;

  const copy = getTempleCopy(language);
  const ritual = copy.rituals[link.href as keyof typeof copy.rituals];

  if (ritual) {
    return {
      ...link,
      href: localizedRoute(link.href, language),
      label: ritual.label,
      description: ritual.descriptor,
    };
  }

  if (link.href === '/temple') {
    return {
      ...link,
      href: localizedRoute(link.href, language),
      label: copy.common.temple,
      description: copy.telegramNav.templeDescription,
    };
  }

  if (link.href === '/heartandangel/world') {
    // World has no localized page yet: keep the working English route and
    // localize only the label, instead of advertising a URL that 404s.
    return {
      ...link,
      label: copy.common.world,
      description: copy.telegramNav.worldDescription,
    };
  }

  return link;
}

export function resolveTelegramNavigation(pathname: string): TelegramNavigationModel {
  const context = resolveTelegramNavigationContext(pathname);
  const language = templeNavigationLanguage(pathname);
  const definition = context === 'flow' ? FLOW_NAVIGATION : TEMPLE_NAVIGATION;
  const canonicalActive = findActiveTelegramNavigationHref(pathname, definition);

  if (language === DEFAULT_LANGUAGE) {
    return {
      ...definition,
      activeHref: canonicalActive,
    };
  }

  const copy = getTempleCopy(language);
  const groups = definition.groups.map((group) => ({
    ...group,
    label:
      context === 'temple'
        ? group.id === 'place'
          ? copy.telegramNav.place
          : copy.telegramNav.rituals
        : group.label,
    links:
      context === 'temple'
        ? group.links.map((link) => localizeTempleLink(link, language))
        : group.links,
  }));

  return {
    ...definition,
    triggerLabel:
      context === 'temple' ? copy.telegramNav.title : definition.triggerLabel,
    triggerAriaLabel:
      context === 'temple' ? copy.telegramNav.open : definition.triggerAriaLabel,
    eyebrow: context === 'temple' ? copy.common.heartAndAngel : definition.eyebrow,
    title: context === 'temple' ? copy.telegramNav.title : definition.title,
    note: context === 'temple' ? copy.telegramNav.note : definition.note,
    groups,
    activeHref:
      canonicalActive && context === 'temple'
        ? localizedRoute(canonicalActive, language)
        : canonicalActive,
  };
}
