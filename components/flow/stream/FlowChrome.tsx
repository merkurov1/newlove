'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, type RefObject } from 'react';

import {
  flowItemDayKey,
  flowItemDayLabel,
  flowItemHref,
  flowPostKind,
  flowTypeLabel,
  type FlowItem,
} from './types';
import { mediaMatches } from './media';

const FLOW_LINKS = [
  { label: 'Bluesky', href: 'https://bsky.app/profile/merkurov.love', external: true },
  { label: 'Telegram', href: 'https://t.me/unframed_am', external: true },
  { label: 'RSS', href: '/flow/rss', external: false },
  { label: 'Journal', href: '/journal', external: false },
] as const;

export function FlowTopBar({
  onArchive,
  onWrite,
  showWrite,
}: {
  onArchive: () => void;
  onWrite?: () => void;
  showWrite?: boolean;
}) {
  return (
    <header className="flow-topbar">
      <div className="flow-topbar__inner">
        <Link href="/flow" className="flow-topbar__brand flow-page__title">
          Flow
        </Link>

        <span className="flow-page__subtitle sr-only">Stream of thoughts &amp; media</span>

        <nav className="flow-topbar__links" aria-label="Flow links">
          {FLOW_LINKS.map((link) =>
            link.external ? (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.label}
              </a>
            ) : (
              <Link key={link.href} href={link.href}>
                {link.label}
              </Link>
            )
          )}

          <button type="button" onClick={onArchive}>
            Archive
          </button>

          {showWrite && onWrite && (
            <button type="button" onClick={onWrite} className="flow-topbar__write">
              Write
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

export function FlowRail({
  items,
  activeIndex,
  onSelect,
}: {
  items: FlowItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className="flow-rail" aria-label="Flow posts">
      {items.map((item, index) => {
        const title = item.title || item.bodyExcerpt || `Post ${index + 1}`;
        const active = index === activeIndex;

        return (
          <button
            key={item.id}
            type="button"
            className="flow-rail__tick"
            data-active={active ? 'true' : 'false'}
            aria-label={`Go to post ${index + 1}: ${title}`}
            aria-current={active ? 'true' : undefined}
            onClick={() => onSelect(index)}
          />
        );
      })}
    </nav>
  );
}

export function FlowPager({
  index,
  total,
  onPrev,
  onNext,
}: {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const safeTotal = Math.max(total, index + 1);
  const label = `${String(index + 1).padStart(2, '0')} / ${String(safeTotal).padStart(2, '0')}`;

  return (
    <div className="flow-pager" aria-label="Flow pagination">
      <button type="button" onClick={onPrev} aria-label="Previous post">
        ←
      </button>
      <span className="flow-pager__count" aria-live="polite">
        {label}
      </span>
      <button type="button" onClick={onNext} aria-label="Next post">
        →
      </button>
    </div>
  );
}

type ArchiveGroup = {
  key: string;
  label: string;
  entries: Array<{ item: FlowItem; index: number }>;
};

export function FlowArchive({
  open,
  items,
  total,
  hasMore,
  loadingMore,
  onClose,
  onLoadMore,
}: {
  open: boolean;
  items: FlowItem[];
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  onClose: () => void;
  onLoadMore: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const closeHandlerRef = useRef(onClose);

  useEffect(() => {
    closeHandlerRef.current = onClose;
  }, [onClose]);

  const groups = useMemo<ArchiveGroup[]>(() => {
    const map = new Map<string, ArchiveGroup>();

    items.forEach((item, index) => {
      const key = flowItemDayKey(item);
      const existing = map.get(key);

      if (existing) {
        existing.entries.push({ item, index });
        return;
      }

      map.set(key, {
        key,
        label: flowItemDayLabel(item),
        entries: [{ item, index }],
      });
    });

    return Array.from(map.values());
  }, [items]);

  useEffect(() => {
    if (!open) return;

    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeHandlerRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((node) => node.tabIndex >= 0);

      if (focusable.length === 0) return;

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

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);

      const restore = restoreRef.current;
      restoreRef.current = null;
      if (restore?.isConnected) restore.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="flow-archive"
      role="dialog"
      aria-modal="true"
      aria-label="Flow archive"
    >
      <div className="flow-archive__top">
        <span className="flow-archive__eyebrow">Archive</span>
        <span className="flow-archive__count">
          {String(items.length).padStart(2, '0')} / {String(Math.max(total, items.length)).padStart(2, '0')}
        </span>
        <button ref={closeRef} type="button" onClick={onClose} className="flow-archive__close">
          Close
        </button>
      </div>

      <div className="flow-archive__scroll">
        {groups.map((group) => (
          <section key={group.key} className="flow-archive__group">
            <h2 className="flow-archive__day">{group.label}</h2>

            {group.entries.map(({ item, index }) => {
              const kind = flowPostKind(item);
              const title = item.title || item.bodyExcerpt || 'Untitled';

              return (
                <Link
                  key={item.id}
                  href={flowItemHref(item)}
                  className="flow-archive__row"
                  onClick={onClose}
                >
                  <span className="flow-archive__index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="flow-archive__title">{title}</span>
                  <span className="flow-archive__type">{flowTypeLabel(item, kind)}</span>
                </Link>
              );
            })}
          </section>
        ))}

        {hasMore && (
          <div className="flow-archive__more">
            <button type="button" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A barely visible light that follows a fine pointer. It is decorative only:
 * no pointer events, no layout, disabled on touch and reduced-motion setups.
 */
export function PointerLight() {
  const lightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = mediaMatches('(hover: hover) and (pointer: fine)');
    const reduced = mediaMatches('(prefers-reduced-motion: reduce)');

    if (!fine || reduced) return;

    let frame = 0;
    let x = 0;
    let y = 0;

    const paint = () => {
      frame = 0;
      const node = lightRef.current;
      if (!node) return;
      node.style.transform = `translate3d(${x - 280}px, ${y - 280}px, 0)`;
      node.dataset.active = 'true';
    };

    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const onLeave = () => {
      if (lightRef.current) delete lightRef.current.dataset.active;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={lightRef as RefObject<HTMLDivElement>} className="flow-pointer-light" aria-hidden="true" />;
}
