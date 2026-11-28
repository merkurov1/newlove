/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import { PIERROT_RESPONSE_VERSION } from '@/lib/pierrot/response/types';
import {
  buildTelegramRichReply,
  markdownToRichHtml,
  TELEGRAM_RICH_MESSAGE_MAX_CHARS,
} from '../richReply';

describe('Telegram Rich Message adapter', () => {
  it('renders a validated structured response without arbitrary Telegram JSON', () => {
    const reply = buildTelegramRichReply({
      reply: 'Fallback text',
      response: {
        version: PIERROT_RESPONSE_VERSION,
        language: 'en',
        blocks: [
          { type: 'heading', level: 2, text: 'Summary' },
          { type: 'text', markdown: 'A **short** answer with `code`.' },
          {
            type: 'table',
            columns: [
              { key: 'k', label: 'Key' },
              { key: 'v', label: 'Value' },
            ],
            rows: [{ k: 'A', v: '1' }],
          },
        ],
      },
    });

    expect(reply.structured).toBe(true);
    expect(reply.chunks).toHaveLength(1);
    expect(reply.chunks[0].html).toContain('<h2>Summary</h2>');
    expect(reply.chunks[0].html).toContain('<b>short</b>');
    expect(reply.chunks[0].html).toContain('<table>');
    expect(reply.plain).toBe('Fallback text');
  });

  it('derives a closed structure from Markdown when no payload is supplied', () => {
    const reply = buildTelegramRichReply({
      reply: ['## Title', '', '- first', '- second', '', '> quote'].join('\n'),
    });

    expect(reply.chunks.length).toBeGreaterThan(0);
    expect(reply.chunks[0].html).toContain('<h2>Title</h2>');
    expect(reply.chunks[0].html).toContain('<ul>');
    expect(reply.chunks[0].html).toContain('<blockquote>');
  });

  it('drops unsafe links and escapes HTML', () => {
    const html = markdownToRichHtml(
      '<script>alert(1)</script> [bad](javascript:alert(1)) [good](https://example.com/a)'
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<a href="https://example.com/a">good</a>');
  });

  it('splits very long answers into safe Rich Message chunks', () => {
    const paragraph = 'Long paragraph with **bold** text. '.repeat(1_200);
    const reply = buildTelegramRichReply({ reply: paragraph });

    expect(reply.chunks.length).toBeGreaterThan(1);
    for (const chunk of reply.chunks) {
      expect(chunk.html.length).toBeLessThanOrEqual(TELEGRAM_RICH_MESSAGE_MAX_CHARS + 1_000);
    }
  });

  it('keeps the Markdown fallback even when the rich payload is invalid', () => {
    const reply = buildTelegramRichReply({
      reply: 'Plain **fallback**',
      response: { version: 999, blocks: [] },
    });

    expect(reply.structured).toBe(false);
    expect(reply.plain).toBe('Plain **fallback**');
    expect(reply.chunks[0].html).toContain('<b>fallback</b>');
  });
});
