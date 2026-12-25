'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { flowFontClassName } from '@/app/flow/fonts';

import {
  ImagePreview,
  LinkPreviewCard,
  ProcessingStatus,
  YouTubePreview,
} from './new-post/Previews';
import { useNewPostModal } from './new-post/useNewPostModal';
import ClassificationFields from './new-post/ClassificationFields';
import type { NewPostModalProps, SaveState } from './new-post/types';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  "[tabindex]:not([tabindex='-1'])",
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true'
  );
}

/**
 * Read a numeric CSS variable only when it is a real pixel length.
 * `--tg-viewport-height` defaults to `100dvh` in `app/main.css`, and
 * `parseFloat('100dvh')` silently yields `100`, which would clamp the
 * composer to a 100px strip outside Telegram. Non-px values must be ignored.
 */
function readPixelVariable(name: string): number {
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const match = /^(-?\d+(?:\.\d+)?)px$/i.exec(value);

  return match ? Number.parseFloat(match[1]) : 0;
}

function SaveStatus({ state }: { state: SaveState }) {
  const label =
    state === 'saved'
      ? 'Saved'
      : state === 'saving' || state === 'publishing' || state === 'creating'
        ? 'Saving…'
        : null;

  if (!label) return null;

  return (
    <span
      role="status"
      aria-live="polite"
      className="truncate text-[11px] uppercase leading-none tracking-[0.1em] text-[var(--mute-text)]"
    >
      {label}
    </span>
  );
}

export default function NewPostModal({
  open,
  onClose,
  onCreated,
  itemId,
  lang,
}: NewPostModalProps) {
  const {
    item,
    applyClassification,
    bodyMd,
    links,
    removeLink,
    retryLink,
    acceptLinkWithoutPreview,
    youtubeMetadata,
    removeYouTube,
    images,
    removeImage,
    handleImageUpload,
    saveState,
    error,
    isInitializing,
    isParsingLink,
    isParsingYouTube,
    isUploadingImage,
    isPublishing,
    isEditing,
    canSubmit,
    busy,
    fileRef,
    textareaRef,
    handleBodyChange,
    handlePaste,
    finish,
    handleClose,
  } = useNewPostModal({
    open,
    onClose,
    onCreated,
    itemId,
    lang,
  });

  const dialogRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const loading = isInitializing || !item;

  useEffect(() => {
    if (!open) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });

    // Safari does not shrink `dvh` for the on-screen keyboard. Follow the
    // visual viewport while open so the composer stays inside the visible area.
    // Telegram Mini Apps publish their own viewport height; use the smaller of
    // the two so neither a keyboard nor collapsing chrome can cover the panel.
    const syncViewportHeight = () => {
      const panel = dialogRef.current;

      if (!panel) return;

      const viewportHeight = window.visualViewport?.height || window.innerHeight;
      const telegramHeight = readPixelVariable('--tg-viewport-height');
      const height = Math.round(
        telegramHeight > 0
          ? Math.min(telegramHeight, viewportHeight)
          : viewportHeight
      );

      if (!Number.isFinite(height) || height <= 0) return;

      panel.style.setProperty('--pi-composer-height', `${height}px`);
      panel.style.setProperty(
        '--pi-composer-offset',
        `${Math.round(window.visualViewport?.offsetTop || 0)}px`
      );
    };

    syncViewportHeight();

    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', syncViewportHeight);
    visualViewport?.addEventListener('scroll', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.cancelAnimationFrame(frame);
      visualViewport?.removeEventListener('resize', syncViewportHeight);
      visualViewport?.removeEventListener('scroll', syncViewportHeight);
      window.removeEventListener('resize', syncViewportHeight);

      const restoreTarget = restoreFocusRef.current;
      restoreFocusRef.current = null;

      if (restoreTarget && restoreTarget.isConnected) {
        restoreTarget.focus({ preventScroll: true });
      }
    };
  }, [open, textareaRef]);

  // An edited item is disabled while it loads. Focus the writing area once it
  // becomes editable so the composer always opens as a writing surface.
  useEffect(() => {
    if (!open || loading) return;

    if (document.activeElement === textareaRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open, loading, textareaRef]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;

      const dialog = dialogRef.current;

      if (!dialog) return;

      const focusable = getFocusableElements(dialog);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const processingLabel = isUploadingImage
    ? 'Uploading image…'
    : isParsingYouTube
      ? 'Loading video…'
      : isParsingLink
        ? 'Loading link…'
        : null;

  const hasAttachments =
    Boolean(youtubeMetadata) || links.length > 0 || images.length > 0;
  const isRussian = (lang ?? '').toLowerCase().startsWith('ru');
  const placeholder = isRussian
    ? 'Мысль, ссылка, картинка'
    : 'A thought, a link, an image';

  return createPortal(
    <div
      className={`flow-d ${flowFontClassName} fixed inset-0 z-[9999] bg-[var(--bg)] text-[var(--ink)]`}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Edit Flow post' : 'New Flow post'}
        aria-busy={busy}
        tabIndex={-1}
        className="
          flex h-[var(--pi-composer-height,var(--tg-viewport-height,100dvh))]
          max-h-[var(--pi-composer-height,var(--tg-viewport-height,100dvh))]
          w-full translate-y-[var(--pi-composer-offset,0px)] flex-col
          bg-[var(--bg)] text-[var(--ink)] outline-none
        "
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 sm:px-10">
          <div className="mx-auto flex min-h-full w-full max-w-[36rem] flex-col pb-8 pt-[max(14vh,72px)]">
            <textarea
              ref={textareaRef}
              value={bodyMd}
              onChange={handleBodyChange}
              onPaste={handlePaste}
              disabled={loading || isPublishing}
              rows={8}
              aria-label="Post text"
              placeholder={placeholder}
              className="
                min-h-[10rem] w-full flex-1 resize-none appearance-none
                border-0 bg-transparent p-0 text-[1.25rem] font-light
                leading-[1.6] tracking-[-0.005em] text-[var(--ink)]
                caret-[var(--ink)] outline-none ring-0
                placeholder:italic placeholder:text-[var(--mute)]
                focus:outline-none focus:ring-0
                focus-visible:outline-none focus-visible:ring-0
                sm:min-h-[16rem] sm:text-[1.5rem]
              "
              style={{ fontFamily: 'var(--flow-serif)' }}
            />

            {hasAttachments && (
              <div className="mt-6 space-y-6" aria-label="Attachments">
                {youtubeMetadata && (
                  <YouTubePreview
                    metadata={youtubeMetadata}
                    url={
                      youtubeMetadata.video_id
                        ? `https://www.youtube.com/watch?v=${youtubeMetadata.video_id}`
                        : ''
                    }
                    onRemove={removeYouTube}
                  />
                )}

                {links.map((link) => (
                  <LinkPreviewCard
                    key={link.id}
                    preview={link.preview}
                    url={link.url}
                    status={link.status}
                    error={link.error}
                    onRemove={() => removeLink(link.id)}
                    onRetry={() => retryLink(link.id)}
                    onPublishWithoutPreview={() =>
                      acceptLinkWithoutPreview(link.id)
                    }
                  />
                ))}

                {images.length > 0 && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {images.map((image) => (
                      <ImagePreview
                        key={image.id}
                        src={image.url}
                        alt={image.name || 'Flow image'}
                        onRemove={() => removeImage(image.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {isEditing && itemId && item && (
              <ClassificationFields
                itemId={itemId}
                metadata={item.metadata}
                onSaved={applyClassification}
              />
            )}

            {error && (
              <p
                className="mt-4 text-xs leading-relaxed text-[var(--mute-text)]"
                role="alert"
              >
                {error}
              </p>
            )}
          </div>
        </div>

        <footer
          className="
            shrink-0 px-6
            pb-[max(16px,env(safe-area-inset-bottom),var(--tg-safe-area-bottom,0px))]
            pt-3 sm:px-10
          "
        >
          <div className="mx-auto flex w-full max-w-[36rem] items-center gap-5">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              tabIndex={-1}
              className="hidden"
              onChange={handleImageUpload}
            />

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy || loading}
              className="
                min-h-11 min-w-0 px-0 text-[11px] uppercase leading-none
                tracking-[0.1em] text-[var(--mute-text)] transition-colors
                hover:text-[var(--ink)] focus-visible:text-[var(--ink)]
                focus-visible:outline-none disabled:opacity-30
              "
            >
              Photo
            </button>

            <button
              type="button"
              onClick={() => {
                if (!busy) void handleClose();
              }}
              disabled={busy}
              className="
                min-h-11 min-w-0 px-0 text-[11px] uppercase leading-none
                tracking-[0.1em] text-[var(--mute-text)] transition-colors
                hover:text-[var(--ink)] focus-visible:text-[var(--ink)]
                focus-visible:outline-none disabled:opacity-30
              "
            >
              Close
            </button>

            <div className="ml-auto flex min-w-0 items-center gap-4">
              {processingLabel ? (
                <ProcessingStatus text={processingLabel} />
              ) : (
                <SaveStatus state={saveState} />
              )}

              <button
                type="button"
                onClick={() => void finish()}
                disabled={!canSubmit}
                className="
                  min-h-11 shrink-0 border-b border-current px-0 pb-0.5
                  text-[11px] uppercase leading-none tracking-[0.1em]
                  text-[var(--ink)] transition-colors focus-visible:outline-none
                  focus-visible:ring-1 focus-visible:ring-[var(--ink)]
                  focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--bg)]
                  disabled:cursor-not-allowed disabled:opacity-30
                "
              >
                {isPublishing ? 'Posting…' : isEditing ? 'Save' : 'Post'}
              </button>
            </div>
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}
