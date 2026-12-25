'use client';

import Link from 'next/link';
import { currentLoginReturnPath, rememberLoginReturnPath } from '@/lib/auth/returnPath';
import { Fragment, useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useAuth } from '@/components/AuthContext';
import useIsTelegram from '@/components/useIsTelegram';
import ComposerTrigger from '@/components/flow/ComposerTrigger';
import { PierrotTrigger } from '@/components/PierrotChat';
import PierrotSectionLink from '@/components/pierrot/PierrotSectionLink';
import { isImmersiveRoute } from '@/lib/temple/routes';

type FlowHeaderLink = {
  label: string;
  href: string;
  external?: boolean;
  plain?: boolean;
};

const TEMPLE_LOCALE_PREFIX = /^\/(ru|de|fr|es)\//;
const LOCALIZED_TEMPLE_PATH =
  /^\/(ru|de|fr|es)\/(temple|cast|vigil|absolution|tribute|heartandangel\/)/;

const FLOW_LINKS: FlowHeaderLink[] = [
  {
    label: 'BLUESKY',
    href: 'https://bsky.app/profile/merkurov.love',
    external: true,
  },
  {
    label: 'TELEGRAM',
    href: 'https://t.me/unframed_am',
    external: true,
  },
  {
    label: 'RSS',
    href: '/flow/rss',
    plain: true,
  },
  {
    label: 'JOURNAL',
    href: '/journal',
  },
];

export default function Header() {
  const auth = useAuth();
  const user = auth?.user;
  const profile = auth?.profile;
  // Server-verified roles only. user_metadata/app_metadata are intentionally
  // not trusted for administrative UI visibility.
  const roles = Array.isArray(auth?.roles) ? auth.roles : [];
  const isLoading = auth?.isLoading;
  const signOut = auth?.signOut;

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSiteMenuOpen, setIsSiteMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const telegramApp = useIsTelegram();
  const pathname = usePathname() || '';
  const normalizedPath = pathname.replace(/\/$/, '') || '/';
  const templeLocale = TEMPLE_LOCALE_PREFIX.exec(normalizedPath)?.[1] ?? null;
  const templeHref = templeLocale ? `/${templeLocale}/temple` : '/temple';
  const isTempleRoute =
    normalizedPath === '/temple' ||
    normalizedPath.startsWith('/temple/') ||
    LOCALIZED_TEMPLE_PATH.test(normalizedPath);
  const isFlowRoute = normalizedPath === '/flow';

  const profileRef = useRef<HTMLDivElement | null>(null);
  const siteMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncIdentity = () => {
      const tgUser = (
        window as Window & {
          Telegram?: {
            WebApp?: {
              initDataUnsafe?: {
                user?: {
                  username?: string;
                  first_name?: string;
                };
              };
            };
          };
        }
      ).Telegram?.WebApp?.initDataUnsafe?.user;
      const telegramName = tgUser?.username || tgUser?.first_name;
      const profileName = profile?.name || profile?.full_name || user?.user_metadata?.name;
      const name = telegramName || profileName;

      if (name) {
        localStorage.setItem('temple_user', name);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncIdentity();
      }
    };

    syncIdentity();
    window.addEventListener('focus', syncIdentity);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', syncIdentity);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [profile, user]);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));

    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileOpen(false);
        setIsSiteMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }

      if (siteMenuRef.current && !siteMenuRef.current.contains(event.target as Node)) {
        setIsSiteMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setIsProfileOpen(false);
    setIsSiteMenuOpen(false);
  }, [pathname]);

  const userId = user?.id || profile?.id || '';
  const profileUsername = typeof profile?.username === 'string' ? profile.username : '';

  const profileHref = profileUsername
    ? `/you/${encodeURIComponent(profileUsername)}`
    : userId
      ? `/you/${userId}`
      : '/profile';

  const userImage =
    profile?.image ||
    profile?.avatar_url ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    null;

  const userName =
    profile?.name || profile?.full_name || user?.user_metadata?.name || user?.email || 'Guest';

  const userInitials = userName ? userName.substring(0, 2).toUpperCase() : 'AM';

  const rolesArr = Array.isArray(roles) ? roles : [roles];

  const isAdmin = rolesArr.some(
    (r: unknown) => typeof r === 'string' && r.toUpperCase() === 'ADMIN'
  );
  // The Flow composer is an owner/admin affordance. It used to rely only on
  // the ADMIN role, which hid the write button for the signed-in owner when
  // the role payload had not loaded yet. The owner identity is checked
  // explicitly and the API still enforces admin access server-side.
  const isAuthenticated = Boolean(user);
  const ownerName = userName.toLowerCase();
  const ownerEmail = String(user?.email || '').toLowerCase();
  const canComposeFlow =
    isAuthenticated &&
    (isAdmin ||
      ownerEmail === 'merkurov@gmail.com' ||
      ownerName.includes('merkurov') ||
      ownerName.includes('антон'));

  const isOwner =
    !user ||
    userName.toLowerCase().includes('merkurov') ||
    userName.toLowerCase().includes('антон');

  const brandDisplay = isOwner ? 'Merkurov' : userName.split(' ').slice(-1)[0] || userName;

  const displayBrand = brandDisplay;

  if (telegramApp || isImmersiveRoute(normalizedPath)) {
    return null;
  }

  const closeSiteMenu = () => setIsSiteMenuOpen(false);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen can be denied by the browser or the embedding app.
    }
  };

  const sectionLinkClass = (active: boolean) =>
    `block font-bold text-sm sm:text-base uppercase tracking-[0.2em] transition-colors ${
      active ? 'text-stone-400' : 'text-stone-900 hover:text-stone-600'
    }`;

  const submenuClass = (active: boolean) =>
    `block py-0.5 transition-colors ${active ? 'text-stone-900' : 'hover:text-stone-900'}`;

  const renderFlowNavLinks = () => (
    <>
      {FLOW_LINKS.map((link, index) => (
        <Fragment key={link.href}>
          {index > 0 && (
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
          )}

          {link.external ? (
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap transition-colors hover:text-stone-900"
            >
              {link.label} ↗
            </a>
          ) : link.plain ? (
            <a
              href={link.href}
              className="whitespace-nowrap transition-colors hover:text-stone-900"
            >
              {link.label} ↗
            </a>
          ) : (
            <Link
              href={link.href}
              className="whitespace-nowrap transition-colors hover:text-stone-900"
            >
              {link.label} ↗
            </Link>
          )}
        </Fragment>
      ))}
    </>
  );

  return (
    <header
      data-scrolled={scrolled ? 'true' : 'false'}
      className={`site-header fixed top-0 left-0 right-0 z-50 transition-all duration-300 bg-transparent ${
        scrolled ? 'backdrop-blur-2xl py-3 sm:py-4' : 'py-4 sm:py-6'
      }`}
    >
      <div className="relative max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-2 sm:gap-4">
        {/* User profile */}
        <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
          <div className="relative shrink-0" ref={profileRef}>
            {isLoading ? (
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-stone-200/60 animate-pulse" />
            ) : user ? (
              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(!isProfileOpen);
                  setIsSiteMenuOpen(false);
                }}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden bg-stone-900 text-white font-medium text-xs sm:text-sm flex items-center justify-center shadow-md ring-2 ring-white/90 hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0"
                aria-label="User Menu"
                aria-expanded={isProfileOpen}
                aria-controls="profile-menu"
                aria-haspopup="menu"
              >
                {userImage ? (
                  <img src={userImage} alt={userName} className="w-full h-full object-cover" />
                ) : (
                  <span>{userInitials}</span>
                )}
              </button>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent(normalizedPath || '/')}`}
                onClick={(event) => {
                  // Preserve query + hash, which the static href cannot know.
                  event.preventDefault();
                  const returnPath = currentLoginReturnPath(normalizedPath || '/');
                  rememberLoginReturnPath(returnPath);
                  window.location.href = `/login?next=${encodeURIComponent(returnPath)}`;
                }}
                className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-stone-900 text-white text-[10px] sm:text-xs font-bold uppercase tracking-[0.18em] hover:bg-stone-800 transition-all shadow-sm shrink-0"
              >
                Sign In
              </Link>
            )}

            <AnimatePresence>
              {isProfileOpen && user && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  id="profile-menu"
                  role="menu"
                  className="absolute left-0 mt-3 w-[calc(100vw-2rem)] max-w-[280px] p-4 rounded-3xl bg-white/95 backdrop-blur-3xl border border-stone-200/90 shadow-[0_20px_50px_rgba(0,0,0,0.12)] z-50 space-y-1.5 font-sans"
                >
                  <div className="px-4 pb-3 mb-1 border-b border-stone-100">
                    <p className="truncate text-sm font-semibold text-stone-900">{userName}</p>
                    {user?.email && (
                      <p className="truncate text-[10px] font-mono tracking-wide text-stone-400">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <Link
                    href={profileHref}
                    onClick={() => setIsProfileOpen(false)}
                    role="menuitem"
                    className={`block w-full px-4 py-2.5 rounded-2xl font-bold uppercase tracking-[0.15em] text-xs transition-all ${
                      normalizedPath.startsWith('/you/')
                        ? 'bg-stone-100 text-stone-900'
                        : 'text-stone-800 hover:bg-stone-100/80'
                    }`}
                  >
                    Profile
                  </Link>

                  <Link
                    href="/profile"
                    onClick={() => setIsProfileOpen(false)}
                    role="menuitem"
                    className={`block w-full px-4 py-2.5 rounded-2xl font-bold uppercase tracking-[0.15em] text-xs transition-all ${
                      normalizedPath === '/profile'
                        ? 'bg-stone-100 text-stone-900'
                        : 'text-stone-800 hover:bg-stone-100/80'
                    }`}
                  >
                    Settings
                  </Link>

                  {isAdmin && (
                    <Link
                      href="/admin"
                      onClick={() => setIsProfileOpen(false)}
                      role="menuitem"
                      className="block w-full px-4 py-2.5 rounded-2xl font-bold uppercase tracking-[0.15em] text-xs text-stone-900 bg-stone-100/80 hover:bg-stone-200/80 transition-all"
                    >
                      Admin
                    </Link>
                  )}

                  <button
                    onClick={() => {
                      setIsProfileOpen(false);
                      signOut?.();
                    }}
                    role="menuitem"
                    className="w-full text-left px-4 py-2.5 rounded-2xl font-bold uppercase tracking-[0.15em] text-xs text-rose-600 hover:bg-rose-50 transition-all cursor-pointer"
                  >
                    Sign Out
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Site navigation */}
          <div className="relative min-w-0 flex-1 sm:flex-none" ref={siteMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsSiteMenuOpen(!isSiteMenuOpen);
                setIsProfileOpen(false);
              }}
              className="site-header-surface w-full sm:w-auto bg-transparent px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-2xl border border-stone-300/60 font-sans font-bold text-sm sm:text-base tracking-[0.15em] sm:tracking-[0.2em] uppercase text-stone-900 hover:border-stone-500 transition-all cursor-pointer flex items-center justify-between sm:justify-start gap-2.5 truncate [text-shadow:0_1px_10px_rgba(255,255,255,0.55)]"
              aria-expanded={isSiteMenuOpen}
              aria-controls="site-menu"
              aria-haspopup="menu"
            >
              <span className="truncate">{displayBrand}</span>
              <span className="text-[9px] sm:text-[10px] font-mono text-stone-400 shrink-0">▼</span>
            </button>

            <AnimatePresence>
              {isSiteMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  id="site-menu"
                  role="menu"
                  className="absolute left-0 mt-3 w-[calc(100vw-2rem)] max-w-xs sm:w-[22rem] p-5 sm:p-6 rounded-3xl bg-white/95 backdrop-blur-3xl border border-stone-200/90 shadow-[0_20px_50px_rgba(0,0,0,0.15)] z-50 space-y-3 font-sans max-h-[78vh] overflow-y-auto"
                >
                  {/* 1. ANTON MERKUROV */}
                  <div>
                    <Link
                      href="/"
                      onClick={closeSiteMenu}
                      className={`block font-bold text-sm sm:text-base uppercase tracking-[0.2em] transition-colors ${
                        normalizedPath === '/'
                          ? 'text-stone-400'
                          : 'text-stone-900 hover:text-stone-600'
                      }`}
                    >
                      ANTON MERKUROV
                    </Link>
                  </div>

                  {/* 2. LOBBY — only UNFRAMED */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <Link
                      href="/lobby"
                      onClick={closeSiteMenu}
                      className={sectionLinkClass(
                        normalizedPath === '/lobby' || normalizedPath.startsWith('/lobby/')
                      )}
                    >
                      LOBBY
                    </Link>

                    <div className="pl-3.5 space-y-1.5 border-l border-stone-200/80 font-bold uppercase tracking-[0.15em] text-xs text-stone-500">
                      <Link
                        href="/unframed"
                        onClick={closeSiteMenu}
                        className={submenuClass(
                          normalizedPath === '/unframed' || normalizedPath.startsWith('/unframed/')
                        )}
                      >
                        UNFRAMED
                      </Link>
                    </div>
                  </div>

                  {/* 3. FLOW */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <Link
                      href="/flow"
                      onClick={closeSiteMenu}
                      className={sectionLinkClass(
                        normalizedPath === '/flow' || normalizedPath.startsWith('/flow/')
                      )}
                    >
                      FLOW
                    </Link>

                    <div className="pl-3.5 space-y-1.5 border-l border-stone-200/80 font-bold uppercase tracking-[0.15em] text-xs text-stone-500">
                      {isFlowRoute && (
                        <div className="space-y-1.5 md:hidden">
                          {FLOW_LINKS.map((link) =>
                            link.external ? (
                              <a
                                key={link.href}
                                href={link.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={closeSiteMenu}
                                className={submenuClass(false)}
                              >
                                {link.label} ↗
                              </a>
                            ) : link.plain ? (
                              <a
                                key={link.href}
                                href={link.href}
                                onClick={closeSiteMenu}
                                className={submenuClass(false)}
                              >
                                {link.label} ↗
                              </a>
                            ) : (
                              <Link
                                key={link.href}
                                href={link.href}
                                onClick={closeSiteMenu}
                                className={submenuClass(false)}
                              >
                                {link.label} ↗
                              </Link>
                            )
                          )}
                        </div>
                      )}

                      <div className={isFlowRoute ? 'hidden md:block' : ''}>
                        <PierrotSectionLink
                          href="/journal"
                          sectionId="journal"
                          onClick={closeSiteMenu}
                          className={submenuClass(
                            normalizedPath === '/journal' || normalizedPath.startsWith('/journal/')
                          )}
                        >
                          JOURNAL
                        </PierrotSectionLink>
                      </div>
                    </div>
                  </div>

                  {/* 4. ART ENGINE */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <Link
                      href="/art-engine"
                      onClick={closeSiteMenu}
                      className={sectionLinkClass(normalizedPath.startsWith('/art-engine'))}
                    >
                      ART ENGINE
                    </Link>

                    <div className="pl-3.5 space-y-1.5 border-l border-stone-200/80 font-bold uppercase tracking-[0.15em] text-xs text-stone-500">
                      <PierrotSectionLink
                        href="/selection"
                        sectionId="selection"
                        onClick={closeSiteMenu}
                        className={submenuClass(
                          normalizedPath === '/selection' ||
                            normalizedPath.startsWith('/selection/')
                        )}
                      >
                        SELECTION
                      </PierrotSectionLink>
                    </div>
                  </div>

                  {/* 5. HEART & ANGEL — only TEMPLE */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <Link
                      href="/heartandangel"
                      onClick={closeSiteMenu}
                      className={sectionLinkClass(
                        normalizedPath.startsWith('/heartandangel') ||
                          isTempleRoute
                      )}
                    >
                      HEART &amp; ANGEL
                    </Link>

                    <div className="pl-3.5 space-y-1.5 border-l border-stone-200/80 font-bold uppercase tracking-[0.15em] text-xs text-stone-500">
                      <Link
                        href={templeHref}
                        onClick={closeSiteMenu}
                        className={submenuClass(
                          normalizedPath === '/temple' ||
                            normalizedPath.startsWith('/temple/') ||
                            LOCALIZED_TEMPLE_PATH.test(normalizedPath)
                        )}
                      >
                        TEMPLE
                      </Link>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {isFlowRoute && (
            <nav
              aria-label="Flow links"
              className="hidden min-w-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-stone-500 md:flex lg:hidden"
            >
              {renderFlowNavLinks()}
            </nav>
          )}
        </div>

        {/* Right section: Composer and Pierrot */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {canComposeFlow && <ComposerTrigger />}
          <PierrotTrigger compact />
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="site-header-surface flex h-10 w-10 items-center justify-center rounded-full border border-stone-300/60 bg-transparent text-stone-700 transition hover:border-stone-600 hover:text-stone-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 sm:h-11 sm:w-11"
            aria-label={isFullscreen ? 'Выключить полный экран' : 'Включить полный экран'}
            aria-pressed={isFullscreen}
            title={isFullscreen ? 'Выключить полный экран' : 'Включить полный экран'}
          >
            {isFullscreen ? (
              <Minimize2 size={18} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Maximize2 size={18} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        </div>

        {isFlowRoute && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center lg:flex">
            <div className="font-serif text-[18px] font-light leading-none text-stone-900">Flow</div>
            <p className="mt-1 font-serif text-[11px] leading-none text-stone-400">
              Stream of thoughts &amp; media
            </p>
            <nav
              aria-label="Flow links"
              className="pointer-events-auto mt-2 flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-stone-500 xl:text-[11px] xl:tracking-[0.15em]"
            >
              {renderFlowNavLinks()}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
