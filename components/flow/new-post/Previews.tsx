'use client';

import Image from 'next/image';
import { getDomain, isHttpUrl } from './utils';
import type { LinkPreview, YouTubeMetadata } from './types';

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
  onRemove?: () => void;
  removeLabel?: string;
};

/**
 * One quiet receipt per attached destination. The full preview image and
 * description stay out of the composer; the serialized metadata is untouched
 * and still travels to the published post.
 */
export function LinkPreviewCard({
  preview,
  url,
  onRemove,
  removeLabel = 'Remove link',
}: LinkPreviewCardProps) {
  const domain = preview.domain?.trim() || getDomain(url) || '';
  const source = preview.site_name?.trim() || domain;
  const rawTitle = preview.title?.trim();
  const title = rawTitle && rawTitle !== url.trim() ? rawTitle : '';
  const previewUnavailable = Boolean(
    !preview.site_name?.trim() &&
      !preview.domain?.trim() &&
      !preview.description?.trim() &&
      !preview.image?.trim() &&
      !preview.favicon?.trim() &&
      !title
  );
  const label = [source, title].filter(Boolean).join(' · ') || url;
  const safeUrl = isHttpUrl(url) ? url : undefined;

  return (
    <div
      data-attachment="link"
      data-preview-state={previewUnavailable ? 'fallback' : 'complete'}
      className="flex min-h-9 w-full items-center gap-1 sm:max-w-[36rem]"
    >
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={label}
        className="
          min-w-0 flex-1 truncate py-1 text-xs leading-tight
          text-[var(--mute-text)] transition-colors hover:text-[var(--ink)]
          focus-visible:text-[var(--ink)] focus-visible:outline-none
        "
      >
        <span>{source || url}</span>
        {title ? (
          <>
            <span aria-hidden="true"> · </span>
            <span>{title}</span>
          </>
        ) : null}
      </a>

      {onRemove ? (
        <RemoveButton label={removeLabel} onClick={onRemove} />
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
