/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  buildInlineAnswer,
  INLINE_MAX_TEXT_MESSAGE_CHARS,
  isInlineQueryReady,
  normalizeInlineQuery,
  richMessageHtmlToTelegramHtml,
  textFromRichMessageHtml,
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
    expect(answer.button?.start_parameter).toBe('inline');
    expect(answer.button).not.toHaveProperty('type');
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

  it('falls back to full text content when a rich payload is rejected', () => {
    const answer = buildInlineAnswer({
      query: 'Что нового?',
      sourceText: 'Что нового?\nПроверь <это> & то',
      reply: 'Ответ **жирным** и <обычный>.',
      richHtml:
        '<blockquote>Что нового?<br>Проверь &lt;это&gt; &amp; то</blockquote>\n<p>Ответ <b>жирным</b> и &lt;обычный&gt;.</p>',
    });
    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;

    expect(content.type).toBe('text');
    expect(fallback.is_personal).toBe(true);
    if (content.type !== 'text') throw new Error('Expected text content.');

    // The original question and the answer survive the downgrade.
    expect(content.message_text).toContain('Что нового?');
    expect(content.message_text).toContain('Проверь &lt;это&gt; &amp; то');
    expect(content.message_text).toContain('Ответ <b>жирным</b> и &lt;обычный&gt;');
    expect(content.message_text).not.toContain('Open the private chat');
    expect(content.parse_mode).toBe('HTML');
  });

  it('returns an owner-only notice with switch_pm instead of private data', () => {
    const answer = buildInlineAnswer({
      query: 'media archive for 2025',
      reply: '',
      ownerOnlyNotice: true,
    });

    expect(answer.results[0].title).toBe('Owner archive');
    expect(answer.results[0].input_message_content.type).toBe('text');
    expect(answer.button?.start_parameter).toBe('owner_archive');
    expect(answer.is_personal).toBe(true);
  });

  it('returns an error article with a valid switch_pm button', () => {
    const answer = buildInlineAnswer({ query: 'question', reply: '', error: true });

    expect(answer.results[0].title).toContain('private chat');
    // Telegram's InlineQueryResultsButton has no `type` field. `switch_pm` is
    // expressed through `start_parameter`.
    expect(answer.button).toEqual({
      text: 'Open @PierrotAi_bot',
      start_parameter: 'inline',
    });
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

describe('Telegram Rich Message rejection fallback', () => {
  it('keeps the answer body instead of a private-chat placeholder', () => {
    const fallback = textOnlyInlineAnswer(
      buildInlineAnswer({
        query: 'Explain the news',
        sourceText: 'Explain the news',
        reply: 'The answer is in this message.',
        richHtml:
          '<blockquote>Explain the news</blockquote>\n<p>The answer is <b>in this message</b>.</p>',
      })
    );
    const content = fallback.results[0].input_message_content;

    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text).toContain('Explain the news');
    expect(content.message_text).toContain('The answer is <b>in this message</b>.');
    expect(content.message_text.toLowerCase()).not.toContain('private chat');
  });

  it('escapes raw HTML and drops script/style content', () => {
    const html =
      '<p>1 &lt; 2 &amp; 3</p><script>alert("secret")</script><style>.x{}</style><p>&lt;b&gt;safe&lt;/b&gt;</p>';
    const text = textFromRichMessageHtml(html);

    expect(text).toContain('1 &lt; 2 &amp; 3');
    expect(text).toContain('&lt;b&gt;safe&lt;/b&gt;');
    expect(text).not.toContain('<script');
    expect(text).not.toContain('alert');
    expect(text).not.toContain('<style');
    // No unsupported rich tag survives.
    expect(text).not.toContain('<p>');
    expect(text).not.toContain('<br>');
  });

  it('escapes a bare ampersand and keeps Cyrillic intact', () => {
    const text = textFromRichMessageHtml('<p>Привет & мир — это тест</p>');

    expect(text).toBe('Привет &amp; мир — это тест');
    expect(text).toContain('Привет');
    expect(text).toContain('мир');
    expect(richMessageHtmlToTelegramHtml('<p>1 < 2</p>')).toBe('1 &lt; 2');
    expect(richMessageHtmlToTelegramHtml('<p>a&nbsp;b &copy; c&apos;d</p>')).toBe(
      "a b &amp;copy; c&#39;d"
    );
  });

  it('bounds a very long answer to 4096 characters with balanced tags', () => {
    const html = `<blockquote>${'в'.repeat(600)}</blockquote>\n<p>${'<b>слово</b> '.repeat(
      2_000
    )}</p>`;
    const text = textFromRichMessageHtml(html);

    expect(text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(text).toContain('в'.repeat(100));
    expect(text).toContain('…');
    expect((text.match(/<b>/g) || []).length).toBe((text.match(/<\/b>/g) || []).length);
    expect(text.endsWith('</blockquote>') || text.includes('</blockquote>')).toBe(true);
    // Never truncate in the middle of an entity.
    expect(text).not.toMatch(/&[a-zA-Z0-9#]*$/);
  });

  it('keeps a long Cyrillic answer and never returns an empty message', () => {
    const text = textFromRichMessageHtml(`<p>${'я'.repeat(10_000)}</p>`);
    expect(text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(text.length).toBeGreaterThan(4_000);

    const empty = textOnlyInlineAnswer({
      results: [
        {
          type: 'article',
          id: 'x',
          title: 'Pierrot',
          input_message_content: { type: 'rich_message', rich_message: { html: '' } },
        },
      ],
      cache_time: 0,
      is_personal: true,
    });
    const content = empty.results[0].input_message_content;
    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text.length).toBeGreaterThan(0);
  });

  it('converts block structure to readable text lines', () => {
    const text = richMessageHtmlToTelegramHtml(
      '<h2>Title</h2><ul><li>One</li><li>Two</li></ul><pre><code>a &lt; b</code></pre>'
    );

    expect(text).toContain('Title');
    expect(text).toContain('• One');
    expect(text).toContain('• Two');
    expect(text).toContain('<pre><code>a &lt; b</code></pre>');
    expect(text).not.toContain('<h2>');
    expect(text).not.toContain('<li>');
  });

  it('produces a valid non-empty text article for an empty answer', () => {
    const answer = buildInlineAnswer({ query: 'real question', reply: '' });
    const content = answer.results[0].input_message_content;

    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text.length).toBeGreaterThan(0);
    expect(content.message_text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(content.parse_mode).toBe('HTML');
  });

  it('keeps only safe links in the text fallback', () => {    const text = richMessageHtmlToTelegramHtml(
      '<p><a href="https://example.com/a">safe</a> <a href="javascript:alert(1)">bad</a></p>'
    );

    expect(text).toContain('<a href="https://example.com/a">safe</a>');
    expect(text).toContain('bad');
    expect(text).not.toContain('javascript:');
    expect((text.match(/<a /g) || []).length).toBe((text.match(/<\/a>/g) || []).length);

    const unsafeOnly = richMessageHtmlToTelegramHtml(
      '<p><a href="javascript:alert(1)">unsafe</a></p>'
    );
    expect(unsafeOnly).toBe('unsafe');

    const queryLink = richMessageHtmlToTelegramHtml(
      '<p><a href="https://example.com/?a=1&b=2">query</a></p>'
    );
    expect(queryLink).toContain('href="https://example.com/?a=1&amp;b=2"');
  });
});
