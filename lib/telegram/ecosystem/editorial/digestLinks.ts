/**
 * Editorial Instant View rule.
 *
 * Telegram Instant View only makes sense when a destination is an actual
 * article and the item explicitly presents that article for reading. A bare
 * URL, an external link preview, a video, a photo, a profile, a product page or
 * a document must keep its canonical URL and must not be wrapped in `t.me/iv`.
 *
 * The rule is deliberately not tied to the `daily_summary` format: a Flow
 * Selection (or any other editorial format) may also present a real article.
 * Conversely, a Flow post URL alone is not evidence that the post is an
 * article. Classification is deterministic and conservative: when the item
 * type is not explicitly an article, Instant View stays off.
 */

import type { EditorialHrefContext } from './presentation';

const ARTICLE_META = new Set([
  'article',
  'articles',
  'статья',
  'статьи',
  'longread',
  'long-read',
  'long read',
  'лонгрид',
  'essay',
  'эссе',
  'editorial',
  'редакционная',
  'редакционная статья',
  'news',
  'новость',
  'issue',
  'выпуск',
  'journal',
]);

const NON_ARTICLE_META = new Set([
  'video',
  'видео',
  'photo',
  'фото',
  'image',
  'изображение',
  'picture',
  'audio',
  'аудио',
  'podcast',
  'подкаст',
  'profile',
  'профиль',
  'product',
  'продукт',
  'товар',
  'document',
  'документ',
  'pdf',
  'file',
  'файл',
  'link',
  'ссылка',
  'note',
  'заметка',
  'quote',
  'цитата',
  'event',
  'событие',
  'gallery',
  'галерея',
]);

const VIDEO_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'vimeo.com',
  'www.vimeo.com',
  'tiktok.com',
  'www.tiktok.com',
  'rutube.ru',
  'www.rutube.ru',
]);

const FILE_EXTENSION =
  /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|epub|mp4|m4v|mov|webm|mp3|wav|ogg|flac|png|jpe?g|gif|webp|svg|ico)$/iu;

const ARTIKUROV_FLOW_PATH = /^\/flow\/[^/]+\/?$/u;
const ARTIKUROV_JOURNAL_PATH = /^\/journal\/[^/]+\/?$/u;
const ARTIKUROV_HOSTS = new Set(['merkurov.love', 'www.merkurov.love']);

export type DigestResourceKind = 'article' | 'non_article' | 'unknown';

function normalizeMeta(value: string | undefined): string {
  if (typeof value !== 'string') return '';

  return value
    .trim()
    .toLowerCase()
    .replace(/^[\s«»"'()[\]·—–-]+|[\s«»"'()[\]·—–-]+$/gu, '');
}

function hasReadableLabel(label: string | undefined, url: string): boolean {
  if (typeof label !== 'string') return false;

  const value = label.trim();

  if (!value || value.length < 3) return false;
  if (/^https?:\/\//iu.test(value)) return false;

  try {
    if (new URL(value).toString() === new URL(url).toString()) return false;
  } catch {
    // A non-URL label is exactly what an article presentation uses.
  }

  return true;
}

export function classifyDigestDestination(url: string): DigestResourceKind {
  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    return 'non_article';
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return 'non_article';

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  if (VIDEO_HOSTS.has(host)) return 'non_article';
  if (FILE_EXTENSION.test(path)) return 'non_article';

  if (!ARTIKUROV_HOSTS.has(host)) {
    // A third-party destination is a link preview, not a digest article.
    return 'non_article';
  }

  if (ARTIKUROV_JOURNAL_PATH.test(path)) return 'article';
  if (ARTIKUROV_FLOW_PATH.test(path)) return 'unknown';
  if (
    /^\/@/u.test(path) ||
    /\/(?:profile|user|product|products|shop|document|documents)\b/iu.test(path)
  ) {
    return 'non_article';
  }

  return 'non_article';
}

/**
 * True only for an editorial item that explicitly presents a real article for
 * reading. Everything else keeps its canonical URL. This applies to every
 * editorial format; the format is not what makes an item an article.
 */
export function shouldEnableInstantView(url: string, context: EditorialHrefContext): boolean {
  // Only a material block presents an item for reading. Inline, heading,
  // paragraph and bare links are ordinary links.
  if (context.kind !== 'material') return false;
  if (!hasReadableLabel(context.label, url)) return false;

  const meta = normalizeMeta(context.meta);

  if (NON_ARTICLE_META.has(meta)) return false;

  const resource = classifyDigestDestination(url);

  if (resource === 'non_article') return false;
  if (resource === 'article') return meta === '' || ARTICLE_META.has(meta);

  // A Flow post URL is ambiguous without its item type. Only an explicit
  // article marker turns Instant View on.
  return ARTICLE_META.has(meta);
}

/**
 * Backwards-compatible name used by the Daily Summary digest tests and
 * callers. The rule is no longer digest-specific; see `shouldEnableInstantView`.
 */
export const shouldEnableDigestInstantView = shouldEnableInstantView;
