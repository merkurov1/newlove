'use client';

import { useState } from 'react';

type FlowLinkFaviconProps = {
  /** Stored favicon from the parser, when the record carries one. */
  src?: string | null;
  /** Destination URL, used to derive the origin favicon for older records. */
  url?: string | null;
  className?: string;
};

function safeFaviconSource(
  src: string | null | undefined,
  url: string | null | undefined
): string | null {
  const candidate = src?.trim();

  if (candidate) {
    if (candidate.startsWith('/')) return candidate;

    try {
      const parsed = new URL(candidate);

      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Fall through to the derived origin favicon.
    }
  }

  // Records saved before favicons were stored (and every record that passes
  // through normalizeFlowItem, which does not carry the field) still get an
  // icon straight from the destination origin — no third-party service and
  // no migration. A missing icon simply hides itself on error.
  if (url) {
    try {
      const parsed = new URL(url);

      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return `${parsed.origin}/favicon.ico`;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/** Small source mark for link cards; renders nothing when unavailable. */
export default function FlowLinkFavicon({
  src,
  url,
  className = 'flow-link__favicon',
}: FlowLinkFaviconProps) {
  const [failed, setFailed] = useState(false);
  const source = safeFaviconSource(src, url);

  if (!source || failed) return null;

  return (
    /* Arbitrary external favicons cannot go through next/image host config. */
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={source}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
