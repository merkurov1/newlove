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

export type InlineResultsButton = {
  text: string;
  type?: 'switch_pm';
  parameter?: string;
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
      type: 'switch_pm',
      parameter: input.ownerOnlyNotice ? 'owner_archive' : 'inline',
    };
  }

  return answer;
}

/**
 * A rich inline payload is optional. If Telegram rejects it, the same answer is
 * returned as text. answerInlineQuery is atomic: a rejected call has not sent
 * anything, so this fallback cannot duplicate a message.
 */
export function textOnlyInlineAnswer(answer: InlineAnswer): InlineAnswer {
  return {
    ...answer,
    results: answer.results.map((result) => ({
      ...result,
      input_message_content:
        result.input_message_content.type === 'rich_message'
          ? {
              type: 'text' as const,
              message_text: '<b>Pierrot</b>\nOpen the private chat to view this answer.',
              parse_mode: 'HTML' as const,
            }
          : result.input_message_content,
    })),
  };
}
