import { isIP } from 'node:net';
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import {
  extractYouTubeVideoId,
  isYouTubeUrl,
  resolveYouTube,
  type YouTubeMetadata,
} from './youtube';

const MAX_HTML_BYTES = 2_000_000;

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

  const [first, second] = parts;

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  );
}

function isPrivateIpv6(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(lower)) return true;

  // IPv4-mapped IPv6 (including hex forms such as ::ffff:7f00:1) could
  // otherwise reach loopback/private IPv4 space.
  if (lower.startsWith('::ffff:')) return true;

  return false;
}

/**
 * How much of the destination's public preview metadata was actually obtained.
 *
 * - `complete`   — the document (or the publisher's public feed) supplied the
 *                  article title, so the card is a real preview.
 * - `partial`    — some public fields are available but the source only exposes
 *                  a limited view (paywall/bot shell). Missing fields are never
 *                  invented.
 * - `unavailable`— nothing beyond the hostname could be read. The URL is still
 *                  attached, but the composer must label it as unavailable.
 */
export type ParsedUrlPreviewStatus = 'complete' | 'partial' | 'unavailable';

export type ParsedUrlResult = {
  url: string;
  isYouTube: boolean;
  domain: string;
  title?: string | null;
  description?: string | null;
  image?: string | null;
  site_name?: string | null;
  favicon?: string | null;
  /** Canonical URL declared by the page (or the publisher's clean article URL). */
  canonical_url?: string | null;
  /** Truthful preview state; never marks missing metadata as obtained. */
  preview_status?: ParsedUrlPreviewStatus;
  /** HTTP status of the page fetch when one was made. */
  http_status?: number | null;
  videoId?: string | null;
  embedUrl?: string | null;
  youtube?: YouTubeMetadata | null;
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
  let currentUrl = assertSafePublicUrl(initialUrl).toString();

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

    currentUrl = assertSafePublicUrl(new URL(location, currentUrl).toString()).toString();
  }

  throw new Error('Too many redirects.');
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
  { domain: 'ft.com', name: 'Financial Times' },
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

function canonicalUrlFromDocument($: cheerio.CheerioAPI, finalUrl: string): string | null {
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

function isFinancialTimesHost(hostname: string | null | undefined): boolean {
  const normalized = normalizeHostname(hostname ?? '');
  return normalized === 'ft.com' || normalized.endsWith('.ft.com');
}

/**
 * FT uses a generic document title for its bot/consent/paywall shells. The
 * shell is normally served with a 403, but CDN variants can return it with a
 * 200 as well. Such a title is not the article headline and must never be
 * presented as one — otherwise the composer shows "Security verification |
 * Financial Times" as if it were the story title.
 */
function isFinancialTimesNonArticleTitle(title: string): boolean {
  const lower = title.trim().toLowerCase();

  return (
    lower === 'financial times' ||
    lower === 'ft.com' ||
    /^(subscribe|sign in|log in|access denied|just a moment|attention required|are you a robot|security verification|verify you are (?:a )?human|checking your browser|complete the security|please (?:enable|turn on) javascript|too many requests)/i.test(
      lower
    )
  );
}

// Current FT article URLs end with a UUID; the legacy /cms/s/0/<uuid>.html
// archive URLs use the same identifier and can still be shared.
const FT_ARTICLE_ID =
  /(?:\/content\/|\/cms\/s\/\d+\/)([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\.html)?(?:\/|$)/i;
const FT_RSS_TIMEOUT_MS = 4_000;
const FT_RSS_CACHE_TTL_MS = 5 * 60_000;
/** Back off after FT rate-limits a feed instead of retrying on every preview. */
const FT_RSS_COOLDOWN_MS = 60_000;

/**
 * FT publishes public RSS feeds even when it challenges HTML requests from
 * cloud/datacenter addresses. The feeds carry the headline, standfirst, clean
 * article URL and (on some feeds) a thumbnail. They are the publisher's own
 * syndication surface, so reading them is not a paywall or bot-protection
 * bypass; they only ever expose metadata FT chose to publish publicly.
 *
 * The list stays deliberately short: every lookup fans out to these feeds and
 * FT rate-limits aggressive clients. `home` and `news` cover the front page
 * and most sections; `world`/`companies` catch section-only stories, while
 * `opinion` and `markets` carry the two busiest streams that are not always
 * mirrored on the front page.
 */
const FT_RSS_FEEDS = [
  'https://www.ft.com/rss/home',
  'https://www.ft.com/rss/news',
  'https://www.ft.com/rss/world',
  'https://www.ft.com/rss/companies',
  'https://www.ft.com/rss/opinion',
  'https://www.ft.com/rss/markets',
] as const;

/**
 * Extract the article UUID from an FT.com content URL. FT URLs do not carry a
 * readable slug, so the UUID is the only stable identity between an article URL
 * and the public feed entry.
 */
export function financialTimesArticleId(value: string): string | null {
  try {
    const url = new URL(value);
    if (!isFinancialTimesHost(url.hostname)) return null;

    const match = url.pathname.match(FT_ARTICLE_ID);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function financialTimesCanonicalUrl(articleId: string): string {
  return `https://www.ft.com/content/${articleId}`;
}

type PreviewStatusInput = {
  title?: string | null;
  description?: string | null;
  image?: string | null;
  /** True when the title came from the document itself, not the hostname. */
  hasDocumentTitle?: boolean;
  /** True when the publisher exposes only a locked/metered view. */
  restricted?: boolean;
};

function classifyPreviewStatus({
  title,
  description,
  image,
  hasDocumentTitle = false,
  restricted = false,
}: PreviewStatusInput): ParsedUrlPreviewStatus {
  const hasTitle = Boolean(hasDocumentTitle && title?.trim());
  const hasDescription = Boolean(description?.trim());
  const hasImage = Boolean(image?.trim());

  if (restricted) {
    return hasTitle || hasDescription || hasImage ? 'partial' : 'unavailable';
  }

  if (hasTitle) return 'complete';
  if (hasDescription || hasImage) return 'partial';
  return 'unavailable';
}

/**
 * FT marks locked/metered articles in the document itself. Detecting the
 * publisher's own signal keeps a paywalled headline from being presented as a
 * fully obtained preview.
 */
function isPaywalledDocument($: cheerio.CheerioAPI): boolean {
  const tier = [
    $('meta[property="article:content_tier"]').first().attr('content'),
    $('meta[name="article:content_tier"]').first().attr('content'),
    $('meta[property="og:article:content_tier"]').first().attr('content'),
    $('meta[name="content_tier"]').first().attr('content'),
    $('html').attr('data-content-tier'),
  ]
    .map((value) => value?.trim().toLowerCase())
    .find(Boolean);

  if (tier === 'locked' || tier === 'metered' || tier === 'registered') {
    return true;
  }

  return $('[data-paywall], [data-component="paywall"], [data-content-tier="locked"]').length > 0;
}

function decodeFeedText(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

type FinancialTimesFeedItem = {
  articleId: string;
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
};

type FinancialTimesFeedCache = {
  expiresAt: number;
  byArticleId: Map<string, FinancialTimesFeedItem>;
};

/**
 * Feed responses are cached per process. FT rate-limits repeated requests from
 * datacenter addresses (429), so re-reading every feed for each preview is
 * both slow and likely to turn a working preview into an "unavailable" one.
 */
const financialTimesFeedCache = new Map<string, FinancialTimesFeedCache>();
const financialTimesFeedPending = new Map<string, Promise<FinancialTimesFeedCache | null>>();
const financialTimesFeedBlockedUntil = new Map<string, number>();

/** Clears the process-local FT feed cache. Exposed for regression tests. */
export function resetFinancialTimesFeedCacheForTests(): void {
  financialTimesFeedCache.clear();
  financialTimesFeedPending.clear();
  financialTimesFeedBlockedUntil.clear();
}

function financialTimesItemId(guid: string, link: string): string | null {
  const fromLink = financialTimesArticleId(link);
  if (fromLink) return fromLink;

  const normalizedGuid = guid.trim().toLowerCase();
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(normalizedGuid)
    ? normalizedGuid
    : null;
}

function parseFinancialTimesFeed(xml: string): Map<string, FinancialTimesFeedItem> {
  const $ = cheerio.load(xml, { xmlMode: true });
  const items = new Map<string, FinancialTimesFeedItem>();

  for (const element of $('item').toArray()) {
    const item = $(element);
    const guid = item.find('guid').first().text().trim();
    const link = item.find('link').first().text().trim();
    const articleId = financialTimesItemId(guid, link);

    if (!articleId) continue;

    const rawImage =
      item.find('media\\:thumbnail').attr('url') ??
      item.find('media\\:content').attr('url') ??
      item.find('thumbnail').attr('url') ??
      item.find('enclosure').attr('url') ??
      '';

    items.set(articleId, {
      articleId,
      url: financialTimesCanonicalUrl(articleId),
      title: decodeFeedText(item.find('title').first().text()) || null,
      description: decodeFeedText(item.find('description').first().text()) || null,
      image: rawImage ? decodeFeedText(rawImage) : null,
    });
  }

  return items;
}

async function loadFinancialTimesFeed(feedUrl: string): Promise<FinancialTimesFeedCache | null> {
  const cached = financialTimesFeedCache.get(feedUrl);

  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const blockedUntil = financialTimesFeedBlockedUntil.get(feedUrl);
  if (blockedUntil && blockedUntil > Date.now()) {
    return null;
  }

  const pending = financialTimesFeedPending.get(feedUrl);
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await fetchSafePublicUrl(
        feedUrl,
        {
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(FT_RSS_TIMEOUT_MS),
        },
        1
      );

      if (!response.ok) {
        if (response.status === 403 || response.status === 429) {
          financialTimesFeedBlockedUntil.set(feedUrl, Date.now() + FT_RSS_COOLDOWN_MS);
        }
        return null;
      }

      const xml = (await response.text()).slice(0, MAX_HTML_BYTES);
      const byArticleId = parseFinancialTimesFeed(xml);

      if (byArticleId.size === 0) return null;

      const entry: FinancialTimesFeedCache = {
        expiresAt: Date.now() + FT_RSS_CACHE_TTL_MS,
        byArticleId,
      };
      financialTimesFeedCache.set(feedUrl, entry);
      financialTimesFeedBlockedUntil.delete(feedUrl);
      return entry;
    } catch {
      // A blocked or rate-limited feed is simply not a metadata source for
      // this request. The composer keeps its truthful partial/unavailable
      // state instead.
      return null;
    } finally {
      financialTimesFeedPending.delete(feedUrl);
    }
  })();

  financialTimesFeedPending.set(feedUrl, request);
  return request;
}

async function fetchFinancialTimesRssPreview(
  articleId: string
): Promise<FinancialTimesFeedItem | null> {
  // Resolve with the first feed that knows this article instead of waiting for
  // the slowest one when another feed already has the metadata.
  return new Promise<FinancialTimesFeedItem | null>((resolve) => {
    let remaining = FT_RSS_FEEDS.length;
    let settled = false;

    const finish = (item: FinancialTimesFeedItem | null) => {
      if (settled) return;
      settled = true;
      resolve(item);
    };

    for (const feedUrl of FT_RSS_FEEDS) {
      loadFinancialTimesFeed(feedUrl)
        .then((cache) => {
          const item = cache?.byArticleId.get(articleId) ?? null;
          if (item) finish(item);
        })
        .catch(() => {
          // `loadFinancialTimesFeed` already normalizes errors; this keeps a
          // future change from rejecting the whole lookup.
        })
        .finally(() => {
          remaining -= 1;
          if (remaining === 0) finish(null);
        });
    }
  });
}

function financialTimesFeedResult(
  item: FinancialTimesFeedItem,
  restricted: boolean
): ParsedUrlResult {
  const title = item.title?.trim() || null;
  const description = item.description?.trim() || null;
  const image = item.image?.trim() || null;

  return {
    url: item.url,
    isYouTube: false,
    domain: 'ft.com',
    title,
    description,
    image,
    site_name: publicationForHostname('ft.com') ?? 'Financial Times',
    favicon: faviconFor('ft.com', false),
    canonical_url: item.url,
    preview_status: classifyPreviewStatus({
      title,
      description,
      image,
      hasDocumentTitle: Boolean(title),
      // The feed supplied the public fields, but the article page itself was
      // blocked or locked. Keep that limitation visible to the composer.
      restricted,
    }),
  };
}

function fallbackPreview(url: string, hostname: string): ParsedUrlResult {
  const domain = normalizeHostname(hostname);
  const isMedium = isMediumHost(hostname);
  const siteName = publicationForHostname(hostname) ?? (isMedium ? 'Medium' : domain);

  return {
    url,
    isYouTube: false,
    domain,
    site_name: siteName,
    title: siteName,
    favicon: faviconFor(domain, isMedium),
    canonical_url: null,
    preview_status: 'unavailable',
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
          isYouTube: false,
          domain: host,
          title: item.title || null,
          description:
            (item.contentSnippet || content.replace(/<[^>]*>/g, '')).slice(0, 300) || null,
          image: imgMatch ? imgMatch[1] : null,
          site_name: 'Medium',
          favicon: 'https://medium.com/favicon.ico',
          canonical_url: item.link || urlStr,
          preview_status: classifyPreviewStatus({
            title: item.title,
            description: item.contentSnippet,
            image: imgMatch?.[1],
            hasDocumentTitle: Boolean(item.title),
          }),
        };
      }
    }

    if (feed.title) {
      return {
        url: urlStr,
        isYouTube: false,
        domain: host,
        title: feed.title,
        description: feed.description || null,
        site_name: 'Medium',
        favicon: 'https://medium.com/favicon.ico',
        canonical_url: urlStr,
        preview_status: classifyPreviewStatus({
          title: feed.title,
          description: feed.description,
          hasDocumentTitle: true,
        }),
      };
    }
  } catch (err) {
    console.warn('[parseUrl] Medium RSS fallback failed:', err);
  }
  return null;
}

export async function parseUrl(rawUrl: string): Promise<ParsedUrlResult> {
  const normalized = normalizeUrl(rawUrl);
  let parsedUrl: URL;

  try {
    parsedUrl = assertSafePublicUrl(normalized);
  } catch (error) {
    throw error instanceof Error ? error : new Error('Invalid URL provided');
  }

  const domain = normalizeHostname(parsedUrl.hostname);
  const isMedium = isMediumHost(parsedUrl.hostname);

  // 1. Check if it's a YouTube link
  if (isYouTubeUrl(normalized)) {
    try {
      const ytInfo = await resolveYouTube(normalized);
      if (ytInfo) {
        return {
          url: ytInfo.canonicalUrl,
          isYouTube: true,
          domain: 'youtube.com',
          title: ytInfo.metadata.title,
          description: ytInfo.metadata.author_name
            ? `Channel: ${ytInfo.metadata.author_name}`
            : null,
          image: ytInfo.metadata.thumbnail_url,
          site_name: 'YouTube',
          favicon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
          canonical_url: ytInfo.canonicalUrl,
          preview_status: classifyPreviewStatus({
            title: ytInfo.metadata.title,
            description: ytInfo.metadata.author_name
              ? `Channel: ${ytInfo.metadata.author_name}`
              : null,
            image: ytInfo.metadata.thumbnail_url,
            hasDocumentTitle: Boolean(ytInfo.metadata.title),
          }),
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
        isYouTube: true,
        domain: 'youtube.com',
        title: 'YouTube Video',
        image: thumbnail,
        site_name: 'YouTube',
        favicon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
        canonical_url: `https://www.youtube.com/watch?v=${videoId}`,
        preview_status: 'complete',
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
  const ftArticleId = financialTimesArticleId(normalized);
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

    // A social bot UA is only useful for pages that actively reject the
    // browser UA. Retrying on 429 or 404 cannot help and makes FT's rate limit
    // (which already answers 429) worse.
    //
    // FT is deliberately excluded from the UA retry. A 403 there is the
    // publisher denying automated access, so changing the User-Agent to evade
    // it would be an anti-bot bypass. The public RSS feed is the honest
    // fallback instead.
    const requestedHostIsFinancialTimes = isFinancialTimesHost(parsedUrl.hostname);
    const shouldRetryWithBot =
      !requestedHostIsFinancialTimes &&
      (!res || res.status === 401 || res.status === 403 || res.status >= 500);

    if (shouldRetryWithBot) {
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

      // Short links (on.ft.com) only reveal the article UUID after the
      // redirect, so prefer the final response URL when the input had none.
      const blockedArticleId = ftArticleId ?? financialTimesArticleId(res?.url ?? '');

      if (blockedArticleId) {
        const feedItem = await fetchFinancialTimesRssPreview(blockedArticleId);
        if (feedItem) return financialTimesFeedResult(feedItem, true);
      }

      return fallbackPreview(normalized, parsedUrl.hostname);
    }

    const finalUrl = res.url || normalized;
    const declaredLength = Number(res.headers?.get?.('content-length') || 0);

    if (declaredLength > MAX_HTML_BYTES) {
      throw new Error('Source page is too large for a link preview.');
    }

    // Guard against servers that omit or lie about Content-Length.
    const html = (await res.text()).slice(0, MAX_HTML_BYTES);
    const $ = cheerio.load(html);

    // Redirects and canonical tags are the source of truth for the publisher
    // identity. The requested URL may use a non-www host or tracking params,
    // while both Art Newspaper editions declare a www canonical URL.
    const canonicalUrl = canonicalUrlFromDocument($, finalUrl);
    let resolvedUrl = canonicalUrl || finalUrl;
    let resolvedHostname = hostnameForUrl(resolvedUrl, parsedUrl.hostname);
    let resolvedDomain = normalizeHostname(resolvedHostname);
    let resolvedIsMedium = isMediumHost(resolvedHostname);
    let recognizedResolvedPublication = publicationForHostname(resolvedHostname);

    const getMeta = (...selectors: string[]): string | null => {
      for (const sel of selectors) {
        const val = $(sel).attr('content')?.trim();
        if (val) return val;
      }
      return null;
    };

    const documentTitle =
      getMeta('meta[property="og:title"]', 'meta[name="twitter:title"]') ||
      $('title').first().text().trim() ||
      null;
    const resolvedIsFinancialTimes = isFinancialTimesHost(resolvedHostname);

    let hasDocumentTitle = Boolean(
      documentTitle &&
        documentTitle !== resolvedDomain &&
        !(resolvedIsFinancialTimes && isFinancialTimesNonArticleTitle(documentTitle))
    );

    // FT's consent/security shell must never become the card title. Keep the
    // publication name until the public feed (or a real article document)
    // supplies the headline.
    let title =
      resolvedIsFinancialTimes && !hasDocumentTitle
        ? (recognizedResolvedPublication ?? resolvedDomain)
        : documentTitle || resolvedDomain;

    // For Medium, generic title `<title>Medium</title>` should fallback to article headline
    if (resolvedIsMedium && (!title || title.trim().toLowerCase() === 'medium')) {
      const articleHeadline =
        $('article h1').first().text().trim() || $('h1').first().text().trim();
      if (articleHeadline) {
        title = articleHeadline;
        hasDocumentTitle = true;
      }
    }

    let description =
      getMeta(
        'meta[property="og:description"]',
        'meta[name="twitter:description"]',
        'meta[name="description"]'
      ) || null;

    let image =
      getMeta(
        'meta[property="og:image"]',
        'meta[property="og:image:url"]',
        'meta[name="twitter:image:src"]',
        'meta[name="twitter:image"]'
      ) || null;

    if (!image && resolvedIsMedium) {
      const firstImg = $('article img').first().attr('src') || $('img').first().attr('src');
      if (firstImg) image = firstImg;
    }

    if (image) {
      try {
        image = new URL(image, resolvedUrl).toString();
      } catch {
        // Keep raw image if URL resolution fails
      }
    }

    const restrictedByDocument = isPaywalledDocument($);
    const feedArticleId =
      (resolvedIsFinancialTimes ? financialTimesArticleId(resolvedUrl) : null) ?? ftArticleId;
    const pageWasLimited = restrictedByDocument || !hasDocumentTitle;

    // FT often answers generic HTML requests with a bot/paywall shell that has
    // no article metadata. The public RSS feed still carries the headline,
    // standfirst, clean URL and thumbnail, so fill only what the page did not
    // provide. A locked page stays marked as a partial preview.
    if (feedArticleId && pageWasLimited) {
      const feedItem = await fetchFinancialTimesRssPreview(feedArticleId);

      if (feedItem) {
        if (feedItem.title && !hasDocumentTitle) {
          title = feedItem.title;
          hasDocumentTitle = true;
        }

        description = description || feedItem.description;
        image = image || feedItem.image;
        resolvedUrl = feedItem.url;
        resolvedHostname = hostnameForUrl(resolvedUrl, 'ft.com');
        resolvedDomain = normalizeHostname(resolvedHostname);
        resolvedIsMedium = false;
        recognizedResolvedPublication = publicationForHostname(resolvedHostname);
      }
    }

    const site_name =
      (resolvedIsMedium ? 'Medium' : null) ||
      recognizedResolvedPublication ||
      getMeta('meta[property="og:site_name"]') ||
      resolvedDomain;

    return {
      url: resolvedUrl,
      isYouTube: false,
      domain: resolvedDomain,
      title,
      description,
      image,
      site_name,
      favicon: faviconFor(resolvedDomain, resolvedIsMedium),
      canonical_url: resolvedUrl,
      preview_status: classifyPreviewStatus({
        title: hasDocumentTitle ? title : null,
        description,
        image,
        hasDocumentTitle,
        restricted: pageWasLimited,
      }),
      http_status: res.status,
    };
  } catch (error) {
    console.warn('[parseUrl] Fetching URL failed, returning fallback domain info:', error);

    if (isMedium) {
      const rssResult = await fetchMediumRssFallback(normalized, domain);
      if (rssResult) return rssResult;
    }

    if (ftArticleId) {
      const feedItem = await fetchFinancialTimesRssPreview(ftArticleId);
      if (feedItem) return financialTimesFeedResult(feedItem, true);
    }

    return fallbackPreview(normalized, parsedUrl.hostname);
  }
}
