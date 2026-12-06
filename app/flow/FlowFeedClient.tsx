'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import NewPostModal from '@/components/flow/NewPostModal';
import useIsTelegram from '@/components/useIsTelegram';
import { useTelegramBottomButton } from '@/components/telegram/useTelegramBottomButton';
import { telegramAuthHeaders } from '@/lib/telegram/clientAuth';
import { hapticSelection } from '@/lib/telegram/webApp';
import {
  readFlowFeedPosition,
  safeSessionStorage,
  writeFlowFeedPosition,
  type FlowFeedPosition,
} from '@/lib/flow/readerState';
import { flowToneForItem } from '@/lib/flow/tone';
import { GA_EVENTS, trackGaEvent } from '@/lib/analytics/ga4';

import FlowPost from '@/components/flow/stream/FlowPost';
import {
  FlowArchive,
  FlowPager,
  FlowRail,
  FlowTopBar,
  PointerLight,
} from '@/components/flow/stream/FlowChrome';
import type { FlowItem, FlowResponse } from '@/components/flow/stream/types';
import { mediaMatches } from '@/components/flow/stream/media';

const PAGE_SIZE = 10;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tag = target.tagName.toLowerCase();

  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable ||
    Boolean(target.closest('[role="dialog"]'))
  );
}

function Message({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flow-stream__message">
      <p>{children}</p>
      {action && <div>{action}</div>}
    </div>
  );
}

export default function FlowFeedClient({
  initialItems,
  initialHasMore,
  initialTotal,
}: {
  initialItems: FlowItem[];
  initialHasMore: boolean;
  initialTotal?: number;
}) {
  const [items, setItems] = useState<FlowItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal ?? initialItems.length);
  const [loading, setLoading] = useState(initialItems.length === 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isTelegram = useIsTelegram();

  const observerRef = useRef<HTMLDivElement>(null);
  const isFetchingRef = useRef(false);
  const itemsRef = useRef<FlowItem[]>(initialItems);
  const mountedRef = useRef(false);
  const flowViewSentRef = useRef(false);
  const scrollRestoredRef = useRef(false);
  const pendingScrollRef = useRef<number | null>(null);
  const pendingRestoreRef = useRef<{
    position: FlowFeedPosition | null;
    attempts: number;
  } | null>(null);

  const loadItems = useCallback(async (reset = false) => {
    if (isFetchingRef.current) return;

    isFetchingRef.current = true;

    if (reset) {
      setLoading(true);
      setLoadError(null);
    } else {
      setLoadingMore(true);
    }

    try {
      const offset = reset ? 0 : itemsRef.current.length;
      const response = await fetch(`/api/flow/items?limit=${PAGE_SIZE}&offset=${offset}`, {
        cache: 'no-store',
      });

      const json = (await response.json().catch(() => ({}))) as FlowResponse;

      if (!response.ok) {
        throw new Error(json.error || 'Could not load Flow.');
      }

      if (!mountedRef.current) return;

      const incoming = Array.isArray(json.items) ? json.items : [];
      const nextItems = reset
        ? incoming
        : [
            ...itemsRef.current,
            ...incoming.filter(
              (incomingItem) =>
                !itemsRef.current.some((existingItem) => existingItem.id === incomingItem.id)
            ),
          ];

      itemsRef.current = nextItems;
      setItems(nextItems);
      setHasMore(Boolean(json.hasMore));

      if (typeof json.total === 'number' && Number.isFinite(json.total)) {
        setTotal(Math.max(json.total, nextItems.length));
      } else {
        setTotal((previous) => Math.max(previous, nextItems.length));
      }

      setLoadError(null);
    } catch (error) {
      if (!mountedRef.current) return;

      console.error('[flow] failed to load items:', error);
      setLoadError(error instanceof Error ? error.message : 'Could not load Flow.');
    } finally {
      isFetchingRef.current = false;

      if (mountedRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  const checkAdmin = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/items/list', {
        cache: 'no-store',
        headers: telegramAuthHeaders(),
      });

      if (mountedRef.current) setIsAdmin(response.ok);
    } catch {
      if (mountedRef.current) setIsAdmin(false);
    }
  }, []);

  const deleteItem = useCallback(async (item: FlowItem) => {
    const confirmed = window.confirm(
      `Delete “${item.title || 'this post'}”? This cannot be undone.`
    );

    if (!confirmed) return;

    try {
      const response = await fetch(`/api/admin/items/${item.id}`, {
        method: 'DELETE',
        headers: telegramAuthHeaders(),
      });
      const json = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(json.error || 'Failed to delete item.');
      }

      const nextItems = itemsRef.current.filter((entry) => entry.id !== item.id);

      itemsRef.current = nextItems;
      setItems(nextItems);
      setTotal((previous) => Math.max(0, previous - 1));
      window.dispatchEvent(new CustomEvent('flow:updated'));
    } catch (error) {
      console.error('[flow] delete failed:', error);
      window.alert(error instanceof Error ? error.message : 'Failed to delete item.');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    if (!flowViewSentRef.current) {
      flowViewSentRef.current = true;
      trackGaEvent(GA_EVENTS.flowView, { section: 'flow' });
    }

    if (itemsRef.current.length === 0) {
      void loadItems(true);
    }
    void checkAdmin();

    const handleUpdated = () => {
      void loadItems(true);
    };

    window.addEventListener('flow:updated', handleUpdated);

    return () => {
      mountedRef.current = false;
      window.removeEventListener('flow:updated', handleUpdated);
    };
  }, [checkAdmin, loadItems]);

  // The exhibition scrolls one publication at a time. Only the Flow route
  // owns this snap behaviour; every other page is untouched.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('flow-d-scroll');

    return () => root.classList.remove('flow-d-scroll');
  }, []);

  // Persist a stable anchor, not just a pixel offset: images can load, the
  // Telegram viewport can resize and pagination can change the total height.
  useEffect(() => {
    let frame = 0;
    let lastSavedAt = 0;

    const persist = () => {
      const entries = Array.from(
        document.querySelectorAll<HTMLElement>('[data-flow-entry-id]')
      );
      let anchorId: string | null = null;
      let anchorOffset = 0;

      for (const entry of entries) {
        const rect = entry.getBoundingClientRect();

        if (rect.bottom > 0) {
          anchorId = entry.dataset.flowEntryId ?? null;
          anchorOffset = Math.round(rect.top);
          break;
        }
      }

      writeFlowFeedPosition(safeSessionStorage(), {
        scrollY: window.scrollY,
        anchorId,
        anchorOffset,
        loadedCount: itemsRef.current.length,
      });
    };

    // One anchor write per quarter second is enough for a stable return; a
    // per-frame sessionStorage write would compete with scrolling.
    const saveScroll = () => {
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        frame = 0;

        const now = Date.now();

        if (now - lastSavedAt < 250) return;

        lastSavedAt = now;
        persist();
      });
    };

    const flush = () => {
      if (frame) window.cancelAnimationFrame(frame);

      frame = 0;
      persist();
    };

    window.addEventListener('scroll', saveScroll, { passive: true });
    window.addEventListener('pagehide', flush);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);

      window.removeEventListener('scroll', saveScroll);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  useEffect(() => {
    if (loading || scrollRestoredRef.current || items.length === 0) return;

    if (!pendingRestoreRef.current) {
      pendingRestoreRef.current = {
        position: readFlowFeedPosition(safeSessionStorage()),
        attempts: 0,
      };
    }

    const pending = pendingRestoreRef.current;
    const position = pending.position;

    if (!position) {
      scrollRestoredRef.current = true;
      return;
    }

    const anchor = position.anchorId
      ? Array.from(document.querySelectorAll<HTMLElement>('[data-flow-entry-id]')).find(
          (entry) => entry.dataset.flowEntryId === position.anchorId
        )
      : null;

    if (anchor) {
      scrollRestoredRef.current = true;

      // Two frames let the media boxes and font metrics settle before the
      // anchor is measured, so the reader lands on the exact entry.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const top =
            anchor.getBoundingClientRect().top + window.scrollY - position.anchorOffset;

          window.scrollTo({ top: Math.max(0, Math.round(top)), behavior: 'auto' });
        });
      });
      return;
    }

    // The saved entry lives on a later page. Load a bounded number of pages
    // until it is present, then restore; never loop forever.
    if (position.anchorId && hasMore && !loadingMore && pending.attempts < 4) {
      pending.attempts += 1;
      void loadItems(false);
      return;
    }

    scrollRestoredRef.current = true;

    if (position.scrollY > 0) {
      window.requestAnimationFrame(() =>
        window.scrollTo({ top: position.scrollY, behavior: 'auto' })
      );
    }
  }, [hasMore, items.length, loadItems, loading, loadingMore]);

  useEffect(() => {
    if (!hasMore || loadingMore || loading || loadError) return;

    const target = observerRef.current;
    if (!target) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingRef.current) {
          void loadItems(false);
        }
      },
      { rootMargin: '360px 0px', threshold: 0 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, loadError, loadItems, items.length]);

  // The publication crossing the middle of the viewport owns the tone and the
  // active tick. A centre band works for both short and very tall posts.
  useEffect(() => {
    if (items.length === 0) return;

    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('.flow-post[data-flow-entry-id]')
    );

    if (nodes.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;

          const index = nodes.indexOf(entry.target as HTMLElement);

          if (index >= 0) setActiveIndex(index);
        }
      },
      { rootMargin: '-42% 0px -42% 0px', threshold: 0 }
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [items.length]);

  const goTo = useCallback((index: number) => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('.flow-post[data-flow-entry-id]')
    );

    if (nodes.length === 0) return;

    const clamped = Math.max(0, Math.min(index, nodes.length - 1));
    const node = nodes[clamped];
    const reduced = mediaMatches('(prefers-reduced-motion: reduce)');

    window.scrollTo({
      top: Math.max(0, node.getBoundingClientRect().top + window.scrollY),
      behavior: reduced ? 'auto' : 'smooth',
    });

    setActiveIndex(clamped);
  }, []);

  const goNext = useCallback(() => {
    if (activeIndex + 1 < itemsRef.current.length) {
      goTo(activeIndex + 1);
      return;
    }

    if (hasMore && !isFetchingRef.current) {
      pendingScrollRef.current = itemsRef.current.length;
      void loadItems(false);
    }
  }, [activeIndex, goTo, hasMore, loadItems]);

  const goPrev = useCallback(() => {
    goTo(Math.max(0, activeIndex - 1));
  }, [activeIndex, goTo]);

  useEffect(() => {
    const target = pendingScrollRef.current;
    if (target === null || items.length <= target) return;

    pendingScrollRef.current = null;
    window.requestAnimationFrame(() => goTo(target));
  }, [goTo, items.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (archiveOpen || composerOpen || editingId) return;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      switch (event.key) {
        case 'ArrowDown':
        case 'ArrowRight':
        case 'PageDown':
        case ' ':
          if (
            event.key === ' ' &&
            event.target instanceof HTMLElement &&
            event.target.closest('a, button, [role="button"], [role="link"]')
          ) {
            return;
          }
          event.preventDefault();
          goNext();
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          goPrev();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [archiveOpen, composerOpen, editingId, goNext, goPrev]);

  const handleEditCreated = useCallback(() => {
    setEditingId(null);
    setComposerOpen(false);
    window.dispatchEvent(new CustomEvent('flow:updated'));
  }, []);

  useTelegramBottomButton({
    text: 'WRITE',
    visible: isTelegram && isAdmin && !editingId && !composerOpen,
    enabled: true,
    onClick: () => {
      hapticSelection();
      setComposerOpen(true);
    },
  });

  const activeItem = items[activeIndex] ?? items[0] ?? null;
  const tone = activeItem ? flowToneForItem(activeItem) : null;
  const toneStyle = tone ? ({ '--flow-tone': tone } as CSSProperties) : undefined;

  return (
    <div
      className="flow-d flow-stream"
      data-toned={tone ? 'true' : 'false'}
      style={toneStyle}
    >
      <PointerLight />

      <FlowTopBar
        onArchive={() => setArchiveOpen(true)}
        onWrite={() => {
          hapticSelection();
          setComposerOpen(true);
        }}
        showWrite={isAdmin}
      />

      <main className="flow-stream__track" aria-label="Flow stream">
        <h1 className="sr-only">Flow</h1>

        {loadError && items.length === 0 ? (
          <Message
            action={
              <button type="button" onClick={() => void loadItems(true)}>
                Try again
              </button>
            }
          >
            Could not load Flow.
          </Message>
        ) : loading ? (
          <Message>Loading…</Message>
        ) : items.length === 0 ? (
          <Message
            action={
              <button type="button" onClick={() => void loadItems(true)}>
                Refresh
              </button>
            }
          >
            Nothing here yet.
          </Message>
        ) : (
          <>
            {items.map((item, index) => (
              <FlowPost
                key={item.id}
                item={item}
                index={index}
                admin={isAdmin}
                onEdit={() => setEditingId(item.id)}
                onDelete={() => void deleteItem(item)}
              />
            ))}

            <section
              ref={observerRef}
              className="flow-stream__end"
              aria-label="End of the loaded stream"
            >
              {loadError && (
                <Message
                  action={
                    <button type="button" onClick={() => void loadItems(false)}>
                      Try again
                    </button>
                  }
                >
                  Could not load more entries.
                </Message>
              )}

              {loadingMore && <p className="flow-stream__end-status">Loading…</p>}

              {!loadingMore && hasMore && !loadError && (
                <button
                  type="button"
                  className="flow-stream__load-more"
                  onClick={() => void loadItems(false)}
                >
                  Load more
                </button>
              )}

              {!hasMore && items.length > 0 && (
                <Link href="/flow/rss" className="flow-stream__end-link">
                  RSS
                </Link>
              )}
            </section>
          </>
        )}
      </main>

      {items.length > 1 && !archiveOpen && (
        <FlowRail items={items} activeIndex={activeIndex} onSelect={goTo} />
      )}

      {items.length > 0 && !archiveOpen && (
        <FlowPager
          index={activeIndex}
          total={total}
          onPrev={goPrev}
          onNext={goNext}
        />
      )}

      <FlowArchive
        open={archiveOpen}
        items={items}
        total={total}
        hasMore={hasMore}
        loadingMore={loadingMore}
        onClose={() => setArchiveOpen(false)}
        onLoadMore={() => void loadItems(false)}
      />

      {editingId && (
        <NewPostModal
          open
          itemId={editingId}
          lang="ru"
          onClose={() => setEditingId(null)}
          onCreated={handleEditCreated}
        />
      )}

      {composerOpen && (
        <NewPostModal
          open
          lang="ru"
          onClose={() => setComposerOpen(false)}
          onCreated={handleEditCreated}
        />
      )}
    </div>
  );
}
