'use client';

import Image from 'next/image';
import FlowLinkCard from '../FlowLinkCard';
import { getDomain, isBareLinkPreview, isHttpUrl } from './utils';
import type {
  LinkPreview,
  LinkPreviewStatus,
  YouTubeMetadata,
} from './types';

function safeImageSource(value?: string | null): string | null {
  const candidate = value?.trim();

  if (!candidate) return null;
  if (candidate.startsWith('/')) return candidate;

  return isHttpUrl(candidate) ? candidate : null;
}

type ProcessingStatusProps = {
  text: string;
};

/**
 * A single quiet line for parsing/uploading. It lives in the fixed bottom row,
 * so it never inserts a block into the writing column or shifts attachments.
 */
export function ProcessingStatus({ text }: ProcessingStatusProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className="truncate text-[11px] uppercase leading-none tracking-[0.1em] text-[var(--mute-text)]"
    >
      {text}
    </span>
  );
}

type RemoveButtonProps = {
  label: string;
  onClick: () => void;
};

function RemoveButton({ label, onClick }: RemoveButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="
        flex h-8 w-8 min-h-0 min-w-0 shrink-0 items-center justify-center
        text-base leading-none text-[var(--mute)] transition-colors
        hover:text-[var(--ink)] focus-visible:text-[var(--ink)]
        focus-visible:outline-none
      "
    >
      ×
    </button>
  );
}

type YouTubePreviewProps = {
  metadata: YouTubeMetadata;
  url: string;
  onRemove?: () => void;
  removeLabel?: string;
};

export function YouTubePreview({
  metadata,
  url,
  onRemove,
  removeLabel = 'Remove video',
}: YouTubePreviewProps) {
  const domain = getDomain(url) || 'YouTube';
  const title = metadata.title?.trim();
  const safeUrl = isHttpUrl(url) ? url : undefined;
  const label = `Video · ${domain}`;

  return (
    <div
      data-attachment="youtube"
      className="flex min-h-9 w-full items-center gap-1 sm:max-w-[36rem]"
    >
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={title || label}
        className="
          min-w-0 flex-1 truncate py-1 text-xs leading-tight
          text-[var(--mute-text)] transition-colors hover:text-[var(--ink)]
          focus-visible:text-[var(--ink)] focus-visible:outline-none
        "
      >
        {label}
      </a>

      {onRemove ? (
        <RemoveButton label={removeLabel} onClick={onRemove} />
      ) : null}
    </div>
  );
}

type LinkPreviewCardProps = {
  preview: LinkPreview;
  url: string;
  /** Parser state for this attachment; derived from the preview when omitted. */
  status?: LinkPreviewStatus;
  /** Parser failure message, shown in the `error` state. */
  error?: string | null;
  onRemove?: () => void;
  removeLabel?: string;
  onRetry?: () => void;
  onPublishWithoutPreview?: () => void;
};

const STATUS_LABEL: Record<LinkPreviewStatus, string> = {
  loading: 'Loading link preview…',
  ready: 'Preview ready',
  partial: 'Only the domain could be read',
  error: 'Preview failed',
  fallback: 'Publishing without preview',
};

/**
 * Skeleton in the exact shape of the published card, so the composer does
 * not jump when the preview lands.
 */
function LinkPreviewSkeleton({ domain }: { domain: string }) {
  return (
    <div className="flow-link-skeleton" aria-hidden="true">
      <div className="flow-link-skeleton__media" />
      <div className="flow-link-skeleton__text">
        <span className="flow-link-skeleton__line flow-link-skeleton__line--eyebrow" />
        <span className="flow-link-skeleton__line flow-link-skeleton__line--title" />
        <span className="flow-link-skeleton__line flow-link-skeleton__line--title-short" />
        <span className="flow-link-skeleton__line flow-link-skeleton__line--body" />
        <span className="flow-link-skeleton__domain">{domain}</span>
      </div>
    </div>
  );
}

function PreviewAction({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="
        min-h-8 px-0 text-[11px] uppercase leading-none tracking-[0.1em]
        text-[var(--mute-text)] underline decoration-[var(--ln)]
        underline-offset-4 transition-colors hover:text-[var(--ink)]
        focus-visible:text-[var(--ink)] focus-visible:outline-none
      "
    >
      {label}
    </button>
  );
}

/**
 * The attached link exactly as it will publish: the same FlowLinkCard the
 * feed and reader render, preceded by one honest status line — loading
 * skeleton, ready, domain-only, or a parser failure with retry and an
 * explicit "publish without preview" way out. Publishing is never blocked
 * by the parser; the URL is attached from the first moment.
 */
export function LinkPreviewCard({
  preview,
  url,
  status,
  error,
  onRemove,
  removeLabel = 'Remove link',
  onRetry,
  onPublishWithoutPreview,
}: LinkPreviewCardProps) {
  const domain = preview.domain?.trim() || getDomain(url) || '';
  const resolvedStatus: LinkPreviewStatus =
    status ?? (isBareLinkPreview(preview, url) ? 'partial' : 'ready');
  const rawTitle = preview.title?.trim();
  const title = rawTitle && rawTitle !== url.trim() ? rawTitle : null;
  const showActions =
    (resolvedStatus === 'error' || resolvedStatus === 'partial') &&
    Boolean(onRetry || onPublishWithoutPreview);
  // Never render an unsafe destination as a clickable card.
  const safeUrl = isHttpUrl(url) ? url : null;

  return (
    <div
      data-attachment="link"
      data-preview-state={resolvedStatus}
      aria-busy={resolvedStatus === 'loading'}
      className="w-full sm:max-w-[36rem]"
    >
      <div className="flex min-h-8 items-center gap-2">
        <span
          className="
            min-w-0 flex-1 truncate text-[11px] uppercase leading-none
            tracking-[0.1em] text-[var(--mute-text)]
          "
        >
          <span
            aria-hidden="true"
            className={
              resolvedStatus === 'ready'
                ? 'text-[var(--ink)]'
                : 'text-[var(--mute)]'
            }
          >
            {resolvedStatus === 'loading'
              ? '◌ '
              : resolvedStatus === 'ready'
                ? '● '
                : resolvedStatus === 'error'
                  ? '✕ '
                  : '◐ '}
          </span>
          {STATUS_LABEL[resolvedStatus]}
        </span>

        {onRemove ? (
          <RemoveButton label={removeLabel} onClick={onRemove} />
        ) : null}
      </div>

      {resolvedStatus === 'loading' ? (
        <LinkPreviewSkeleton domain={domain || url} />
      ) : !safeUrl ? (
        <p className="text-sm text-[var(--mute-text)]">{title || url}</p>
      ) : (
        <FlowLinkCard
          variant="card"
          hrefMode="external"
          itemHref={url}
          link={{
            url,
            title,
            description: preview.description?.trim() || null,
            image: preview.image?.trim() || null,
            siteName: preview.site_name?.trim() || null,
            domain: domain || null,
            favicon: preview.favicon?.trim() || null,
            provider: preview.provider,
            imdb: preview.imdb ?? null,
            inBody: false,
          }}
        />
      )}

      {resolvedStatus === 'error' || resolvedStatus === 'partial' ? (
        <div className="mt-2">
          <p
            className="text-xs leading-relaxed text-[var(--mute-text)]"
            role={resolvedStatus === 'error' ? 'alert' : undefined}
          >
            {resolvedStatus === 'error'
              ? `${error?.trim() || 'Could not load link preview.'} The link itself is attached and will publish as-is.`
              : 'The page gave up no title, description or image. The link itself is attached and will publish as-is.'}
          </p>

          {showActions ? (
            <div className="flex flex-wrap items-center gap-x-5">
              {onRetry ? (
                <PreviewAction label="Retry preview" onClick={onRetry} />
              ) : null}
              {onPublishWithoutPreview ? (
                <PreviewAction
                  label="Publish without preview"
                  onClick={onPublishWithoutPreview}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type ImagePreviewProps = {
  src: string;
  alt?: string;
  onRemove?: () => void;
  removeLabel?: string;
};

/**
 * A 76px thumbnail keeps photos identifiable without displacing the writing
 * surface. Clicking the thumbnail removes the attachment; there is no icon.
 */
export function ImagePreview({
  src,
  alt = 'Selected image',
  onRemove,
  removeLabel = 'Remove image',
}: ImagePreviewProps) {
  const source = safeImageSource(src);
  const label = removeLabel || `Remove ${alt}`;

  const thumbnail = (
    <span className="relative block h-[76px] w-[76px] overflow-hidden bg-[var(--ln)]">
      {source ? (
        <Image
          src={source}
          alt={alt}
          fill
          sizes="76px"
          className="object-cover"
          unoptimized
        />
      ) : null}
    </span>
  );

  if (!onRemove) {
    return (
      <div data-attachment="image" title={alt}>
        {thumbnail}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-attachment="image"
      title={alt}
      aria-label={label}
      onClick={onRemove}
      className="
        block h-[76px] w-[76px] min-h-0 min-w-0 shrink-0 overflow-hidden
        p-0 opacity-100 transition-opacity hover:opacity-80
        focus-visible:outline focus-visible:outline-1
        focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]
      "
    >
      {thumbnail}
    </button>
  );
}
