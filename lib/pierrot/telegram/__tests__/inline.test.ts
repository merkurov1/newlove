/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  buildInlineAnswer,
  isInlineQueryReady,
  normalizeInlineQuery,
  textOnlyInlineAnswer,
} from '../inline';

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
