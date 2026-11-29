/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  buildInlineAnswer,
  INLINE_MAX_TEXT_MESSAGE_CHARS,
  isInlineQueryReady,
  normalizeInlineQuery,
  textOnlyInlineAnswer,
} from '../inline';

function richHtmlOf(answer: ReturnType<typeof buildInlineAnswer>): string {
  const content = answer.results[0].input_message_content;
  if (content.type !== 'rich_message') throw new Error('Expected rich message content.');
  return content.rich_message.html;
}

function textOf(answer: ReturnType<typeof buildInlineAnswer>): string {
  const content = answer.results[0].input_message_content;
  if (content.type !== 'text') throw new Error('Expected text content.');
  return content.message_text;
}

describe('Telegram Inline Mode results', () => {
  it('returns a prompt result and switch_pm for empty or short queries', () => {
    expect(isInlineQueryReady('')).toBe(false);
    expect(isInlineQueryReady('a')).toBe(false);
    expect(normalizeInlineQuery('  hello   world ')).toBe('hello world');

    const answer = buildInlineAnswer({ query: ' ', reply: '' });
    expect(answer.results).toHaveLength(1);
    expect(answer.results[0].title).toBe('Ask Pierrot');
    expect(answer.button?.type).toBe('switch_pm');
    expect(answer.is_personal).toBe(true);
    expect(answer.cache_time).toBe(0);
  });

  it('builds a compact article and marks it personal', () => {
    const answer = buildInlineAnswer({
      query: 'what is new?',
      reply: 'A **short** answer.',
      richHtml: '<p>A <b>short</b> answer.</p>',
      title: 'Pierrot',
      description: 'A short answer',
    });

    expect(answer.results).toHaveLength(1);
    expect(answer.results[0].type).toBe('article');
    expect(answer.results[0].input_message_content.type).toBe('rich_message');
    expect(answer.is_personal).toBe(true);
    expect(answer.cache_time).toBe(0);
    expect(answer.button).toBeUndefined();
  });

  it('falls back to text content when rich content must be removed', () => {
    const answer = buildInlineAnswer({
      query: 'question',
      reply: 'Answer',
      richHtml: '<p>Answer</p>',
    });
    const fallback = textOnlyInlineAnswer(answer);

    expect(fallback.results[0].input_message_content.type).toBe('text');
    expect(fallback.is_personal).toBe(true);
  });

  it('returns an owner-only notice with switch_pm instead of private data', () => {
    const answer = buildInlineAnswer({
      query: 'media archive for 2025',
      reply: '',
      ownerOnlyNotice: true,
    });

    expect(answer.results[0].title).toBe('Owner archive');
    expect(answer.results[0].input_message_content.type).toBe('text');
    expect(answer.button?.type).toBe('switch_pm');
    expect(answer.is_personal).toBe(true);
  });

  it('returns an error article with a private-chat button', () => {
    const answer = buildInlineAnswer({ query: 'question', reply: '', error: true });

    expect(answer.results[0].title).toContain('private chat');
    expect(answer.button?.type).toBe('switch_pm');
  });
});

describe('Telegram Inline Mode question context', () => {
  it('puts the original question before the answer in the same rich message', () => {
    const sourceText = 'Что нового?\nРасскажи кратко, пожалуйста!';
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply: 'Короткий ответ.',
      richHtml: '<p>Короткий ответ.</p>',
    });

    const html = richHtmlOf(answer);
    expect(html).toBe(
      '<blockquote>Что нового?<br>Расскажи кратко, пожалуйста!</blockquote>\n<p>Короткий ответ.</p>'
    );
    expect(html.indexOf('Что нового?')).toBeLessThan(html.indexOf('Короткий ответ.'));
  });

  it('uses the question as a compact quote in the text fallback too', () => {
    const sourceText = 'Первый вопрос?\nВторой вопрос — и ещё один.';
    const answer = buildInlineAnswer({ query: sourceText, sourceText, reply: 'Ответ.' });

    const text = textOf(answer);
    expect(text).toBe(
      `<blockquote>Первый вопрос?\nВторой вопрос — и ещё один.</blockquote>\n\nОтвет.`
    );
  });

  it('escapes HTML and special characters in the question', () => {
    const sourceText = '<b>1 < 2 & "3"</b>\n<script>alert(1)</script>';
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply: 'A < B & C',
      richHtml: '<p>A &lt; B &amp; C</p>',
    });

    const html = richHtmlOf(answer);
    expect(html).toContain(
      '&lt;b&gt;1 &lt; 2 &amp; &quot;3&quot;&lt;/b&gt;<br>&lt;script&gt;alert(1)&lt;/script&gt;'
    );
    expect(html).not.toContain('<script>');

    const textAnswer = buildInlineAnswer({ query: sourceText, sourceText, reply: 'A < B & C' });
    const text = textOf(textAnswer);
    expect(text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(text).toContain('A &lt; B &amp; C');
    expect(text).not.toContain('<script>');
  });

  it('bounds a long question and answer to a safe text message', () => {
    const sourceText = 'а'.repeat(5_000);
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply: 'б'.repeat(5_000),
    });

    const text = textOf(answer);
    expect(text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(text.startsWith(`<blockquote>${'а'.repeat(100)}`)).toBe(true);
    expect(text).toContain('…');
    expect(text).toContain('</blockquote>\n\n');
  });

  it('falls back to bounded text when rich content plus the question exceeds the limit', () => {
    const sourceText = 'q'.repeat(600);
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply: 'x'.repeat(31_000),
      richHtml: `<p>${'x'.repeat(31_000)}</p>`,
    });

    const content = answer.results[0].input_message_content;
    expect(content.type).toBe('text');
    const text = textOf(answer);
    expect(text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(text.startsWith('<blockquote>')).toBe(true);
    expect(text).toContain('</blockquote>\n\n');
  });

  it('sends a normal answer without a quote when the original question is unavailable', () => {
    const richAnswer = buildInlineAnswer({
      query: 'what is new?',
      sourceText: null,
      reply: 'Answer',
      richHtml: '<p>Answer</p>',
    });
    expect(richHtmlOf(richAnswer)).toBe('<p>Answer</p>');

    const textAnswer = buildInlineAnswer({
      query: 'what is new?',
      sourceText: null,
      reply: 'Answer',
    });
    expect(textOf(textAnswer)).toBe('Answer');

    const emptySourceAnswer = buildInlineAnswer({
      query: 'what is new?',
      sourceText: '   ',
      reply: 'Answer',
      richHtml: '<p>Answer</p>',
    });
    expect(richHtmlOf(emptySourceAnswer)).toBe('<p>Answer</p>');
  });

  it('uses the compacted query as the question when no separate source is supplied', () => {
    const answer = buildInlineAnswer({
      query: 'what   is new?',
      reply: 'Answer',
      richHtml: '<p>Answer</p>',
    });

    expect(richHtmlOf(answer)).toBe('<blockquote>what   is new?</blockquote>\n<p>Answer</p>');
  });
});
