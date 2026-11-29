/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  buildInlineAnswer,
  INLINE_MAX_TEXT_MESSAGE_CHARS,
  inlineResultsForTelegram,
  isInlineQueryReady,
  isInlineRichHtmlSupported,
  normalizeInlineQuery,
  sanitizeInlineText,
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

  it('falls back to the full text answer instead of a placeholder when rich content is rejected', () => {
    const question = 'Что изменилось?\nРасскажи подробно.';
    const answer = buildInlineAnswer({
      query: question,
      sourceText: question,
      reply: 'Первая строка.\n\n**Вторая строка** с деталями.',
      richHtml: '<p>Первая строка.</p><p><b>Вторая строка</b> с деталями.</p>',
    });
    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;

    expect(content.type).toBe('text');
    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text).toContain('<blockquote>Что изменилось?\nРасскажи подробно.</blockquote>');
    expect(content.message_text).toContain('Первая строка.');
    expect(content.message_text).toContain('Вторая строка с деталями.');
    expect(content.message_text).not.toContain('Open the private chat to view this answer');
    expect(fallback.is_personal).toBe(true);
  });

  it('keeps identifiers with underscores and link targets in the text fallback', () => {
    const answer = buildInlineAnswer({
      query: 'show config',
      sourceText: 'show config',
      reply:
        'Set `pierrot_telegram_update_leases` in the worker.\nSee [the guide](https://example.test/guide) for details.',
      richHtml:
        '<p>Set <code>pierrot_telegram_update_leases</code> in the worker.</p><p>See <a href="https://example.test/guide">the guide</a> for details.</p>',
    });

    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;
    if (content.type !== 'text') throw new Error('Expected text content.');

    expect(content.message_text).toContain('pierrot_telegram_update_leases');
    expect(content.message_text).toContain('the guide (https://example.test/guide)');
    expect(content.message_text).toContain('<blockquote>show config</blockquote>');
  });

  it('keeps headings and list structure when converting rich HTML to text', () => {
    const answer = buildInlineAnswer({
      query: 'summary',
      sourceText: 'summary',
      reply: '## Итог\n- Первый\n- Второй',
      richHtml: '<h2>Итог</h2><ul><li>Первый</li><li>Второй</li></ul>',
    });

    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;
    if (content.type !== 'text') throw new Error('Expected text content.');

    expect(content.message_text).toContain('Итог\n');
    expect(content.message_text).toContain('Первый');
    expect(content.message_text).toContain('Второй');
    expect(content.message_text).not.toContain('<h2>');
    expect(content.message_text).not.toContain('<ul>');
  });

  it('keeps code block content in the text fallback', () => {
    const answer = buildInlineAnswer({
      query: 'show code',
      reply: 'Before\n```js\nconst answer = 42;\n```\nAfter',
      richHtml: '<p>Before</p><pre><code class="language-js">const answer = 42;</code></pre><p>After</p>',
    });
    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;

    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text).toContain('const answer = 42;');
    expect(content.message_text).toContain('Before');
    expect(content.message_text).toContain('After');
  });

  it('serializes a valid start_parameter button and no switch_pm type', () => {
    const answer = buildInlineAnswer({ query: '', reply: '' });

    expect(answer.button).toEqual({
      text: 'Open @PierrotAi_bot',
      start_parameter: 'inline',
    });
    expect(answer.button).not.toHaveProperty('type');
    expect(answer.button).not.toHaveProperty('parameter');
  });

  it('never sends internal fallback content to the Bot API', () => {
    const answer = buildInlineAnswer({
      query: 'question',
      sourceText: 'question',
      reply: 'Answer',
      richHtml: '<p>Answer</p>',
    });
    const [result] = inlineResultsForTelegram(answer);

    expect(result.input_message_content).toEqual({
      type: 'rich_message',
      rich_message: { html: '<blockquote>question</blockquote>\n<p>Answer</p>' },
    });
    expect(result).not.toHaveProperty('fallback_input_message_content');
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

  it('returns an error article with a private-chat button', () => {
    const answer = buildInlineAnswer({ query: 'question', reply: '', error: true });

    expect(answer.results[0].title).toContain('private chat');
    expect(answer.button?.start_parameter).toBe('inline');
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

  it('never sends external media inside an inline rich message', () => {
    const sourceText = 'Что на фото?\nПокажи подпись.';
    const reply = 'На фото есть подпись.';
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply,
      richHtml: '<p>На фото есть подпись.</p><img src="https://example.test/photo.jpg"/>',
    });

    expect(isInlineRichHtmlSupported('<p>Answer</p>')).toBe(true);
    expect(isInlineRichHtmlSupported('<figure><img src="x"/></figure>')).toBe(false);
    const content = answer.results[0].input_message_content;
    expect(content.type).toBe('text');
    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text).toContain(
      '<blockquote>Что на фото?\nПокажи подпись.</blockquote>'
    );
    expect(content.message_text).toContain('На фото есть подпись.');
  });

  it('keeps the question and as much of a long answer as possible in the rich fallback', () => {
    const sourceText = 'Длинный вопрос? '.repeat(40);
    const reply = 'Длинный ответ. '.repeat(400);
    const answer = buildInlineAnswer({
      query: sourceText,
      sourceText,
      reply,
      richHtml: `<p>${reply}</p>`,
    });
    expect(answer.results[0].input_message_content.type).toBe('rich_message');

    const fallback = textOnlyInlineAnswer(answer);
    const content = fallback.results[0].input_message_content;
    expect(content.type).toBe('text');
    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text.length).toBeLessThanOrEqual(INLINE_MAX_TEXT_MESSAGE_CHARS);
    expect(content.message_text).toContain('<blockquote>Длинный вопрос?');
    expect(content.message_text).toContain('Длинный ответ.');
    expect(content.message_text).toContain('</blockquote>\n\n');
  });

  it('uses the markdown answer when rich HTML contains only media', () => {
    const answer = buildInlineAnswer({
      query: 'photo',
      sourceText: 'photo',
      reply: 'Подпись к фотографии.',
      richHtml: '<tg-collage><img src="https://example.test/photo.jpg"/></tg-collage>',
    });

    const content = answer.results[0].input_message_content;
    expect(content.type).toBe('text');
    if (content.type !== 'text') throw new Error('Expected text content.');
    expect(content.message_text).toContain('<blockquote>photo</blockquote>');
    expect(content.message_text).toContain('Подпись к фотографии.');
    expect(content.message_text).not.toContain('<img');
  });

  it('removes control characters and lone surrogates before building a result', () => {
    expect(sanitizeInlineText('a\u0000b\u0001c\u0008d')).toBe('abcd');
    expect(sanitizeInlineText('ok\nnext\tline')).toBe('ok\nnext\tline');
    expect(sanitizeInlineText('bad\uD800text')).not.toContain('\uD800');

    const answer = buildInlineAnswer({
      query: 'question \uD800',
      sourceText: 'question \uD800',
      reply: 'answer \u0001 with \uD800',
      richHtml: '<p>answer \u0001 with \uD800</p>',
    });
    const html = richHtmlOf(answer);
    expect(html).not.toContain('\uD800');
    expect(html).not.toContain('\u0001');
    expect(html).toContain('question');
    expect(html).toContain('answer');
  });
});
