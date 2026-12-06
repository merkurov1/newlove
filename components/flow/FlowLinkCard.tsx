import Link from 'next/link';
import { ArrowRight, Send } from 'lucide-react';

import FlowImageComponent from './FlowImage';
import type { FlowLink } from '@/lib/flow/content';
import { flowLinkKind, internalFlowPath } from '@/lib/flow/linkKind';
import {
  imdbCanonicalUrl,
  imdbTitleIdFromUrl,
  imdbTypeLabel,
  type ImdbMetadata,
} from '@/lib/flow/imdb';

export type FlowLinkCardVariant = 'card' | 'row' | 'reader';

type FlowLinkCardProps = {
  link: FlowLink;
  /** The Flow publication this card belongs to. */
  itemHref: string;
  variant?: FlowLinkCardVariant;
};

function titleFor(link: FlowLink): string {
  return link.title || link.siteName || link.domain || link.url;
}

function domainFor(link: FlowLink): string {
  return link.siteName || link.domain || '';
}

function sourceLabel(domain: string, fallback: string): string {
  return domain || fallback;
}

function TelegramLinkCard({
  link,
  variant,
}: {
  link: FlowLink;
  variant: FlowLinkCardVariant;
}) {
  const title = titleFor(link);
  const reader = variant === 'reader';

  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      data-link-kind="telegram"
      data-variant={variant}
      className={`flow-link flow-link--telegram flow-link--${variant}`}
    >
      <span className="flow-link__text">
        <span className="flow-link__eyebrow">
          <Send size={11} strokeWidth={1.8} aria-hidden="true" />
          Telegram
        </span>
        <span className="flow-link__title">{title}</span>
        {reader && link.description ? (
          <span className="flow-link__description">{link.description}</span>
        ) : null}
        <span className="flow-link__source">Telegram ↗</span>
      </span>

      {link.image ? (
        <span className="flow-link__media" aria-hidden="true">
          <FlowImageComponent
            src={link.image}
            alt=""
            aspectRatio="4 / 3"
            sizes={reader ? '(max-width: 640px) 100vw, 160px' : '112px'}
            transformWidth={320}
          />
        </span>
      ) : null}
    </a>
  );
}

function InternalLinkCard({
  link,
  variant,
}: {
  link: FlowLink;
  variant: FlowLinkCardVariant;
}) {
  const href = internalFlowPath(link.url);
  const title = titleFor(link);
  const domain = sourceLabel(domainFor(link), 'merkurov.love');
  const reader = variant === 'reader';

  if (!href) {
    return <ExternalLinkCard link={link} itemHref={link.url} variant={variant} />;
  }

  return (
    <Link
      href={href}
      data-link-kind="internal"
      data-variant={variant}
      className={`flow-link flow-link--internal flow-link--${variant}`}
    >
      <span className="flow-link__text">
        <span className="flow-link__eyebrow">
          <ArrowRight size={11} strokeWidth={1.8} aria-hidden="true" />
          {domain}
        </span>
        <span className="flow-link__title">{title}</span>
        {reader && link.description ? (
          <span className="flow-link__description">{link.description}</span>
        ) : null}
        <span className="flow-link__source">{domain} →</span>
      </span>

      {link.image ? (
        <span className="flow-link__media" aria-hidden="true">
          <FlowImageComponent
            src={link.image}
            alt=""
            aspectRatio="4 / 3"
            sizes={reader ? '(max-width: 640px) 100vw, 160px' : '112px'}
            transformWidth={320}
          />
        </span>
      ) : null}
    </Link>
  );
}

function ExternalLinkCard({ link, itemHref, variant }: FlowLinkCardProps) {
  const domain = domainFor(link);
  const title = titleFor(link);
  const label = sourceLabel(domain, 'Source');
  const reader = variant === 'reader';

  return (
    <div
      data-link-kind="external"
      data-variant={variant}
      className={`flow-link flow-link--external flow-link--${variant}`}
    >
      <div className="flow-link__text">
        <span className="flow-link__eyebrow">{label}</span>

        <Link href={itemHref} className="flow-link__title flow-link__title--link">
          {title}
        </Link>

        {link.description && (reader || variant === 'card') ? (
          <Link href={itemHref} className="flow-link__description">
            {link.description}
          </Link>
        ) : null}

        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flow-link__source"
          onClick={(event) => event.stopPropagation()}
        >
          {label} ↗
        </a>
      </div>

      {link.image ? (
        <Link
          href={itemHref}
          tabIndex={-1}
          aria-hidden="true"
          className="flow-link__media"
        >
          <FlowImageComponent
            src={link.image}
            alt=""
            aspectRatio="4 / 3"
            sizes={reader ? '(max-width: 640px) 100vw, 180px' : '128px'}
            transformWidth={320}
          />
        </Link>
      ) : null}
    </div>
  );
}

function fallbackImdbMetadata(link: FlowLink): ImdbMetadata | null {
  const id = imdbTitleIdFromUrl(link.url);

  if (!id) return null;

  const type = imdbTypeLabel(null);

  return {
    id,
    url: imdbCanonicalUrl(id),
    title: link.title,
    year: null,
    endYear: null,
    type: null,
    typeLabel: type,
    rating: null,
    poster: link.image,
    description: link.description,
  };
}

function yearLabel(metadata: ImdbMetadata): string | null {
  if (!metadata.year) return null;

  return metadata.endYear && metadata.endYear !== metadata.year
    ? `${metadata.year}–${metadata.endYear}`
    : String(metadata.year);
}

/**
 * A curated IMDb reference: compact poster, editorial type hierarchy and no
 * commerce affordances. Missing rating or description simply removes a line;
 * every value shown comes from the provider or the stored preview.
 */
function ImdbCard({ link, variant }: { link: FlowLink; variant: FlowLinkCardVariant }) {
  const metadata = link.imdb ?? fallbackImdbMetadata(link);
  const id = metadata?.id ?? imdbTitleIdFromUrl(link.url);

  if (!metadata || !id) {
    return <ExternalLinkCard link={link} itemHref={link.url} variant={variant} />;
  }

  const title = metadata.title?.trim() || link.title?.trim() || 'IMDb title';
  const href = metadata.url || imdbCanonicalUrl(id);
  const type = metadata.typeLabel || imdbTypeLabel(metadata.type);
  const year = yearLabel(metadata);
  const rating =
    typeof metadata.rating === 'number' ? metadata.rating.toFixed(1) : null;
  const meta = [type, year].filter(Boolean).join(' · ');
  const description = metadata.description || link.description;
  const poster = metadata.poster || link.image;
  const reader = variant === 'reader';

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-link-kind="imdb"
      data-imdb-card
      data-imdb-id={id}
      data-variant={variant}
      aria-label={`Open ${title} on IMDb`}
      className={`flow-imdb flow-imdb--${variant}`}
    >
      <span className="flow-imdb__poster">
        {poster ? (
          <FlowImageComponent
            src={poster}
            alt=""
            aspectRatio="2 / 3"
            sizes={reader ? '112px' : variant === 'row' ? '48px' : '88px'}
            transformWidth={320}
          />
        ) : (
          <span className="flow-imdb__poster-empty" aria-hidden="true">
            IMDb
          </span>
        )}
      </span>

      <span className="flow-imdb__text">
        <span className="flow-imdb__eyebrow">
          <span>IMDb</span>
          {rating ? <span className="flow-imdb__rating">{rating}</span> : null}
        </span>

        <span className="flow-imdb__title">{title}</span>

        {meta ? <span className="flow-imdb__meta">{meta}</span> : null}

        {description && (reader || variant === 'card') ? (
          <span className="flow-imdb__description">{description}</span>
        ) : null}

        <span className="flow-imdb__source">
          {variant === 'row' ? 'IMDb' : 'View on IMDb'} ↗
        </span>
      </span>
    </a>
  );
}

export default function FlowLinkCard({
  link,
  itemHref,
  variant = 'card',
}: FlowLinkCardProps) {
  const kind = flowLinkKind(link.url);

  if (kind === 'telegram') return <TelegramLinkCard link={link} variant={variant} />;
  if (kind === 'internal') return <InternalLinkCard link={link} variant={variant} />;
  if (link.provider === 'imdb' || link.imdb || imdbTitleIdFromUrl(link.url)) {
    return <ImdbCard link={link} variant={variant} />;
  }

  return <ExternalLinkCard link={link} itemHref={itemHref} variant={variant} />;
}
