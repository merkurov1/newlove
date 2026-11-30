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
const MAX_TITLE = 64;
const MAX_DESCRIPTION = 160;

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
};

/**
 * Matches Telegram's `InlineQueryResultsButton`: there is no `type` field.
 * A `switch_pm` button is expressed through `start_parameter`, which must be
 * 1-64 characters from `A-Z`, `a-z`, `0-9`, `_` and `-`.
 */
export type InlineResultsButton = {
  text: string;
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
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, INLINE_MAX_QUERY_CHARS);
}

export function isInlineQueryReady(query: string): boolean {
  return normalizeInlineQuery(query).length >= INLINE_MIN_QUERY_CHARS;
}

function compact(value: string, max: number): string {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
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

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Rich Messages accept a richer HTML dialect than `parse_mode: 'HTML'`. The
 * tables below describe the subset Telegram's text parser accepts. Anything
 * else is converted to text so a fallback never sends an unsupported tag (the
 * exact reason Telegram answers HTTP 400 with "can't parse entities").
 */
const TELEGRAM_TEXT_TAGS = new Set(['b', 'i', 'u', 's', 'code', 'pre', 'blockquote', 'a']);
const TAG_ALIASES: Record<string, string> = {
  strong: 'b',
  em: 'i',
  ins: 'u',
  strike: 's',
  del: 's',
};
const BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'table',
  'tr',
]);
const BLOCK_SPACING_TAGS = new Set(['blockquote', 'pre']);
const ENTITY = '&(?:#\\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);';
const ENTITY_RE = new RegExp(`^${ENTITY}$`, 'i');

function safeHref(attributes: string): string | null {
  const match = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const value = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim();
  if (!/^https?:\/\//i.test(value) || value.length > 2_000) return null;
  return value
    .replace(/&(?!#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, '&amp;')
    .replace(/"/g, '%22')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
}

function ensureNewline(output: string): string {
  if (!output || output.endsWith('\n')) return output;
  return `${output}\n`;
}

/**
 * Telegram's HTML parser accepts numeric entities and only the four named
 * entities below. Anything else must be normalised or it is a parse error.
 */
function normalizeEntity(token: string): string {
  if (/^&#(?:x[0-9a-f]+|\d+);$/i.test(token)) return token;
  if (/^&(?:lt|gt|amp|quot);$/i.test(token)) return token;
  if (/^&apos;$/i.test(token)) return '&#39;';
  if (/^&nbsp;$/i.test(token)) return ' ';
  return token.replace(/&/g, '&amp;');
}

/**
 * Converts Rich Message HTML into the smaller HTML dialect accepted by
 * `parse_mode: 'HTML'`.
 *
 * - supported inline tags are kept (with `strong/em/...` normalised);
 * - block tags become newlines, list items become bullets, table cells become
 *   separated columns;
 * - unsupported tags are stripped but their text survives;
 * - `<script>`/`<style>` are removed together with their content;
 * - raw `<`, `>` and bare `&` are escaped, existing entities are preserved.
 *
 * The result is intentionally text-first: it always contains the answer itself
 * (including the quoted question), never a "open the private chat" placeholder.
 */
export function richMessageHtmlToTelegramHtml(value: unknown): string {
  const source = String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '');

  if (!source.trim()) return '';

  const tokenPattern = new RegExp(
    `<!--[\\s\\S]*?-->|<script\\b[^>]*>[\\s\\S]*?<\\/script\\s*>|<style\\b[^>]*>[\\s\\S]*?<\\/style\\s*>|<\\/?[a-zA-Z][^>]*>|${ENTITY}|[^<&]+|[<&]`,
    'gi'
  );

  let output = '';
  // Only tags that were actually emitted may be closed. This keeps malformed
  // or unsafe input (for example `<a href="javascript:…">`) from producing an
  // unmatched closing tag, which Telegram rejects with HTTP 400.
  const openTags: string[] = [];

  for (const token of source.match(tokenPattern) ?? []) {
    if (token.startsWith('<!--')) continue;
    if (/^<script\b/i.test(token) || /^<style\b/i.test(token)) continue;

    if (token.startsWith('<')) {
      const parsed = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>$/);
      if (!parsed) {
        // A malformed `<` must never reach Telegram as a tag.
        output += escapeHtml(token);
        continue;
      }

      const closing = Boolean(parsed[1]);
      const rawName = parsed[2].toLowerCase();
      const name = TAG_ALIASES[rawName] ?? rawName;

      if (rawName === 'br') {
        output = `${output.replace(/[ \t]+$/, '')}\n`;
        continue;
      }

      if (rawName === 'hr') {
        output = `${ensureNewline(output.replace(/[ \t]+$/, ''))}——\n`;
        continue;
      }

      if (rawName === 'li') {
        output = ensureNewline(output);
        if (!closing) output += '• ';
        continue;
      }

      if (rawName === 'td' || rawName === 'th') {
        if (!closing) output = `${output.replace(/[ \t]+$/, '')} | `;
        continue;
      }

      if (BLOCK_TAGS.has(rawName)) {
        output = ensureNewline(output);
        if (closing) output += '\n';
        continue;
      }

      if (!TELEGRAM_TEXT_TAGS.has(name)) {
        // Unknown/rich-only tag (table, image, collage, checkbox, heading…).
        // Drop the tag, keep the text that follows.
        continue;
      }

      if (BLOCK_SPACING_TAGS.has(name)) {
        if (closing) {
          // The inner content already ends with the intended newlines; adding
          // one here would insert a blank line inside <pre>.
          output = output.replace(/[ \t]+$/, '');
        } else {
          output = ensureNewline(output);
        }
      }

      if (closing) {
        if (openTags[openTags.length - 1] === name) {
          openTags.pop();
          output += `</${name}>`;
          if (BLOCK_SPACING_TAGS.has(name)) output += '\n';
        }
        continue;
      }

      if (name === 'a') {
        const href = safeHref(parsed[3]);
        if (!href) continue;
        output += `<a href="${href}">`;
        openTags.push('a');
        continue;
      }

      output += `<${name}>`;
      openTags.push(name);
      continue;
    }

    if (ENTITY_RE.test(token)) {
      output += normalizeEntity(token);
      continue;
    }

    // Text node. Generated Rich HTML is already escaped, so only the unsafe
    // characters would ever be double-encoded here; existing entities are
    // separate tokens.
    output += token
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\u00a0/g, ' ');
  }

  // Defensive: never return HTML with an unclosed tag even for malformed input.
  while (openTags.length > 0) output += `</${openTags.pop()}>`;

  return output
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Truncates Telegram HTML without splitting an entity or leaving an open tag.
 * The raw HTML length is kept below the limit, which is stricter than
 * Telegram's visible-character limit, so the message is always accepted.
 */
function truncateTelegramHtml(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;

  const tokens = value.match(new RegExp(`<\\/?[a-zA-Z][^>]*>|${ENTITY}|[\\s\\S]`, 'g')) ?? [];
  const open: string[] = [];
  const closingLength = () => open.reduce((total, tag) => total + tag.length + 3, 0);

  let output = '';
  let truncated = false;

  for (const token of tokens) {
    if (token.startsWith('<') && token.length > 1) {
      const closing = token.startsWith('</');
      const name = (token.match(/^<\/?([a-zA-Z0-9]+)/)?.[1] || '').toLowerCase();
      if (!name) continue;

      const reserve = closing ? 0 : name.length + 3;
      if (output.length + token.length + closingLength() + reserve + 1 > maxChars) {
        truncated = true;
        break;
      }

      if (closing) {
        if (open[open.length - 1] === name) open.pop();
      } else {
        open.push(name);
      }
      output += token;
      continue;
    }

    if (output.length + token.length + closingLength() + 1 > maxChars) {
      truncated = true;
      break;
    }
    output += token;
  }

  output = output.replace(/\s+$/, '');
  if (truncated) output += '…';
  while (open.length > 0) output += `</${open.pop()}>`;

  return output.length <= maxChars ? output : output.slice(0, maxChars);
}

/**
 * Builds the text content used when Telegram rejects a Rich Message inline
 * payload. It is derived from the rich HTML itself, so the original question
 * and the answer body survive the downgrade.
 */
export function textFromRichMessageHtml(value: unknown): string {
  return truncateTelegramHtml(richMessageHtmlToTelegramHtml(value), INLINE_MAX_TEXT_MESSAGE_CHARS);
}

/**
 * Keeps the question verbatim (including line breaks) up to Telegram's inline
 * query limit. The visible question never comes from generated content.
 */
function normalizeSourceText(value: unknown): string {
  const text = String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (text.length <= INLINE_MAX_QUERY_CHARS) return text;
  return `${text.slice(0, INLINE_MAX_QUERY_CHARS - 1).trimEnd()}…`;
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
  const value = String(html || '').trim();
  if (!value) return null;

  const source = normalizeSourceText(sourceText);
  const composed = source ? `${sourceQuoteHtml(source)}\n${value}` : value;
  if (composed.length > 30_000) return null;

  return { type: 'rich_message', rich_message: { html: composed } };
}

export function buildInlineAnswer(input: InlineAnswerInput): InlineAnswer {
  const query = normalizeInlineQuery(input.query);
  // A separate source keeps line breaks; when a caller supplies only the
  // compacted query, it is still a valid question to show.
  const sourceText = input.sourceText === undefined ? input.query : input.sourceText;
  const reply = String(input.reply || '').trim();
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
    results.push({
      type: 'article',
      id: resultId('a', `${query}:${plain.slice(0, 120)}`),
      title,
      description,
      input_message_content: rich || replyTextContent(plain || reply, sourceText),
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
    answer.button = {
      text: 'Open @PierrotAi_bot',
      start_parameter: sanitizeStartParameter(input.ownerOnlyNotice ? 'owner_archive' : 'inline'),
    };
  }

  return answer;
}

function sanitizeStartParameter(value: string): string {
  const cleaned = String(value || '')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned || 'inline';
}

/**
 * A rich inline payload is optional. If Telegram rejects it, the same answer is
 * returned as supported text HTML. answerInlineQuery is atomic: a rejected call
 * has not sent anything, so this fallback cannot duplicate a message.
 *
 * The fallback is derived from the rich content itself (question + answer), not
 * from a static "open the private chat" notice. Unsupported rich tags are
 * converted to Telegram's text HTML subset and the result is bounded to 4096
 * characters.
 */
export function textOnlyInlineAnswer(answer: InlineAnswer): InlineAnswer {
  return {
    ...answer,
    results: answer.results.map((result) => {
      const content = result.input_message_content;

      if (content.type !== 'rich_message') return result;

      const text = textFromRichMessageHtml(content.rich_message.html);

      return {
        ...result,
        input_message_content: {
          type: 'text' as const,
          // Never send an empty message_text: Telegram requires 1-4096 chars.
          message_text: text || escapeHtml(result.title || 'Pierrot'),
          parse_mode: 'HTML' as const,
          link_preview_options: { is_disabled: false },
        },
      };
    }),
  };
}
