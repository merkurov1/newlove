/**
 * Typed editorial content, parser and the single Telegram HTML renderer.
 *
 * The canonical draft body stays plain text so existing Stage 2 validation,
 * audit hashes and already-stored drafts keep working. This module turns that
 * text into a typed block model, then renders it once for Telegram and once for
 * the owner workspace preview. Links are the only inline structure; everything
 * else is parsed deterministically from a deliberately small Markdown subset.
 */

import { FORMAT_LABELS, LEGACY_FORMAT_LABELS, PIERROT_SIGNATURE } from './constants';
import type { EditorialFormat } from './types';

export const TELEGRAM_MESSAGE_LIMIT = 4096;

export type EditorialLink = {
  url: string;
};

export type EditorialBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'divider' }
  | { kind: 'meta'; text: string }
  | { kind: 'signature'; text: string }
  | {
      kind: 'material';
      title: string;
      meta?: string;
      text?: string;
      link?: EditorialLink;
    };

export type EditorialContent = {
  format: EditorialFormat;
  kicker: string;
  blocks: EditorialBlock[];
  signature: string;
};

export type EditorialHrefContext = {
  /** Format of the content being rendered. */
  format?: EditorialFormat;
  /** Block that owns the link, so a resolver can apply format-specific rules. */
  kind: 'inline' | 'heading' | 'paragraph' | 'bullets' | 'quote' | 'meta' | 'material';
  /** Item type carried by the body (for example `article` or `video`). */
  meta?: string;
  /** Human-visible label of the link, when one is rendered. */
  label?: string;
};

export type EditorialRenderOptions = {
  /** Format of the content being rendered. */
  format?: EditorialFormat;
  /**
   * Maps a safe canonical URL to the URL placed in the href. The server uses
   * this to add a Flow Instant View wrapper; the admin preview keeps the
   * canonical URL so the server-only template hash never reaches the browser.
   *
   * The context lets the server apply the digest-specific Instant View rule
   * without changing how ordinary links are rendered.
   */
  resolveHref?: (url: string, context: EditorialHrefContext) => string;
};

const SAFE_PROTOCOLS = new Set(['http:', 'https:']);
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const MAX_LINK_LENGTH = 2048;
const META_PREFIX = /^(?:Источники|Период|Источник|Дата|Методика|Повод|Время|Окно|Ссылки)\s*:/iu;
const QUOTE_PREFIX = /^(?:Наблюдение|Одно наблюдение|Что общего)\s*:/iu;
const BULLET_PREFIX = /^[-—*]\s+/u;
const SIGNATURES = new Set([PIERROT_SIGNATURE, '— Pierrot']);
const TRAILING_PUNCTUATION = /[.,;:!?]+$/u;

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeTelegramAttribute(value: string): string {
  return escapeTelegramHtml(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Only absolute http(s) URLs without credentials are allowed. Anything else
 * (javascript:, data:, file:, malformed text) returns null and stays literal,
 * so the renderer cannot create a Telegram entity or an HTML injection.
 */
export function safeTelegramHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  const value = raw.trim();

  if (!value || CONTROL_CHARACTERS.test(value)) return null;
  if (value.length > MAX_LINK_LENGTH) return null;

  try {
    const url = new URL(value);

    if (!SAFE_PROTOCOLS.has(url.protocol)) return null;
    if (url.username || url.password) return null;

    return url.toString();
  } catch {
    return null;
  }
}

function resolvedHref(
  raw: string,
  options: EditorialRenderOptions,
  context: EditorialHrefContext
): string | null {
  const direct = safeTelegramHref(raw);

  if (!direct) return null;

  if (!options.resolveHref) return direct;

  try {
    const resolved = safeTelegramHref(options.resolveHref(direct, context));

    return resolved ?? direct;
  } catch {
    return direct;
  }
}

function displayUrlLabel(raw: string): string {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./iu, '');
    const path = url.pathname === '/' ? '' : url.pathname;
    const label = `${host}${path}`;

    return label.length > 64 ? `${label.slice(0, 61)}…` : label;
  } catch {
    return 'ссылка';
  }
}

function emphasize(escaped: string): string {
  let text = escaped;

  // Bold first, then italic, so **...** is not consumed as two italics.
  text = text.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  text = text.replace(/__(.+?)__/g, '<b>$1</b>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1<i>$2</i>');

  return text;
}

function inlineEmphasis(value: string): string {
  return emphasize(escapeTelegramHtml(value));
}

/**
 * Renders a single line of editorial text to the Telegram-supported HTML
 * subset. Markdown links, bare URLs, bold/italic and inline code are handled;
 * anything malformed remains readable literal text.
 */
export function renderInlineTelegramHtml(
  text: string,
  options: EditorialRenderOptions = {},
  context: EditorialHrefContext = { kind: 'inline' }
): string {
  if (!text) return '';

  let value = text.replace(/\r\n?/g, '\n');
  const codeTokens: string[] = [];
  const linkTokens: string[] = [];

  value = value.replace(/```([\s\S]*?)```/g, (_match, code: string) => {
    const token = `\u0000C${codeTokens.length}\u0000`;
    codeTokens.push(`<pre>${escapeTelegramHtml(code.trim())}</pre>`);
    return token;
  });

  value = value.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    const token = `\u0000C${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${escapeTelegramHtml(code)}</code>`);
    return token;
  });

  value = value.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/giu,
    (match, label: string, url: string) => {
      const href = resolvedHref(url, options, { ...context, label });

      if (!href) return match;

      const token = `\u0000L${linkTokens.length}\u0000`;
      linkTokens.push(`<a href="${escapeTelegramAttribute(href)}">${inlineEmphasis(label)}</a>`);
      return token;
    }
  );

  value = value.replace(/https?:\/\/[^\s<>"')\]]+/giu, (match) => {
    const url = match.replace(TRAILING_PUNCTUATION, '');
    const suffix = match.slice(url.length);
    const href = resolvedHref(url, options, { ...context, label: undefined });

    if (!href) return match;

    const token = `\u0000U${linkTokens.length}\u0000`;
    linkTokens.push(
      `<a href="${escapeTelegramAttribute(href)}">${escapeTelegramHtml(displayUrlLabel(url))}</a>`
    );
    return `${token}${escapeTelegramHtml(suffix)}`;
  });

  value = emphasize(escapeTelegramHtml(value));

  value = value.replace(/\u0000C(\d+)\u0000/g, (_match, index: string) => {
    return codeTokens[Number(index)] ?? '';
  });
  value = value.replace(/\u0000[LU](\d+)\u0000/g, (_match, index: string) => {
    return linkTokens[Number(index)] ?? '';
  });

  return value;
}

function renderMaterial(
  block: Extract<EditorialBlock, { kind: 'material' }>,
  options: EditorialRenderOptions
): string {
  const title = inlineEmphasis(block.title);
  const context: EditorialHrefContext = {
    format: options.format,
    kind: 'material',
    ...(block.meta ? { meta: block.meta } : {}),
    label: block.title,
  };
  const href = block.link ? resolvedHref(block.link.url, options, context) : null;
  const titleHtml = href
    ? `<a href="${escapeTelegramAttribute(href)}"><b>${title}</b></a>`
    : `<b>${title}</b>`;
  const metaHtml = block.meta ? ` <i>· ${inlineEmphasis(block.meta)}</i>` : '';
  const textHtml = block.text
    ? `\n${renderInlineTelegramHtml(block.text, options, { ...context, label: undefined })}`
    : '';

  return `${titleHtml}${metaHtml}${textHtml}`;
}

export function renderEditorialBlockHtml(
  block: EditorialBlock,
  options: EditorialRenderOptions = {}
): string {
  if (block.kind === 'heading') {
    return `<b>${renderInlineTelegramHtml(block.text, options, {
      format: options.format,
      kind: 'heading',
    })}</b>`;
  }

  if (block.kind === 'paragraph') {
    return renderInlineTelegramHtml(block.text, options, {
      format: options.format,
      kind: 'paragraph',
    });
  }

  if (block.kind === 'bullets') {
    return block.items
      .map(
        (item) =>
          `• ${renderInlineTelegramHtml(item, options, {
            format: options.format,
            kind: 'bullets',
          })}`
      )
      .join('\n');
  }

  if (block.kind === 'quote') {
    return `<blockquote>${renderInlineTelegramHtml(block.text, options, {
      format: options.format,
      kind: 'quote',
    })}</blockquote>`;
  }

  if (block.kind === 'divider') {
    return '<i>· · ·</i>';
  }

  if (block.kind === 'meta' || block.kind === 'signature') {
    return `<i>${renderInlineTelegramHtml(block.text, options, {
      format: options.format,
      kind: 'meta',
    })}</i>`;
  }

  return renderMaterial(block, options);
}

export function renderEditorialBlocksHtml(
  blocks: readonly EditorialBlock[],
  options: EditorialRenderOptions = {}
): string {
  return blocks
    .map((block) => renderEditorialBlockHtml(block, options))
    .filter((html) => html.trim().length > 0)
    .join('\n\n')
    .trim();
}

function tagName(tag: string): string | null {
  const match = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/.exec(tag);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Splits rendered Telegram HTML on safe boundaries without cutting a tag in
 * half. Open tags are closed at the end of a part and reopened at the start of
 * the next one, so links and emphasis survive a split.
 */
export function splitTelegramHtml(html: string, limit = TELEGRAM_MESSAGE_LIMIT): string[] {
  if (!html.trim()) return [];
  if (html.length <= limit) return [html];

  const parts: string[] = [];
  const stack: string[] = [];
  let current = '';
  let index = 0;

  const reopen = () => stack.join('');
  const closeOpen = () =>
    [...stack]
      .reverse()
      .map((tag) => `</${tagName(tag) ?? ''}>`)
      .join('');

  const flush = () => {
    const close = closeOpen();
    const part = `${current}${close}`.trim();

    if (part.replace(/<[^>]+>/g, '').trim()) parts.push(part);

    current = reopen();
  };

  while (index < html.length) {
    if (html[index] === '<') {
      const end = html.indexOf('>', index);

      if (end === -1) {
        // Malformed output still belongs to the message; escape it rather than
        // dropping content.
        const rest = escapeTelegramHtml(html.slice(index));
        let offset = 0;

        while (offset < rest.length) {
          const available = limit - current.length - closeOpen().length;

          if (available <= 0) {
            flush();
            continue;
          }

          current += rest.slice(offset, offset + available);
          offset += available;

          if (offset < rest.length) flush();
        }

        break;
      }

      const tag = html.slice(index, end + 1);
      const name = tagName(tag);
      const closing = /^<\//.test(tag);
      const voidTag = /\/>$/.test(tag) || (name ? ['br', 'hr'].includes(name) : false);
      const prospectiveClose = closing
        ? Math.max(0, closeOpen().length - ((name?.length ?? 0) + 3))
        : closeOpen().length + (!name || voidTag ? 0 : name.length + 3);

      if (current.length + tag.length + prospectiveClose > limit) flush();

      current += tag;

      if (name) {
        if (closing) {
          const position = [...stack].map((open) => tagName(open)).lastIndexOf(name);

          if (position >= 0) stack.splice(position, 1);
        } else if (!voidTag) {
          stack.push(tag);
        }
      }

      index = end + 1;
      continue;
    }

    const nextTag = html.indexOf('<', index);
    const textEnd = nextTag === -1 ? html.length : nextTag;
    let text = html.slice(index, textEnd);

    while (text.length > 0) {
      const available = limit - current.length - closeOpen().length;

      if (available <= 0) {
        flush();
        continue;
      }

      if (text.length <= available) {
        current += text;
        text = '';
        continue;
      }

      const window = text.slice(0, available);
      const whitespace = Math.max(window.lastIndexOf(' '), window.lastIndexOf('\n'));
      let cut = whitespace > Math.floor(available / 2) ? whitespace : available;

      if (
        cut > 0 &&
        isHighSurrogate(text.charCodeAt(cut - 1)) &&
        isLowSurrogate(text.charCodeAt(cut))
      ) {
        cut -= 1;
      }

      current += text.slice(0, cut);
      text = text.slice(cut).replace(/^\s+/u, '');
      flush();
    }

    index = textEnd;
  }

  const close = closeOpen();
  const tail = `${current}${close}`.trim();

  if (tail.replace(/<[^>]+>/g, '').trim()) parts.push(tail);

  return parts.length > 0 ? parts : [''];
}

export function renderEditorialBlocksParts(
  blocks: readonly EditorialBlock[],
  options: EditorialRenderOptions = {},
  limit = TELEGRAM_MESSAGE_LIMIT
): string[] {
  const parts: string[] = [];
  let current = '';

  for (const block of blocks) {
    const html = renderEditorialBlockHtml(block, options);

    if (!html.trim()) continue;

    for (const chunk of splitTelegramHtml(html, limit)) {
      const candidate = current ? `${current}\n\n${chunk}` : chunk;

      if (candidate.length <= limit) {
        current = candidate;
      } else {
        if (current) parts.push(current);
        current = chunk;
      }
    }
  }

  if (current) parts.push(current);

  return parts.length > 0 ? parts : [''];
}

function materialLine(block: Extract<EditorialBlock, { kind: 'material' }>): string {
  const title = block.title.trim();
  const titlePart = block.link ? `[${title}](${block.link.url.trim()})` : title;
  const metaPart = block.meta ? ` · ${block.meta.trim()}` : '';
  const textPart = block.text ? ` — ${block.text.trim()}` : '';

  return `- ${titlePart}${metaPart}${textPart}`;
}

/**
 * Serializes the typed content back to the stored body. The first line remains
 * the exact format label and the last line remains Pierrot's signature, so the
 * existing Stage 2 validator and duplicate fingerprint stay compatible.
 */
export function serializeEditorialContent(content: EditorialContent): string {
  const lines: string[] = [content.kicker, ''];

  for (const block of content.blocks) {
    if (block.kind === 'heading') {
      lines.push(`${'#'.repeat(block.level)} ${block.text.trim()}`, '');
    } else if (block.kind === 'paragraph') {
      lines.push(block.text.trim(), '');
    } else if (block.kind === 'bullets') {
      for (const item of block.items) lines.push(`- ${item.trim()}`);
      lines.push('');
    } else if (block.kind === 'quote') {
      lines.push(`> ${block.text.trim()}`, '');
    } else if (block.kind === 'divider') {
      lines.push('---', '');
    } else if (block.kind === 'meta') {
      lines.push(block.text.trim(), '');
    } else if (block.kind === 'material') {
      lines.push(materialLine(block), '');
    }
  }

  lines.push(content.signature.trim());

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type MaterialEntry = Extract<EditorialBlock, { kind: 'material' }>;

type ListEntry = MaterialEntry | { kind: 'bullet'; text: string };

function parseMarkdownMaterial(value: string): MaterialEntry | null {
  const match =
    /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)(?:\s*·\s*([^—]+?))?(?:\s+—\s+([\s\S]+))?$/iu.exec(
      value
    );

  if (!match) return null;

  const href = safeTelegramHref(match[2]);

  if (!href) return null;

  return {
    kind: 'material',
    title: match[1].trim(),
    ...(match[3]?.trim() ? { meta: match[3].trim() } : {}),
    ...(match[4]?.trim() ? { text: match[4].trim() } : {}),
    link: { url: href },
  };
}

function parseQuotedMaterial(value: string): MaterialEntry | null {
  const match = /^«([^»]+)»\s*\(([^)]+)\)\s*:\s*([\s\S]*)$/u.exec(value);

  if (!match) return null;

  const urlMatch = value.match(/https?:\/\/[^\s<>"')\]]+/iu);
  const href = urlMatch ? safeTelegramHref(urlMatch[0]) : null;
  const text = match[3]
    .replace(/https?:\/\/[^\s<>"')\]]+/iu, '')
    .trim()
    .replace(/[:\-–—]\s*$/u, '')
    .trim();

  return {
    kind: 'material',
    title: `«${match[1].trim()}»`,
    meta: match[2].trim(),
    ...(text ? { text } : {}),
    ...(href ? { link: { url: href } } : {}),
  };
}

function parseLinkOnlyMaterial(value: string): MaterialEntry | null {
  const match = /^(?:Ссылка|Открыть|Ссылка на)\s*:?\s*(https?:\/\/[^\s<>"')\]]+)$/iu.exec(
    value.trim()
  );

  if (!match) return null;

  const href = safeTelegramHref(match[1]);

  if (!href) return null;

  return { kind: 'material', title: 'Открыть ссылку', link: { url: href } };
}

function readableLink(text: string): string {
  return text.replace(/https?:\/\/[^\s<>"')\]]+/giu, (url) => {
    const clean = url.replace(TRAILING_PUNCTUATION, '');
    const suffix = url.slice(clean.length);

    return `[${displayUrlLabel(clean)}](${clean})${suffix}`;
  });
}

function parseListEntry(value: string): ListEntry {
  return (
    parseMarkdownMaterial(value) ??
    parseQuotedMaterial(value) ??
    parseLinkOnlyMaterial(value) ?? { kind: 'bullet', text: readableLink(value) }
  );
}

export function parseEditorialContent(body: string, format: EditorialFormat): EditorialContent {
  const label = FORMAT_LABELS[format];
  const legacyLabel = LEGACY_FORMAT_LABELS[format];
  const normalized = (body ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  let start = 0;

  while (start < lines.length && !lines[start].trim()) start += 1;

  let kicker = label;

  if (lines[start]?.trim() === label) {
    start += 1;
  } else if (legacyLabel && lines[start]?.trim() === legacyLabel) {
    // Keep a stored pre-redesign label stable when rendering an old draft.
    kicker = legacyLabel;
    start += 1;
  }

  let end = lines.length - 1;

  while (end >= start && !lines[end].trim()) end -= 1;

  let signature = PIERROT_SIGNATURE;
  let hasSignature = false;

  if (end >= start && SIGNATURES.has(lines[end].trim())) {
    signature = lines[end].trim();
    hasSignature = true;
    end -= 1;
  }

  const blocks: EditorialBlock[] = [];
  let bullets: string[] = [];
  let quote: string[] = [];

  const flushBullets = () => {
    if (bullets.length === 0) return;

    blocks.push({ kind: 'bullets', items: bullets });
    bullets = [];
  };

  const flushQuote = () => {
    if (quote.length === 0) return;

    blocks.push({ kind: 'quote', text: quote.join(' ') });
    quote = [];
  };

  for (let index = start; index <= end; index += 1) {
    const line = lines[index].replace(/\s+$/u, '');
    const trimmed = line.trim();

    if (!trimmed) {
      flushBullets();
      flushQuote();
      continue;
    }

    if (/^-{3,}$/u.test(trimmed)) {
      flushBullets();
      flushQuote();
      blocks.push({ kind: 'divider' });
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/u.exec(trimmed);

    if (heading) {
      flushBullets();
      flushQuote();
      blocks.push({
        kind: 'heading',
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2].trim(),
      });
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushBullets();
      quote.push(trimmed.replace(/^>\s?/u, '').trim());
      continue;
    }

    if (BULLET_PREFIX.test(trimmed)) {
      flushQuote();

      const entry = parseListEntry(trimmed.replace(BULLET_PREFIX, '').trim());

      if (entry.kind === 'material') {
        flushBullets();
        blocks.push(entry);
      } else {
        bullets.push(entry.text);
      }

      continue;
    }

    flushBullets();
    flushQuote();

    const linkOnly = parseLinkOnlyMaterial(trimmed);

    if (linkOnly) {
      blocks.push(linkOnly);
    } else if (META_PREFIX.test(trimmed)) {
      blocks.push({ kind: 'meta', text: trimmed });
    } else if (QUOTE_PREFIX.test(trimmed)) {
      blocks.push({ kind: 'quote', text: trimmed });
    } else {
      blocks.push({ kind: 'paragraph', text: trimmed });
    }
  }

  flushBullets();
  flushQuote();

  if (!blocks.some((block) => block.kind === 'heading')) {
    const first = blocks[0];

    if (
      first?.kind === 'paragraph' &&
      first.text.length <= 140 &&
      !META_PREFIX.test(first.text) &&
      !QUOTE_PREFIX.test(first.text)
    ) {
      blocks[0] = { kind: 'heading', level: 1, text: first.text };
    }
  }

  if (hasSignature) {
    blocks.push({ kind: 'signature', text: signature });
  }

  return { format, kicker, blocks, signature };
}

/**
 * The owner review message: a compact status header, the typed issue, then the
 * format/mode/id footer. Both Telegram and the admin preview render these same
 * blocks so they cannot drift apart.
 */
export function buildEditorialReviewBlocks(draft: {
  id: string;
  format: EditorialFormat;
  status: string;
  body: string;
}): EditorialBlock[] {
  const content = parseEditorialContent(draft.body, draft.format);

  return [
    { kind: 'heading', level: 2, text: 'Черновик на проверку' },
    { kind: 'meta', text: `${draft.status} · review-only` },
    { kind: 'divider' },
    { kind: 'heading', level: 1, text: content.kicker },
    ...content.blocks,
    { kind: 'divider' },
    { kind: 'meta', text: 'Режим: review · публикация не выполняется' },
    { kind: 'meta', text: `ID: ${draft.id}` },
  ];
}
