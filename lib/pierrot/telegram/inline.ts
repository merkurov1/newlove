/**
 * Pure Inline Mode result construction.
 *
 * Telegram only accepts up to 50 InlineQueryResult objects. Pierrot returns a
 * small, compact set and marks every answer personal: results may contain the
 * sender's own memory, so they must never be cached for another user. The
 * caller sends these objects through answerInlineQuery and treats a rejected
 * rich payload by retrying with text-only content.
 */

export const INLINE_MAX_QUERY_CHARS = 512;
export const INLINE_MIN_QUERY_CHARS = 2;
export const INLINE_MAX_RESULTS = 50;
export const INLINE_MAX_TEXT_MESSAGE_CHARS = 4096;
export const INLINE_MAX_RICH_MESSAGE_CHARS = 30_000;
const MAX_TITLE = 64;
const MAX_DESCRIPTION = 160;

/**
 * Inline rich messages may reference only files that were already uploaded to
 * Telegram. A rich HTML payload with an external image/video/audio block is
 * rejected by the Bot API, so those answers use the text channel instead of
 * losing the answer to a 400.
 */
const INLINE_RICH_MEDIA_TAG =
  /<\s*(?:img|video|audio|figure|tg-document|tg-collage|tg-slideshow|tg-map)\b/i;

/**
 * Telegram rejects invalid UTF-8 (including lone surrogates) and control
 * characters in inline results. Model output can contain both, so normalize
 * before any length/entity calculation.
 */
export function sanitizeInlineText(value: unknown): string {
  const text = String(value ?? '');
  const wellFormed = typeof text.toWellFormed === 'function' ? text.toWellFormed() : text;
  return wellFormed.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '');
}

export function isInlineRichHtmlSupported(html: unknown): boolean {
  return !INLINE_RICH_MEDIA_TAG.test(String(html ?? ''));
}

export type InlineTextMessageContent = {
  type: 'text';
  message_text: string;
  parse_mode?: 'HTML';
  link_preview_options?: { is_disabled?: boolean };
};

export type InlineRichMessageContent = {
  type: 'rich_message';
  rich_message: { html: string };
};

export type InlineMessageContent = InlineTextMessageContent | InlineRichMessageContent;

export type InlineArticle = {
  type: 'article';
  id: string;
  title: string;
  description?: string;
  input_message_content: InlineMessageContent;
  /**
   * Internal fallback for clients that reject rich content. It is built at the
   * same time as the rich payload so it contains the exact same answer and
   * question. Never serialized into the Bot API request.
   */
  fallback_input_message_content?: InlineTextMessageContent;
};

export type InlineResultsButton = {
  text: string;
  /**
   * Telegram's InlineQueryResultsButton requires exactly one optional field.
   * `start_parameter` opens the private bot chat with /start <parameter>.
   */
  start_parameter?: string;
};

export type InlineAnswer = {
  results: InlineArticle[];
  cache_time: number;
  is_personal: true;
  button?: InlineResultsButton;
};

export type InlineAnswerInput = {
  query: string;
  /**
   * The user's original question, including line breaks. It is rendered before
   * the answer so a forwarded message keeps its context. When absent, no quote
   * block is added.
   */
  sourceText?: string | null;
  reply: string;
  richHtml?: string | null;
  title?: string;
  description?: string;
  ownerOnlyNotice?: boolean;
  error?: boolean;
};

export function normalizeInlineQuery(value: unknown): string {
  const text = sanitizeInlineText(value)
    .replace(/\s+/g, ' ')
    .trim();
  // Slice by code point so a long emoji is never cut into an invalid surrogate.
  return Array.from(text).slice(0, INLINE_MAX_QUERY_CHARS).join('');
}

export function isInlineQueryReady(query: string): boolean {
  return normalizeInlineQuery(query).length >= INLINE_MIN_QUERY_CHARS;
}

function compact(value: string, max: number): string {
  const text = sanitizeInlineText(value)
    .replace(/\s+/g, ' ')
    .trim();
  const characters = Array.from(text);
  if (characters.length <= max) return text;
  return `${characters.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

function plainFromReply(reply: string): string {
  return String(reply || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/[*_~#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Last-resort text rendering of the Markdown answer when no rich HTML was
 * produced. It keeps every line and the content of code blocks so the user
 * receives the full available answer, not a summary or a placeholder.
 *
 * Underscores are deliberately left alone: `snake_case` identifiers are common
 * in answers and a Markdown italic pass would silently delete them.
 */
function plainFallbackFromReply(reply: string): string {
  return String(reply || '')
    .replace(/\r\n?/g, '\n')
    .replace(/```[A-Za-z0-9_+-]{0,32}\s*\n?([\s\S]*?)```/g, (_match, code: string) => code.trim())
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_match, alt: string, href: string) =>
      alt ? `${alt} (${href})` : href
    )
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*(\d+)[.)]\s+/gm, '$1. ')
    .trim();
}

function entityCodePoint(value: string, radix: number): string {
  const code = Number.parseInt(value, radix);
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => entityCodePoint(code, 16))
    .replace(/&#(\d+);/g, (_match, code: string) => entityCodePoint(code, 10))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match)
    .replace(/&amp;/g, '&');
}

/**
 * Converts the rich HTML that Telegram rejected into readable text. Links keep
 * their target in parentheses and lists/headings/code blocks keep their line
 * structure, so a fallback is a full rendering of the answer rather than a
 * summary. The output is plain text and is escaped later by the caller.
 */
export function richHtmlToPlainText(html: unknown): string {
  const source = sanitizeInlineText(html);
  if (!source) return '';

  const withLinks = source.replace(
    /<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
    (_match, href: string, label: string) => {
      const target = decodeHtmlEntities(href).trim();
      const text = decodeHtmlEntities(sanitizeInlineText(label).replace(/<[^>]+>/g, '')).trim();
      if (!target || /^(?:tg|mailto|tel):/i.test(target)) return text;
      return text && !text.includes(target) ? `${text} (${target})` : text || target;
    }
  );

  return sanitizeInlineText(
    decodeHtmlEntities(
      withLinks
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|pre|figcaption|table|ul|ol)>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '• ')
        .replace(/<tr\b[^>]*>/gi, '\n')
        .replace(/<h[1-6]\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
    )
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function richHtmlToTextContent(html: string): InlineTextMessageContent {
  return {
    type: 'text',
    message_text: richHtmlToPlainText(html).slice(0, INLINE_MAX_TEXT_MESSAGE_CHARS),
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Keeps the question verbatim (including line breaks) up to Telegram's inline
 * query limit. The visible question never comes from generated content.
 */
function normalizeSourceText(value: unknown): string {
  const text = sanitizeInlineText(value)
    .replace(/\r\n?/g, '\n')
    .trim();
  const characters = Array.from(text);
  if (characters.length <= INLINE_MAX_QUERY_CHARS) return text;
  return `${characters.slice(0, INLINE_MAX_QUERY_CHARS - 1).join('').trimEnd()}…`;
}

function sourceQuoteHtml(source: string): string {
  return `<blockquote>${escapeHtml(source).replace(/\n/g, '<br>')}</blockquote>`;
}

function sourceQuoteText(source: string): string {
  return `<blockquote>${escapeHtml(source)}</blockquote>`;
}

/**
 * Escapes the answer one code point at a time so truncation can never split an
 * HTML entity and the resulting text content always stays within Telegram's
 * 4096-character message limit.
 */
function escapeHtmlWithLimit(value: string, maxChars: number): string {
  if (maxChars <= 0) return '';

  let output = '';
  let truncated = false;

  for (const character of Array.from(value)) {
    const escaped = escapeHtml(character);
    if (output.length + escaped.length > maxChars) {
      truncated = true;
      break;
    }
    output += escaped;
  }

  if (truncated && output.length < maxChars) output += '…';
  return output;
}

function replyTextContent(
  reply: string,
  sourceText: string | null | undefined
): InlineTextMessageContent {
  const source = normalizeSourceText(sourceText);
  const quote = source ? sourceQuoteText(source) : '';
  const separator = quote ? '\n\n' : '';
  const budget = INLINE_MAX_TEXT_MESSAGE_CHARS - quote.length - separator.length;
  const body = escapeHtmlWithLimit(reply, Math.max(0, budget));

  return {
    type: 'text',
    message_text: `${quote}${separator}${body}`.slice(0, INLINE_MAX_TEXT_MESSAGE_CHARS),
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: false },
  };
}

/**
 * The usable text counterpart of an answer. It is used both when rich inline
 * messages are unavailable from the start and when Telegram rejects a rich
 * payload. The body comes from the (rejected) rich HTML when possible so the
 * fallback carries exactly the same content, then from the Markdown answer.
 * The original question is prepended unchanged.
 */
export function inlineTextFallback(input: {
  reply: string;
  richHtml?: string | null;
  sourceText?: string | null;
}): InlineTextMessageContent {
  const reply = sanitizeInlineText(input.reply).trim();
  const fromRich = richHtmlToPlainText(input.richHtml);
  const body = fromRich || plainFallbackFromReply(reply) || reply;
  return replyTextContent(body, input.sourceText);
}

function resultId(prefix: string, value: string): string {
  // Deterministic, opaque and within Telegram's 1-64 byte id limit. No query
  // text or user id is exposed in the result id sent to the client.
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}_${(hash >>> 0).toString(36)}`;
}

function textContent(messageText: string): InlineTextMessageContent {
  return {
    type: 'text',
    message_text: messageText.slice(0, 4096),
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: false },
  };
}

function richContent(
  html: string | null | undefined,
  sourceText: string | null | undefined
): InlineRichMessageContent | null {
  const value = sanitizeInlineText(html).trim();
  if (!value) return null;
  // External media is not allowed in an inline rich message. Returning null
  // makes buildInlineAnswer use the full text fallback instead.
  if (!isInlineRichHtmlSupported(value)) return null;

  const source = normalizeSourceText(sourceText);
  const composed = source ? `${sourceQuoteHtml(source)}\n${value}` : value;
  if (composed.length > INLINE_MAX_RICH_MESSAGE_CHARS) return null;

  return { type: 'rich_message', rich_message: { html: composed } };
}

export function buildInlineAnswer(input: InlineAnswerInput): InlineAnswer {
  const query = normalizeInlineQuery(input.query);
  // A separate source keeps line breaks; when a caller supplies only the
  // compacted query, it is still a valid question to show.
  const sourceText = input.sourceText === undefined ? input.query : input.sourceText;
  const reply = sanitizeInlineText(input.reply).trim();
  const plain = plainFromReply(reply) || reply;
  const title = compact(input.title || 'Pierrot', MAX_TITLE);
  const description = compact(input.description || plain, MAX_DESCRIPTION);
  const results: InlineArticle[] = [];

  if (input.error) {
    results.push({
      type: 'article',
      id: resultId('e', query || 'error'),
      title: 'Ask Pierrot in a private chat',
      description: 'Open the bot to retry; inline results are limited on errors.',
      input_message_content: textContent(
        '<b>Pierrot</b>\nThis request could not be completed inline. Open the private chat to retry.'
      ),
    });
  } else if (!isInlineQueryReady(query)) {
    results.push({
      type: 'article',
      id: resultId('h', query || 'help'),
      title: 'Ask Pierrot',
      description: 'Type a question after the bot username.',
      input_message_content: textContent(
        '<b>Pierrot</b>\nType a question, for example: <code>@PierrotAi_bot what changed in AI this week?</code>'
      ),
    });
  } else if (input.ownerOnlyNotice) {
    results.push({
      type: 'article',
      id: resultId('o', query),
      title: 'Owner archive',
      description: 'This archive is available only in the owner’s private chat.',
      input_message_content: textContent(
        '<b>Pierrot</b>\nThis archive is available only after owner verification in a private chat.'
      ),
    });
  } else if (reply) {
    const rich = richContent(input.richHtml, sourceText);
    const fallbackText = inlineTextFallback({
      reply,
      richHtml: input.richHtml,
      sourceText,
    });
    results.push({
      type: 'article',
      id: resultId('a', `${query}:${plain.slice(0, 120)}`),
      title,
      description,
      input_message_content: rich || fallbackText,
      ...(rich ? { fallback_input_message_content: fallbackText } : {}),
    });
  } else {
    results.push({
      type: 'article',
      id: resultId('n', query),
      title: 'No answer yet',
      description: 'Open the private chat to continue.',
      input_message_content: textContent(
        '<b>Pierrot</b>\nI could not prepare an inline answer. Open the private chat to continue.'
      ),
    });
  }

  const answer: InlineAnswer = {
    results: results.slice(0, INLINE_MAX_RESULTS),
    // Personal answers are never shared through Telegram's server-side cache.
    cache_time: 0,
    is_personal: true,
  };

  if (!isInlineQueryReady(query) || input.ownerOnlyNotice || input.error) {
    // Bot API expects `start_parameter`, not the inline-keyboard `switch_pm`
    // shape. The old `{ type, parameter }` object made answerInlineQuery fail
    // with 400 before any result reached the client.
    answer.button = {
      text: 'Open @PierrotAi_bot',
      start_parameter: input.ownerOnlyNotice ? 'owner_archive' : 'inline',
    };
  }

  return answer;
}

/**
 * A rich inline payload is optional. If Telegram rejects it, the exact same
 * answer and question are returned as text. answerInlineQuery is atomic: a
 * rejected call has not sent anything, so this fallback cannot duplicate a
 * message. A placeholder is deliberately never used: it loses the answer.
 */
export function textOnlyInlineAnswer(answer: InlineAnswer): InlineAnswer {
  return {
    ...answer,
    results: answer.results.map((result) => {
      if (result.input_message_content.type !== 'rich_message') return result;

      const fallback =
        result.fallback_input_message_content ??
        richHtmlToTextContent(result.input_message_content.rich_message.html);

      return {
        ...result,
        input_message_content: fallback,
        fallback_input_message_content: undefined,
      };
    }),
  };
}

/**
 * Strips internal fallback metadata before the answer is serialized for the
 * Bot API. Unknown fields are not part of the public InlineQueryResult schema.
 */
export function inlineResultsForTelegram(answer: InlineAnswer): Array<Record<string, unknown>> {
  return answer.results.map((result) => ({
    type: result.type,
    id: result.id,
    title: result.title,
    ...(result.description ? { description: result.description } : {}),
    input_message_content: result.input_message_content,
  }));
}
