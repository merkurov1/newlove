'use client';

import Link from 'next/link';
import { useEffect, useRef, type CSSProperties } from 'react';

import FlowImageComponent from '@/components/flow/FlowImage';
import FlowLinkCard from '@/components/flow/FlowLinkCard';
import { internalFlowPath } from '@/lib/flow/linkKind';

import { mediaMatches } from './media';

import {
  FLOW_KIND,
  flowItemDate,
  flowItemHref,
  flowPostKind,
  flowTypeLabel,
  type FlowImage,
  type FlowLink,
  type FlowPostKind,
  type FlowPostProps,
} from './types';

const REVEAL = {
  title: '120ms',
  body: '260ms',
  media: '260ms',
  link: '400ms',
  source: '520ms',
  meta: '900ms',
} as const;

function reveal(delay: string): CSSProperties {
  return { '--reveal-delay': delay } as CSSProperties;
}

function paragraphsOf(text: string, limit: number): string[] {
  return text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, limit);
}

function domainOf(value: string | null | undefined): string {
  if (!value) return '';

  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function containerClass(kind: FlowPostKind): string {
  switch (kind) {
    case 'note':
      return 'flow-post__inner flow-post__inner--note';
    case 'essay':
      return 'flow-post__inner flow-post__inner--essay';
    case 'photo':
      return 'flow-post__inner flow-post__inner--photo';
    case 'link':
      return 'flow-post__inner flow-post__inner--link';
    case 'mixed':
      return 'flow-post__inner flow-post__inner--mixed';
    case 'video':
      return 'flow-post__inner flow-post__inner--video';
    default:
      return 'flow-post__inner';
  }
}

function imageAlt(image: FlowImage, index: number): string {
  return image.caption || image.alt || 'Photograph from Flow by Anton Merkurov';
}

function imageRatio(image: FlowImage, fallback: string): string {
  return image.width && image.height ? `${image.width} / ${image.height}` : fallback;
}

function PhotoMedia({ images, href }: { images: FlowImage[]; href: string }) {
  if (images.length === 0) return null;

  if (images.length === 1) {
    const image = images[0];

    return (
      <Link
        href={href}
        className="flow-post__media flow-post__media--single"
        data-media
        data-reveal
        style={reveal(REVEAL.media)}
      >
        <FlowImageComponent
          src={image.url}
          alt={imageAlt(image, 0)}
          aspectRatio={imageRatio(image, '3 / 2')}
          objectFit="cover"
          sizes="(max-width: 768px) 100vw, 900px"
        />
      </Link>
    );
  }

  return (
    <div
      className="flow-post__diptych"
      data-media
      data-reveal
      style={reveal(REVEAL.media)}
    >
      {images.slice(0, 2).map((image, index) => (
        <Link key={`${image.url}-${index}`} href={href} className="flow-post__diptych-item">
          <FlowImageComponent
            src={image.url}
            alt={imageAlt(image, index)}
            aspectRatio={imageRatio(image, '4 / 5')}
            objectFit="cover"
            sizes="(max-width: 640px) 50vw, 440px"
          />
        </Link>
      ))}
    </div>
  );
}

function MixedMedia({ image, href }: { image: FlowImage; href: string }) {
  return (
    <Link
      href={href}
      className="flow-post__media flow-post__media--mixed"
      data-media
      data-reveal
      style={reveal(REVEAL.media)}
    >
      <FlowImageComponent
        src={image.url}
        alt={imageAlt(image, 0)}
        aspectRatio={imageRatio(image, '3 / 2')}
        objectFit="cover"
        sizes="(max-width: 768px) 100vw, 640px"
      />
    </Link>
  );
}

function SourceLink({
  url,
  label,
  delay = REVEAL.source,
}: {
  url: string;
  label: string;
  delay?: string;
}) {
  const internal = internalFlowPath(url);
  const className = 'flow-post__source';
  const style = reveal(delay);

  if (internal) {
    return (
      <Link href={internal} className={className} data-reveal style={style}>
        {label}
      </Link>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      data-reveal
      style={style}
    >
      {label}
    </a>
  );
}

/**
 * Attached links render as the same large plate the composer previewed and
 * the reader shows. The author's own text stays above the card as a comment;
 * the card itself carries the destination's title, image and source.
 */
function LinkCards({
  body,
  links,
  itemHref,
}: {
  body: string;
  links: FlowLink[];
  itemHref: string;
}) {
  if (!body && links.length === 0) return null;

  return (
    <div data-reveal style={reveal(REVEAL.link)}>
      {body && <p className="flow-post__text flow-post__text--link">{body}</p>}

      {links.length > 0 && (
        <div className="flow-post__link-cards">
          {links.map((link) => (
            <FlowLinkCard
              key={link.url}
              link={link}
              itemHref={itemHref}
              variant="card"
            />
          ))}
        </div>
      )}
    </div>
  );
}

function VideoBody({
  video,
  body,
  itemHref,
}: {
  video: {
    url: string;
    title: string | null;
    author: string | null;
    thumbnail: string | null;
    provider: 'youtube' | 'other';
  };
  body: string;
  itemHref: string;
}) {
  const domain =
    video.provider === 'youtube' ? 'YouTube' : domainOf(video.url) || 'Video';

  return (
    <div className="flow-post__link-grid flow-post__link-grid--video">
      <div className="flow-post__link-copy">
        {body && <p className="flow-post__text flow-post__text--link">{body}</p>}
        {video.author && <p className="flow-post__author">{video.author}</p>}
        <SourceLink url={video.url} label={`Watch · ${domain} ↗`} />
      </div>

      {video.thumbnail && (
        <Link href={itemHref} className="flow-post__link-media" data-media>
          <FlowImageComponent
            src={video.thumbnail}
            alt={video.title || ''}
            aspectRatio="4 / 3"
            objectFit="cover"
            sizes="(max-width: 720px) 100vw, 260px"
          />
        </Link>
      )}
    </div>
  );
}

export default function FlowPost({ item, admin, onEdit, onDelete }: FlowPostProps) {
  const kind = flowPostKind(item);
  const href = flowItemHref(item);
  const date = flowItemDate(item);
  const images = item.images ?? [];
  const videos = item.videos ?? [];
  const links = (item.links ?? []).filter((link) => !link.inBody);
  const link = links[0] ?? null;
  const video = videos[0] ?? null;
  const body = (item.bodyExcerpt || item.bodyText || '').trim();
  // A link card carries the destination's own title, so the post heading
  // only appears when the author saved a distinct title of their own.
  const title =
    kind === 'link'
      ? item.title && item.title.trim() !== (link?.title ?? '').trim()
        ? item.title
        : ''
      : item.showTitle && item.title
        ? item.title
        : kind === 'video'
          ? item.title || video?.title || ''
          : '';
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = articleRef.current;
    if (!node) return;

    const reduced = mediaMatches('(prefers-reduced-motion: reduce)');

    if (reduced) {
      node.classList.add('is-visible');
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      node.classList.add('is-visible');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;

        const tall = entry.boundingClientRect.height > window.innerHeight * 1.2;
        const threshold = tall ? 0.08 : 0.4;

        if (entry.isIntersecting && entry.intersectionRatio >= threshold) {
          node.classList.add('is-visible');
          observer.disconnect();
        }
      },
      { threshold: [0, 0.08, 0.4, 0.55] }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A publication taller than the viewport must stay free to scroll. It keeps
  // its full height but stops acting as a mandatory snap point.
  useEffect(() => {
    const node = articleRef.current;
    if (!node) return;

    const measure = () => {
      const tall = node.offsetHeight > window.innerHeight * 1.05;
      if (tall) node.dataset.tall = 'true';
      else delete node.dataset.tall;
    };

    measure();

    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(node);
    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const typeLabel = flowTypeLabel(item, kind);

  return (
    <article
      ref={articleRef}
      className={`flow-post flow-post--${kind}`}
      data-flow-entry-id={item.id}
      data-content-type={item.contentType || item.type}
      data-flow-kind={kind}
    >
      <div className={containerClass(kind)}>
        <p className="flow-post__meta" data-reveal style={reveal(REVEAL.meta)}>
          {date && (
            <time dateTime={item.published_at || item.created_at || undefined}>{date}</time>
          )}
          {date && <span aria-hidden="true"> · </span>}
          <span>{typeLabel}</span>

          {admin && (
            <span className="flow-post__admin">
              <button type="button" onClick={onEdit} title="Edit" aria-label="Edit post">
                Edit
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete"
                aria-label="Delete post"
              >
                Delete
              </button>
            </span>
          )}
        </p>

        {kind === 'photo' && <PhotoMedia images={images} href={href} />}
        {kind === 'mixed' && images[0] && <MixedMedia image={images[0]} href={href} />}

        {title && (
          <h2
            className="flow-post__title"
            data-reveal
            style={reveal(kind === 'photo' ? REVEAL.source : REVEAL.title)}
          >
            <Link href={href}>{title}</Link>
          </h2>
        )}

        {kind === 'essay' && body && (
          <div className="flow-post__text flow-post__text--essay" data-reveal style={reveal(REVEAL.body)}>
            {paragraphsOf(body, FLOW_KIND.essayExcerptParagraphs).map((paragraph, part) => (
              <p key={part}>{paragraph}</p>
            ))}
          </div>
        )}

        {kind !== 'essay' &&
          kind !== 'photo' &&
          kind !== 'link' &&
          kind !== 'video' &&
          body && (
            <p className="flow-post__text" data-reveal style={reveal(REVEAL.body)}>
              {body}
            </p>
          )}

        {kind === 'link' && (
          <LinkCards body={body} links={links} itemHref={href} />
        )}

        {/* Attachments on other kinds were previously invisible in the
            feed; the same card now follows the text/media. Video posts keep
            their own body so the destination is not shown twice. */}
        {kind !== 'link' && kind !== 'video' && links.length > 0 && (
          <LinkCards body="" links={links} itemHref={href} />
        )}

        {kind === 'video' && video && (
          <VideoBody video={video} body={body} itemHref={href} />
        )}

        {kind === 'essay' && item.bodyTruncated && (
          <Link href={href} className="flow-post__more" data-reveal style={reveal(REVEAL.link)}>
            Read in full ↗
          </Link>
        )}

        {kind === 'photo' && images.length > 2 && (
          <Link href={href} className="flow-post__more" data-reveal style={reveal(REVEAL.link)}>
            +{images.length - 2} more
          </Link>
        )}
      </div>
    </article>
  );
}
