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
import { normalizeRoute } from '@/lib/temple/routes';
import {
  localizedTemplePath,
  templeRouteFromPath,
  type TempleLanguage,
} from '@/lib/i18n/config';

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
  /** Optional localized name for the sheet <nav>; legacy sheets derive it. */
  navigationAriaLabel?: string;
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
    description: 'Confession · Lightness',
    icon: 'absolution',
  },
  '/cast': {
    description: 'A question · Fate',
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
  description: 'The Sanctuary',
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
  note: 'The Sanctuary, its rituals, and the World.',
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

type LocalizedTempleNavCopy = {
  triggerAriaLabel: string;
  navigationAriaLabel: string;
  note: string;
  place: string;
  rituals: string;
  worldLabel: string;
  worldDescription: string;
  templeLabel: string;
  templeDescription: string;
  ritualsById: Record<
    'calm' | 'letitgo' | 'absolution' | 'cast',
    { label: string; description: string }
  >;
};

/**
 * Only FR and ES are localized here. EN/RU/DE keep the existing authored
 * sheets so this change cannot rewrite strings that were already shipped.
 */
const LOCALIZED_TEMPLE_NAV_COPY: Partial<
  Record<TempleLanguage, LocalizedTempleNavCopy>
> = {
  fr: {
    triggerAriaLabel: 'Ouvrir la navigation du Temple',
    navigationAriaLabel: 'Navigation du Temple',
    note: 'Le Sanctuaire, ses rituels et le Monde.',
    place: 'Lieu',
    rituals: 'Rituels',
    worldLabel: 'Monde',
    worldDescription: 'Le paysage vivant',
    templeLabel: 'Temple',
    templeDescription: 'Le Sanctuaire',
    ritualsById: {
      calm: { label: 'Calme', description: 'Immobilité · Respirer' },
      letitgo: { label: 'Lâcher prise', description: 'Lâcher · Cendre' },
      absolution: { label: 'Absolution', description: 'Confession · Légèreté' },
      cast: { label: 'Le Tirage', description: 'Une question · Destin' },
    },
  },
  es: {
    triggerAriaLabel: 'Abrir la navegación del Templo',
    navigationAriaLabel: 'Navegación del Templo',
    note: 'El Santuario, sus rituales y el Mundo.',
    place: 'Lugar',
    rituals: 'Rituales',
    worldLabel: 'Mundo',
    worldDescription: 'El paisaje vivo',
    templeLabel: 'Templo',
    templeDescription: 'El Santuario',
    ritualsById: {
      calm: { label: 'Calma', description: 'Quietud · Respirar' },
      letitgo: { label: 'Soltar', description: 'Soltar · Ceniza' },
      absolution: { label: 'Absolución', description: 'Confesión · Ligereza' },
      cast: { label: 'La Tirada', description: 'Una pregunta · Destino' },
    },
  },
};

const RITUAL_KEY_BY_HREF: Record<string, keyof LocalizedTempleNavCopy['ritualsById']> = {
  '/heartandangel/calm': 'calm',
  '/heartandangel/letitgo': 'letitgo',
  '/absolution': 'absolution',
  '/cast': 'cast',
};

function localizedTempleNavigation(
  language: TempleLanguage,
  copy: LocalizedTempleNavCopy
): NavigationDefinition {
  const worldLink: TelegramNavigationLink = {
    ...WORLD_LINK,
    label: copy.worldLabel,
    description: copy.worldDescription,
  };

  const templeLink: TelegramNavigationLink = {
    ...TEMPLE_LINK,
    href: localizedTemplePath('sanctuary', language),
    label: copy.templeLabel,
    description: copy.templeDescription,
  };

  const ritualLinks: TelegramNavigationLink[] = TEMPLE_RITUAL_LINKS.map((ritual) => {
    const key = RITUAL_KEY_BY_HREF[ritual.href];
    const localized = copy.ritualsById[key];
    const route = templeRouteFromPath(ritual.href);

    return {
      href: route ? localizedTemplePath(route.route, language) : ritual.href,
      label: localized?.label ?? ritual.label,
      description: localized?.description ?? RITUAL_COPY[ritual.href]?.description ?? 'Ritual',
      icon: RITUAL_COPY[ritual.href]?.icon ?? 'temple',
    };
  });

  return {
    context: 'temple',
    triggerLabel: copy.templeLabel,
    triggerAriaLabel: copy.triggerAriaLabel,
    navigationAriaLabel: copy.navigationAriaLabel,
    eyebrow: 'Heart & Angel',
    title: copy.templeLabel,
    note: copy.note,
    groups: [
      {
        id: 'place',
        label: copy.place,
        links: [worldLink, templeLink],
      },
      {
        id: 'rituals',
        label: copy.rituals,
        links: ritualLinks,
      },
    ],
  };
}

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
    description: 'Enter the Sanctuary',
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
  const current = normalizeRoute(pathname);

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

function matchesLink(pathname: string, link: TelegramNavigationLink): boolean {
  return [link.href, ...(link.match ?? [])].some((route) => isRouteOrChild(pathname, route));
}

export function findActiveTelegramNavigationHref(
  pathname: string,
  definition: NavigationDefinition
): string | null {
  for (const group of definition.groups) {
    for (const link of group.links) {
      if (matchesLink(pathname, link)) return link.href;
    }
  }

  return null;
}

export function resolveTelegramNavigation(pathname: string): TelegramNavigationModel {
  const context = resolveTelegramNavigationContext(pathname);
  const templeMatch = templeRouteFromPath(pathname);
  const localized =
    context === 'temple' && templeMatch
      ? LOCALIZED_TEMPLE_NAV_COPY[templeMatch.language]
      : undefined;
  const definition =
    context === 'flow'
      ? FLOW_NAVIGATION
      : localized && templeMatch
        ? localizedTempleNavigation(templeMatch.language, localized)
        : TEMPLE_NAVIGATION;

  return {
    ...definition,
    activeHref: findActiveTelegramNavigationHref(pathname, definition),
  };
}
