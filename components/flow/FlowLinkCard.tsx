import Link from 'next/link';
import { ArrowRight, Send } from 'lucide-react';

import FlowImageComponent from './FlowImage';
import FlowLinkFavicon from './FlowLinkFavicon';
import type { FlowLink } from '@/lib/flow/content';
import { flowLinkKind, internalFlowPath } from '@/lib/flow/linkKind';
import {
  imdbCanonicalUrl,
  imdbTitleIdFromUrl,
  imdbTypeLabel,
  type ImdbMetadata,
} from '@/lib/flow/imdb';

export type FlowLinkCardVariant = 'card' | 'row' | 'reader';

/**
 * A normalized link plus the favicon the parser stored, when the caller has
 * it. `normalizeFlowItem` does not carry `favicon`, so feed/reader records
 * simply omit it and the card derives the origin icon instead — existing
 * `metadata.link_preview` records need no migration either way.
 */
export type FlowLinkCardLink = FlowLink & { favicon?: string | null };

type FlowLinkCardProps = {
  link: FlowLinkCardLink;
  /** The Flow publication this card belongs to. */
  itemHref: string;
  variant?: FlowLinkCardVariant;
  /**
   * Where the title and image lead. `item` (feed) opens the Flow post and
   * leaves the external jump to the source line; `external` (reader page,
   * composer preview) opens the destination itself, so the composer shows
   * exactly the card that will be published.
   */
  hrefMode?: 'item' | 'external';
};

function titleFor(link: FlowLinkCardLink): string {
  return link.title || link.siteName || link.domain || link.url;
}

function domainFor(link: FlowLinkCardLink): string {
  return link.siteName || link.domain || '';
}

function sourceLabel(domain: string, fallback: string): string {
  return domain || fallback;
}

/** `Site name · domain`, collapsing to one label when they coincide. */
function eyebrowLabel(link: FlowLinkCardLink): string {
  const siteName = link.siteName?.trim();
  const domain = link.domain?.trim();

  if (siteName && domain && siteName.toLowerCase() !== domain.toLowerCase()) {
    return `${siteName} · ${domain}`;
  }

  return siteName || domain || 'Source';
}

type PlateProps = {
  link: FlowLinkCardLink;
  variant: FlowLinkCardVariant;
  kind: 'external' | 'telegram' | 'internal';
  /** Destination of the whole plate for telegram/internal; null for external. */
  plateHref: string | null;
  plateExternal: boolean;
  /** Destination of title/image for external plates. */
  titleHref: string;
  titleExternal: boolean;
  eyebrow: React.ReactNode;
  source: React.ReactNode;
};

/**
 * One editorial plate for every link family: a large cover image, a source
 * eyebrow with favicon, a serif title, the description and a source line.
 * Without an image the plate turns typographic — an oversized initial of
 * the domain sits behind the text instead of an empty grey box.
 */
function LinkPlate({
  link,
  variant,
  kind,
  plateHref,
  plateExternal,
  titleHref,
  titleExternal,
  eyebrow,
  source,
}: PlateProps) {
  const title = titleFor(link);
  const row = variant === 'row';
  const initial = (link.domain || domainFor(link) || title)
    .replace(/^www\./i, '')
    .charAt(0)
    .toUpperCase();
  const className = [
    'flow-link',
    `flow-link--${kind}`,
    `flow-link--${variant}`,
    link.image ? '' : 'flow-link--no-media',
  ]
    .filter(Boolean)
    .join(' ');

  const media = link.image ? (
    <span className="flow-link__media" aria-hidden="true">
      <FlowImageComponent
        src={link.image}
        alt=""
        aspectRatio={row ? '4 / 3' : '1.91 / 1'}
        sizes={
          row
            ? '112px'
            : variant === 'reader'
              ? '(max-width: 720px) 100vw, 680px'
              : '(max-width: 720px) 100vw, 760px'
        }
        transformWidth={row ? 320 : 1200}
      />
    </span>
  ) : null;

  const text = (
    <span className="flow-link__text">
      <span className="flow-link__eyebrow">{eyebrow}</span>
      {plateHref ? (
        <span className="flow-link__title">{title}</span>
      ) : titleExternal ? (
        <a
          href={titleHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flow-link__title flow-link__title--link"
        >
          {title}
        </a>
      ) : (
        <Link href={titleHref} className="flow-link__title flow-link__title--link">
          {title}
        </Link>
      )}
      {link.description && !row ? (
        <span className="flow-link__description">{link.description}</span>
      ) : null}
      {source}
    </span>
  );

  const inner = (
    <>
      {!link.image && !row && initial ? (
        <span className="flow-link__initial" aria-hidden="true">
          {initial}
        </span>
      ) : null}
      {row ? (
        <>
          {text}
          {media}
        </>
      ) : (
        <>
          {media}
          {text}
        </>
      )}
    </>
  );

  if (plateHref) {
    if (plateExternal) {
      return (
        <a
          href={plateHref}
          target="_blank"
          rel="noopener noreferrer"
          data-link-kind={kind}
          data-variant={variant}
          className={className}
        >
          {inner}
        </a>
      );
    }

    return (
      <Link
        href={plateHref}
        data-link-kind={kind}
        data-variant={variant}
        className={className}
      >
        {inner}
      </Link>
    );
  }

  const mediaLink = link.image ? (
    titleExternal ? (
      <a
        href={titleHref}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={-1}
        aria-hidden="true"
        className="flow-link__media-link"
      >
        {media}
      </a>
    ) : (
      <Link
        href={titleHref}
        tabIndex={-1}
        aria-hidden="true"
        className="flow-link__media-link"
      >
        {media}
      </Link>
    )
  ) : null;

  return (
    <div data-link-kind={kind} data-variant={variant} className={className}>
      {row ? (
        <>
          {text}
          {mediaLink}
        </>
      ) : (
        <>
          {mediaLink}
          {text}
        </>
      )}
      {!link.image && !row && initial ? (
        <span className="flow-link__initial" aria-hidden="true">
          {initial}
        </span>
      ) : null}
    </div>
  );
}

function TelegramLinkCard({
  link,
  variant,
}: {
  link: FlowLinkCardLink;
  variant: FlowLinkCardVariant;
}) {
  return (
    <LinkPlate
      link={link}
      variant={variant}
      kind="telegram"
      plateHref={link.url}
      plateExternal
      titleHref={link.url}
      titleExternal
      eyebrow={
        <>
          <Send size={11} strokeWidth={1.8} aria-hidden="true" />
          Telegram
        </>
      }
      source={<span className="flow-link__source">Telegram ↗</span>}
    />
  );
}

function InternalLinkCard({
  link,
  itemHref,
  variant = 'card',
  hrefMode,
}: FlowLinkCardProps) {
  const href = internalFlowPath(link.url);
  const domain = sourceLabel(domainFor(link), 'merkurov.love');

  if (!href) {
    return (
      <ExternalLinkCard
        link={link}
        itemHref={itemHref}
        variant={variant}
        hrefMode={hrefMode}
      />
    );
  }

  return (
    <LinkPlate
      link={link}
      variant={variant}
      kind="internal"
      plateHref={href}
      plateExternal={false}
      titleHref={href}
      titleExternal={false}
      eyebrow={
        <>
          <FlowLinkFavicon src={link.favicon} url={link.url} />
          <ArrowRight size={11} strokeWidth={1.8} aria-hidden="true" />
          {domain}
        </>
      }
      source={<span className="flow-link__source">{domain} →</span>}
    />
  );
}

function ExternalLinkCard({ link, itemHref, variant, hrefMode }: FlowLinkCardProps) {
  const label = sourceLabel(domainFor(link), 'Source');
  const external = hrefMode === 'external';

  return (
    <LinkPlate
      link={link}
      variant={variant ?? 'card'}
      kind="external"
      plateHref={null}
      plateExternal={false}
      titleHref={external ? link.url : itemHref}
      titleExternal={external}
      eyebrow={
        <>
          <FlowLinkFavicon src={link.favicon} url={link.url} />
          {eyebrowLabel(link)}
        </>
      }
      source={
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flow-link__source"
          onClick={(event) => event.stopPropagation()}
        >
          {label} ↗
        </a>
      }
    />
  );
}

function fallbackImdbMetadata(link: FlowLinkCardLink): ImdbMetadata | null {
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
 * A curated IMDb reference: large poster, editorial type hierarchy and no
 * commerce affordances. Missing rating or description simply removes a line;
 * every value shown comes from the provider or the stored preview.
 */
function ImdbCard({
  link,
  variant,
}: {
  link: FlowLinkCardLink;
  variant: FlowLinkCardVariant;
}) {
  const metadata = link.imdb ?? fallbackImdbMetadata(link);
  const id = metadata?.id ?? imdbTitleIdFromUrl(link.url);

  if (!metadata || !id) {
    return (
      <ExternalLinkCard
        link={link}
        itemHref={link.url}
        variant={variant}
        hrefMode="external"
      />
    );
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
            sizes={reader ? '160px' : variant === 'row' ? '56px' : '128px'}
            transformWidth={480}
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

        {description && variant !== 'row' ? (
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
  hrefMode = 'item',
}: FlowLinkCardProps) {
  const kind = flowLinkKind(link.url);

  if (kind === 'telegram') return <TelegramLinkCard link={link} variant={variant} />;
  if (kind === 'internal') {
    return (
      <InternalLinkCard
        link={link}
        itemHref={itemHref}
        variant={variant}
        hrefMode={hrefMode}
      />
    );
  }
  if (link.provider === 'imdb' || link.imdb || imdbTitleIdFromUrl(link.url)) {
    return <ImdbCard link={link} variant={variant} />;
  }

  return (
    <ExternalLinkCard
      link={link}
      itemHref={itemHref}
      variant={variant}
      hrefMode={hrefMode}
    />
  );
}
