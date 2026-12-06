import { isIP } from 'node:net';
import dns from 'node:dns/promises';
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import {
  imdbCanonicalUrl,
  imdbTitleIdFromUrl,
  type ImdbMetadata,
} from './imdb';
import { resolveImdbMetadata } from './imdbMetadata';
import {
  extractYouTubeVideoId,
  isYouTubeUrl,
  resolveYouTube,
  type YouTubeMetadata,
} from './youtube';

const MAX_HTML_BYTES = 2_000_000;
const DNS_CACHE_TTL_MS = 5 * 60 * 1000;
const dnsCache = new Map<string, { expiresAt: number; addresses: string[] }>();

/**
 * Link preview fetching is an admin-only server capability. Even so, block
 * obvious SSRF targets: loopback, private networks, link-local/metadata
 * addresses, credentials in URLs, and unusual ports.
 *
 * DNS rebinding is not fully solved here; the route is admin-only and uses a
 * short timeout. If previews ever become public, resolve DNS and pin the IP.
 */
export function assertSafePublicUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed.');
  }

  if (url.username || url.password) {
    throw new Error('URLs with credentials are not allowed.');
  }

  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new Error('Only ports 80 and 443 are allowed.');
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home') ||
    hostname.endsWith('.lan') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Local and private hosts are not allowed.');
  }

  const version = isIP(hostname);

  if (version === 4 && isPrivateIpv4(hostname)) {
    throw new Error('Private network addresses are not allowed.');
  }

  if (version === 6 && isPrivateIpv6(hostname)) {
    throw new Error('Private network addresses are not allowed.');
  }

  return url;
}

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.').map(Number);

  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return true;
  }

  const [first, second, third] = parts;

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && third === 0) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function isPrivateIpv6(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(lower)) return true;
  if (lower.startsWith('ff')) return true;
  if (/^2001:db8(?::|$)/.test(lower)) return true;

  // IPv4-mapped IPv6 (including hex forms such as ::ffff:7f00:1) could
  // otherwise reach loopback/private IPv4 space.
  if (lower.startsWith('::ffff:')) return true;

  return false;
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);

  if (version === 4) return isPrivateIpv4(address);
  if (version === 6) return isPrivateIpv6(address);

  return true;
}

/**
 * Validate the DNS answers before fetching. Literal hosts are already covered
 * by `assertSafePublicUrl`; names must resolve exclusively to public addresses.
 * Redirect targets are checked through the same path on every hop.
 */
async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  const url = assertSafePublicUrl(rawUrl);
  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');

  if (isIP(hostname)) return url;

  const cached = dnsCache.get(hostname);

  if (cached && cached.expiresAt > Date.now()) {
    if (cached.addresses.some(isPrivateAddress)) {
      throw new Error('Private network addresses are not allowed.');
    }

    return url;
  }

  let addresses: Array<{ address: string; family: number }>;

  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve the destination host.');
  }

  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Error('Private network addresses are not allowed.');
  }

  if (dnsCache.size > 256) dnsCache.clear();

  dnsCache.set(hostname, {
    expiresAt: Date.now() + DNS_CACHE_TTL_MS,
    addresses: addresses.map((entry) => entry.address),
  });

  return url;
}

export type ParsedUrlProvider = 'youtube' | 'imdb' | 'web';

export type ParsedUrlResult = {
  url: string;
  canonical_url: string;
  isYouTube: boolean;
  provider: ParsedUrlProvider;
  domain: string;
  source?: string | null;
  title?: string | null;
  description?: string | null;
  image?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  site_name?: string | null;
  favicon?: string | null;
  videoId?: string | null;
  embedUrl?: string | null;
  youtube?: YouTubeMetadata | null;
  imdb?: ImdbMetadata | null;
};

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const BOT_FALLBACK_UA = 'Twitterbot/1.0';

/**
 * Fetch a public URL while validating every redirect target. Native fetch
 * follows redirects before application code can inspect them, which would
 * otherwise let a public host redirect the server into a private network.
 */
async function fetchSafePublicUrl(
  initialUrl: string,
  init: RequestInit,
  maxRedirects = 3
): Promise<Response> {
  let currentUrl = (await assertSafeRemoteUrl(initialUrl)).toString();

  for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
    const response = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    // Some callers provide lightweight fetch mocks without a status/headers
    // object. Native fetch always provides both, but treating an incomplete
    // mock as a final response keeps metadata parsing deterministic in tests.
    if (typeof response.status !== 'number' || response.status < 300 || response.status >= 400) {
      return response;
    }

    const location = response.headers?.get?.('location');
    if (!location) return response;
    if (redirect === maxRedirects) throw new Error('Too many redirects.');

    currentUrl = (
      await assertSafeRemoteUrl(new URL(location, currentUrl).toString())
    ).toString();
  }

  throw new Error('Too many redirects.');
}

/**
 * Read at most `maxBytes` of a text response. The Content-Length header is not
 * trusted: a streaming server can omit it or understate the real body size.
 */
async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers?.get?.('content-length') || 0);

  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('Source page is too large for a link preview.');
  }

  // Test doubles and a few non-standard runtimes expose only `text()`.
  if (!response.body || typeof response.body.getReader !== 'function') {
    return (await response.text()).slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Source page is too large for a link preview.');
      }

      parts.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }

  return new TextDecoder().decode(bytes);
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/^<|>$/g, '');
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function normalizeHostname(hostname: string): string {
  return hostname
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

/**
 * Publications whose own Open Graph site name is not a stable display name.
 * The English Art Newspaper sends "The Art Newspaper - International art news
 * and events" while its Russian edition uses a separate domain. Matching on
 * the resolved hostname (never on the article title) keeps the source label
 * stable across www/non-www URLs, redirects and pages without OG metadata.
 */
const KNOWN_PUBLICATIONS: ReadonlyArray<{ domain: string; name: string }> = [
  { domain: 'theartnewspaper.com', name: 'The Art Newspaper' },
  { domain: 'theartnewspaper.ru', name: 'The Art Newspaper Russia' },
  { domain: 'imdb.com', name: 'IMDb' },
];

function publicationForHostname(hostname: string | null | undefined): string | null {
  const normalized = normalizeHostname(hostname ?? '');
  if (!normalized) return null;

  const match = KNOWN_PUBLICATIONS.find(
    ({ domain }) => normalized === domain || normalized.endsWith(`.${domain}`)
  );

  return match?.name ?? null;
}

function hostnameForUrl(value: string, fallback: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return fallback;
  }
}

function faviconFor(domain: string, isMedium: boolean): string {
  return isMedium
    ? 'https://medium.com/favicon.ico'
    : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

function canonicalUrlFromDocument(
  $: cheerio.CheerioAPI,
  finalUrl: string
): string | null {
  const declared =
    $('link[rel~="canonical"]').first().attr('href')?.trim() ||
    $('meta[property="og:url"]').attr('content')?.trim();

  if (!declared) return null;

  try {
    const candidate = new URL(declared, finalUrl);
    if (candidate.protocol !== 'http:' && candidate.protocol !== 'https:') {
      return null;
    }

    // The canonical URL is returned to the client as a preview link. Reuse the
    // same public-host guard as the fetch path, but never follow this URL.
    assertSafePublicUrl(candidate.toString());
    candidate.hash = '';
    return candidate.toString();
  } catch {
    return null;
  }
}

function isMediumHost(host: string): boolean {
  const lower = normalizeHostname(host);
  return lower === 'medium.com' || lower.endsWith('.medium.com');
}

function fallbackPreview(url: string, hostname: string): ParsedUrlResult {
  const domain = normalizeHostname(hostname);
  const isMedium = isMediumHost(hostname);
  const siteName =
    publicationForHostname(hostname) ?? (isMedium ? 'Medium' : domain);

  return {
    url,
    canonical_url: url,
    isYouTube: false,
    provider: 'web',
    domain,
    source: siteName,
    site_name: siteName,
    title: siteName,
    favicon: faviconFor(domain, isMedium),
  };
}

async function fetchMediumRssFallback(
  urlStr: string,
  host: string
): Promise<ParsedUrlResult | null> {
  try {
    let username: string | null = null;
    let postId: string | null = null;

    if (host === 'medium.com' || host === 'www.medium.com') {
      const matchUser = urlStr.match(/\/@([a-zA-Z0-9_.-]+)/);
      if (matchUser) username = matchUser[1];
      const matchP = urlStr.match(/\/p\/([a-f0-9]+)/i);
      if (matchP) postId = matchP[1];
    } else if (host.endsWith('.medium.com')) {
      username = host.replace(/\.medium\.com$/, '');
    }

    const matchPost = urlStr.match(/-([a-f0-9]{8,12})(?:\/|\?|$)/i);
    if (matchPost) postId = matchPost[1];

    const targetUser = username || 'merkurov';
    const feedUrl = `https://medium.com/feed/@${targetUser}`;
    const parser = new Parser();
    const feed = await parser.parseURL(feedUrl);

    if (postId && Array.isArray(feed.items)) {
      const item = feed.items.find((it) =>
        Boolean((it.guid && it.guid.includes(postId!)) || (it.link && it.link.includes(postId!)))
      );
      if (item) {
        const content = (item as any)['content:encoded'] || item.content || '';
        const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
        return {
          url: item.link || urlStr,
          canonical_url: item.link || urlStr,
          isYouTube: false,
          provider: 'web',
          domain: host,
          source: 'Medium',
          title: item.title || null,
          description:
            (item.contentSnippet || content.replace(/<[^>]*>/g, '')).slice(0, 300) || null,
          image: imgMatch ? imgMatch[1] : null,
          site_name: 'Medium',
          favicon: 'https://medium.com/favicon.ico',
        };
      }
    }

    if (feed.title) {
      return {
        url: urlStr,
        canonical_url: urlStr,
        isYouTube: false,
        provider: 'web',
        domain: host,
        source: 'Medium',
        title: feed.title,
        description: feed.description || null,
        site_name: 'Medium',
        favicon: 'https://medium.com/favicon.ico',
      };
    }
  } catch (err) {
    console.warn('[parseUrl] Medium RSS fallback failed:', err);
  }
  return null;
}

/** Invalid or non-public input. Routes translate this into a generic 400. */
export class PreviewUrlError extends Error {
  constructor() {
    super('Invalid or non-public URL.');
    this.name = 'PreviewUrlError';
  }
}

export async function parseUrl(rawUrl: string): Promise<ParsedUrlResult> {
  const normalized = normalizeUrl(rawUrl);
  let parsedUrl: URL;

  try {
    parsedUrl = assertSafePublicUrl(normalized);
  } catch {
    throw new PreviewUrlError();
  }

  const domain = normalizeHostname(parsedUrl.hostname);
  const isMedium = isMediumHost(parsedUrl.hostname);

  // 1. IMDb title URLs use IMDb's structured suggestion service. IMDb's own
  // HTML is protected by a WAF, so page scraping is never the primary source.
  const imdbTitleId = imdbTitleIdFromUrl(normalized);

  if (imdbTitleId) {
    const imdb = await resolveImdbMetadata(imdbTitleId);

    if (imdb) {
      return {
        url: imdb.url,
        canonical_url: imdb.url,
        isYouTube: false,
        provider: 'imdb',
        domain: 'imdb.com',
        source: 'IMDb',
        title: imdb.title,
        description: imdb.description,
        image: imdb.poster,
        image_width: null,
        image_height: null,
        site_name: 'IMDb',
        favicon: faviconFor('imdb.com', false),
        imdb,
      };
    }

    return {
      ...fallbackPreview(imdbCanonicalUrl(imdbTitleId), 'imdb.com'),
      canonical_url: imdbCanonicalUrl(imdbTitleId),
      provider: 'imdb',
      source: 'IMDb',
    };
  }

  // 2. Check if it's a YouTube link
  if (isYouTubeUrl(normalized)) {
    try {
      const ytInfo = await resolveYouTube(normalized);
      if (ytInfo) {
        return {
          url: ytInfo.canonicalUrl,
          canonical_url: ytInfo.canonicalUrl,
          isYouTube: true,
          provider: 'youtube',
          domain: 'youtube.com',
          source: 'YouTube',
          title: ytInfo.metadata.title,
          description: ytInfo.metadata.author_name
            ? `Channel: ${ytInfo.metadata.author_name}`
            : null,
          image: ytInfo.metadata.thumbnail_url,
          image_width: ytInfo.metadata.thumbnail_width,
          image_height: ytInfo.metadata.thumbnail_height,
          site_name: 'YouTube',
          favicon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
          videoId: ytInfo.videoId,
          embedUrl: `https://www.youtube-nocookie.com/embed/${ytInfo.videoId}`,
          youtube: ytInfo.metadata,
        };
      }
    } catch (err) {
      console.warn('[parseUrl] YouTube resolution failed, falling back to basic extraction:', err);
    }

    const videoId = extractYouTubeVideoId(normalized);
    if (videoId) {
      const thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      return {
        url: `https://www.youtube.com/watch?v=${videoId}`,
        canonical_url: `https://www.youtube.com/watch?v=${videoId}`,
        isYouTube: true,
        provider: 'youtube',
        domain: 'youtube.com',
        source: 'YouTube',
        title: 'YouTube Video',
        image: thumbnail,
        image_width: 480,
        image_height: 360,
        site_name: 'YouTube',
        favicon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
        videoId,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        youtube: {
          video_id: videoId,
          title: 'YouTube Video',
          author_name: null,
          author_url: null,
          thumbnail_url: thumbnail,
          thumbnail_width: 480,
          thumbnail_height: 360,
          provider_name: 'YouTube',
        },
      };
    }
  }

  // 2. Generic Web Link: Fetch HTML & Parse OpenGraph tags
  try {
    let res: Response | null = null;

    try {
      res = await fetchSafePublicUrl(normalized, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8',
        },
        signal: AbortSignal.timeout(6000),
      });
    } catch (fetchErr) {
      console.warn('[parseUrl] First fetch attempt failed:', fetchErr);
    }

    // If blocked (403, 401, 5xx) or errored, retry with social bot UA (Twitterbot is widely whitelisted)
    if (!res || !res.ok) {
      try {
        res = await fetchSafePublicUrl(normalized, {
          headers: {
            'User-Agent': BOT_FALLBACK_UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(6000),
        });
      } catch (retryErr) {
        console.warn('[parseUrl] Bot fallback fetch attempt failed:', retryErr);
      }
    }

    if (!res || !res.ok) {
      if (isMedium) {
        const rssResult = await fetchMediumRssFallback(normalized, domain);
        if (rssResult) return rssResult;
      }

      return fallbackPreview(normalized, parsedUrl.hostname);
    }

    const finalUrl = res.url || normalized;
    const contentType = res.headers?.get?.('content-type') ?? '';

    // Preview extraction understands documents. A binary response (an image,
    // PDF or archive) still keeps its URL as a link, but parsing it as HTML
    // would only produce noise.
    if (
      contentType &&
      !/text\/html|application\/xhtml\+xml|application\/xml|text\/plain/i.test(contentType)
    ) {
      return fallbackPreview(finalUrl, parsedUrl.hostname);
    }

    // Guard against servers that omit or lie about Content-Length.
    const html = await readBoundedText(res, MAX_HTML_BYTES);
    const $ = cheerio.load(html);

    // Redirects and canonical tags are the source of truth for the publisher
    // identity. The requested URL may use a non-www host or tracking params,
    // while both Art Newspaper editions declare a www canonical URL.
    const canonicalUrl = canonicalUrlFromDocument($, finalUrl);
    const resolvedUrl = canonicalUrl || finalUrl;
    const resolvedHostname = hostnameForUrl(resolvedUrl, parsedUrl.hostname);
    const resolvedDomain = normalizeHostname(resolvedHostname);
    const resolvedIsMedium = isMediumHost(resolvedHostname);
    const recognizedResolvedPublication =
      publicationForHostname(resolvedHostname);

    const getMeta = (...selectors: string[]): string | null => {
      for (const sel of selectors) {
        const val = $(sel).attr('content')?.trim();
        if (val) return val;
      }
      return null;
    };

    const jsonLd = (() => {
      const values: unknown[] = [];

      $('script[type="application/ld+json"]').each((_, element) => {
        try {
          const parsed = JSON.parse($(element).text().trim());

          if (Array.isArray(parsed)) values.push(...parsed);
          else if (parsed && typeof parsed === 'object' && Array.isArray(parsed['@graph'])) {
            values.push(...parsed['@graph']);
          } else if (parsed && typeof parsed === 'object') {
            values.push(parsed);
          }
        } catch {
          // Malformed JSON-LD is ignored; Open Graph remains the fallback.
        }
      });

      return values.find((value) => {
        if (!value || typeof value !== 'object') return false;
        const type = (value as Record<string, unknown>)['@type'];
        const types = Array.isArray(type) ? type : [type];

        return types.some((entry) =>
          ['Article', 'NewsArticle', 'BlogPosting', 'WebPage', 'Movie', 'TVSeries', 'CreativeWork'].includes(
            String(entry)
          )
        );
      }) as Record<string, unknown> | undefined;
    })();

    const jsonLdText = (value: unknown): string | null =>
      typeof value === 'string' && value.trim() ? value.trim() : null;

    let title =
      getMeta(
        'meta[property="og:title"]',
        'meta[name="og:title"]',
        'meta[name="twitter:title"]',
        'meta[property="twitter:title"]'
      ) ||
      jsonLdText(jsonLd?.headline) ||
      jsonLdText(jsonLd?.name) ||
      $('title').first().text().trim() ||
      resolvedDomain;

    // For Medium, generic title `<title>Medium</title>` should fallback to article headline
    if (resolvedIsMedium && (!title || title.trim().toLowerCase() === 'medium')) {
      const articleHeadline =
        $('article h1').first().text().trim() || $('h1').first().text().trim();
      if (articleHeadline) {
        title = articleHeadline;
      }
    }

    const description =
      getMeta(
        'meta[property="og:description"]',
        'meta[name="og:description"]',
        'meta[name="twitter:description"]',
        'meta[property="twitter:description"]',
        'meta[name="description"]'
      ) ||
      jsonLdText(jsonLd?.description) ||
      null;

    const jsonLdImage =
      typeof jsonLd?.image === 'string'
        ? jsonLd.image
        : Array.isArray(jsonLd?.image)
          ? jsonLd.image[0]
          : jsonLd?.image && typeof jsonLd.image === 'object'
            ? (jsonLd.image as Record<string, unknown>).url
            : null;

    let image =
      getMeta(
        'meta[property="og:image"]',
        'meta[property="og:image:url"]',
        'meta[property="og:image:secure_url"]',
        'meta[name="og:image"]',
        'meta[name="twitter:image:src"]',
        'meta[name="twitter:image"]',
        'meta[property="twitter:image"]'
      ) ||
      jsonLdText(jsonLdImage as string | null) ||
      null;

    if (!image && resolvedIsMedium) {
      const firstImg = $('article img').first().attr('src') || $('img').first().attr('src');
      if (firstImg) image = firstImg;
    }

    if (image) {
      try {
        const candidate = new URL(image, resolvedUrl);

        image =
          candidate.protocol === 'http:' || candidate.protocol === 'https:'
            ? candidate.toString()
            : null;
      } catch {
        image = null;
      }
    }

    const imageWidth = Number(
      getMeta(
        'meta[property="og:image:width"]',
        'meta[name="twitter:image:width"]'
      ) || 0
    );
    const imageHeight = Number(
      getMeta(
        'meta[property="og:image:height"]',
        'meta[name="twitter:image:height"]'
      ) || 0
    );

    const site_name =
      (resolvedIsMedium ? 'Medium' : null) ||
      recognizedResolvedPublication ||
      getMeta('meta[property="og:site_name"]', 'meta[name="og:site_name"]') ||
      resolvedDomain;

    return {
      url: resolvedUrl,
      canonical_url: resolvedUrl,
      isYouTube: false,
      provider: 'web',
      domain: resolvedDomain,
      source: site_name,
      title,
      description,
      image,
      image_width: Number.isFinite(imageWidth) && imageWidth > 0 ? imageWidth : null,
      image_height: Number.isFinite(imageHeight) && imageHeight > 0 ? imageHeight : null,
      site_name,
      favicon: faviconFor(resolvedDomain, resolvedIsMedium),
    };
  } catch (error) {
    console.warn('[parseUrl] Fetching URL failed, returning fallback domain info:', error);

    if (isMedium) {
      const rssResult = await fetchMediumRssFallback(normalized, domain);
      if (rssResult) return rssResult;
    }

    return fallbackPreview(normalized, parsedUrl.hostname);
  }
}
