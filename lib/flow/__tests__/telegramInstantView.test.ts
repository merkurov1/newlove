/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { resolveTelegramStartParam } from '@/lib/telegram/miniAppRoutes';

import { normalizeFlowItem } from '../content';
import { publishTelegramContent } from '../telegram';

// Fixture only. The production hash is server configuration and is never
// committed to the repository.
const HASH = '22e613409c3e034789';
const CANONICAL = 'https://www.merkurov.love/flow/telegram-test';

const originalFetch = global.fetch;
const originalEnv = { ...process.env };

function content(overrides: Record<string, unknown> = {}) {
  return normalizeFlowItem({
    id: 'flow-iv-1',
    slug: 'telegram-test',
    title: 'Instant View test',
    body_md: 'A short public note.',
    type: 'note',
    lang: 'en',
    status: 'published',
    visibility: 'public',
    published_at: '2026-11-28T07:10:27.959Z',
    metadata: {},
    ...overrides,
  } as any);
}

type FetchCall = { url: string; body: Record<string, unknown> };

function installFetch() {
  const calls: FetchCall[] = [];

  global.fetch = jest.fn(async (url, init) => {
    calls.push({
      url: String(url),
      body: JSON.parse(String((init as RequestInit).body)),
    });

    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: { message_id: 42, chat: { id: -1001 } },
      }),
    } as unknown as Response;
  }) as never;

  return calls;
}

/** Every user-visible text/caption the publisher sent, in delivery order. */
function deliveredText(calls: FetchCall[]): string {
  return calls
    .map((call) => {
      const body = call.body;
      const parts: string[] = [];

      if (typeof body.text === 'string') parts.push(body.text);
      if (typeof body.caption === 'string') parts.push(body.caption);

      if (Array.isArray(body.media)) {
        for (const entry of body.media) {
          if (entry && typeof entry === 'object' && typeof entry.caption === 'string') {
            parts.push(entry.caption);
          }
        }
      }

      return parts.join('\n');
    })
    .filter(Boolean)
    .join('\n');
}

function instantViewLinks(text: string) {
  return [...text.matchAll(/https:\/\/t\.me\/iv\?url=([^&"]+)&amp;rhash=([a-f0-9]+)/g)].map(
    (match) => ({
      wrapper: `https://t.me/iv?url=${match[1]}&rhash=${match[2]}`,
      pageUrl: decodeURIComponent(match[1]),
      hash: match[2],
    })
  );
}

function anchors(text: string): Array<{ href: string; label: string }> {
  return [...text.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)].map((match) => ({
    href: match[1].replace(/&amp;/g, '&'),
    label: match[2],
  }));
}

function visibleText(html: string): string {
  return html
    .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, '$1')
    .replace(/<[^>]+>/g, '');
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.PIERROT_BOT_TOKEN = 'test-bot-token';
  process.env.TELEGRAM_CHANNEL_ID = '@test-channel';
  delete process.env.OSIRIS_BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_MINI_APP_BOT_USERNAME;
  delete process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  delete process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH;
  delete process.env.TELEGRAM_INSTANT_VIEW_HASH;
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env = { ...originalEnv };
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('Telegram publication Instant View link', () => {
  it('uses the verified Instant View wrapper for the canonical Flow post', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    const result = await publishTelegramContent(content());

    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const text = deliveredText(calls);
    const links = instantViewLinks(text);

    expect(links).toHaveLength(1);
    expect(links[0].pageUrl).toBe(CANONICAL);
    expect(links[0].hash).toBe(HASH);
    expect(text).toContain('>[ Flow ]</a>');
    expect(text).not.toContain('startapp=');
  });

  it('prefers a verified Instant View link over the Mini App link', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    process.env.TELEGRAM_MINI_APP_BOT_USERNAME = 'PierrotAi_bot';
    const calls = installFetch();

    await publishTelegramContent(content());

    const text = deliveredText(calls);
    expect(text).toContain('https://t.me/iv?url=');
    expect(text).toContain(`rhash=${HASH}`);
    expect(text).not.toContain('startapp=');
  });

  it('keeps the [ Flow ] label on one line with its href intact', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    await publishTelegramContent(content());

    const text = deliveredText(calls);
    const flowLines = text.split('\n').filter((line) => line.includes('[ Flow ]'));
    expect(flowLines).toHaveLength(1);
    expect(flowLines[0]).toMatch(
      /<a href="https:\/\/t\.me\/iv\?url=[^"]+&amp;rhash=[a-f0-9]+">\[ Flow \]<\/a>/
    );
  });

  it('keeps the existing canonical link when the hash is missing or invalid', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = 'not-a-real-hash';
    const calls = installFetch();

    await publishTelegramContent(content());

    const text = deliveredText(calls);
    expect(text).toContain(CANONICAL);
    expect(text).not.toContain('t.me/iv');
  });

  it('falls back to the existing Mini App link when the hash is missing', async () => {
    process.env.TELEGRAM_MINI_APP_BOT_USERNAME = 'PierrotAi_bot';
    const calls = installFetch();

    await publishTelegramContent(content());

    const text = deliveredText(calls);
    expect(text).toContain('https://t.me/PierrotAi_bot?startapp=');
    expect(text).not.toContain('t.me/iv');
  });

  it('falls back to the Mini App link for a malformed hash', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = '<real editor hash>';
    process.env.TELEGRAM_MINI_APP_BOT_USERNAME = 'PierrotAi_bot';
    const calls = installFetch();

    await publishTelegramContent(content());

    const text = deliveredText(calls);
    expect(text).toContain('https://t.me/PierrotAi_bot?startapp=');
    expect(text).not.toContain('t.me/iv');
  });

  it.each([
    ['draft', 'public'],
    ['published', 'private'],
    ['pending', 'public'],
    ['archived', 'private'],
    [null, 'public'],
    ['published', null],
    [null, null],
  ])('never wraps a row without explicit public state (status=%s visibility=%s)', async (status, visibility) => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    await publishTelegramContent(content({ status, visibility }));

    const text = deliveredText(calls);
    expect(text).not.toContain('t.me/iv');
    expect(text).toContain(CANONICAL);
  });

  it('does not leak the hash to console output', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    installFetch();
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => undefined)
    );

    const result = await publishTelegramContent(content());

    const consoleOutput = spies
      .flatMap((spy) => spy.mock.calls)
      .flat()
      .map((value) => (typeof value === 'string' ? value : ''))
      .join('\n');

    expect(result.ok).toBe(true);
    expect(consoleOutput).not.toContain(HASH);
  });
});

describe('Telegram publication — Flow link posts', () => {
  const SOURCE_URL = 'https://example.com/linked-article';

  it('keeps Instant View off the external URL and opens [ Flow ] in the Mini App', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    process.env.TELEGRAM_MINI_APP_BOT_USERNAME = 'PierrotAi_bot';
    const calls = installFetch();

    const result = await publishTelegramContent(
      content({
        type: 'link',
        title: 'Linked page title',
        body_md: `Commentary about the link. ${SOURCE_URL}`,
        source_url: SOURCE_URL,
        metadata: {
          link_preview: {
            url: SOURCE_URL,
            title: 'Linked page title',
            description: 'An accessible description of the destination.',
            site_name: 'example.com',
          },
        },
      })
    );

    expect(result.ok).toBe(true);
    const text = deliveredText(calls);

    expect(text).not.toContain('t.me/iv');
    expect(text).not.toContain('rhash=');
    expect(text).toContain('<b>Linked page title</b>');
    expect(text).toContain('An accessible description of the destination.');
    expect(text).toContain('Commentary about the link.');
    expect(visibleText(text)).not.toContain(SOURCE_URL);

    const links = anchors(text);
    const external = links.find((link) => link.href === SOURCE_URL);
    expect(external).toBeDefined();
    expect(external?.label).toBe('example.com');
    expect(external?.href).not.toMatch(/t\.me\/iv|rhash=/);

    const flow = links.find((link) => link.label === '[ Flow ]');
    expect(flow?.href).toMatch(/^https:\/\/t\.me\/PierrotAi_bot\?startapp=/);

    const startParam = decodeURIComponent(
      new URL(flow?.href ?? '').searchParams.get('startapp') ?? ''
    );
    expect(resolveTelegramStartParam(startParam)).toBe('/flow/telegram-test');
  });

  it('detects a link post from the record type without searching the composed text', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    process.env.TELEGRAM_MINI_APP_BOT_USERNAME = 'PierrotAi_bot';
    const calls = installFetch();

    await publishTelegramContent(
      content({
        type: 'link',
        title: 'A link without a URL in its body',
        body_md: 'Only the author commentary is visible.',
        source_url: SOURCE_URL,
        metadata: {},
      })
    );

    const text = deliveredText(calls);
    expect(text).not.toContain('t.me/iv');
    expect(text).toContain('startapp=');
    expect(anchors(text).some((link) => link.href === SOURCE_URL)).toBe(true);
  });

  it('keeps Instant View for an ordinary note that mentions the same URL', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    await publishTelegramContent(
      content({
        type: 'note',
        title: 'An ordinary note',
        body_md: `A note that happens to mention ${SOURCE_URL}`,
        source_url: SOURCE_URL,
        metadata: {},
      })
    );

    const text = deliveredText(calls);
    expect(instantViewLinks(text)).toHaveLength(1);
    expect(text).toContain(`rhash=${HASH}`);
    expect(text).not.toContain('startapp=');
  });

  it('falls back to the canonical Flow post when no Mini App bot is configured', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    await publishTelegramContent(
      content({
        type: 'link',
        title: 'Canonical link fallback',
        body_md: '',
        source_url: SOURCE_URL,
        metadata: {},
      })
    );

    const text = deliveredText(calls);
    expect(text).not.toContain('t.me/iv');
    expect(text).not.toContain('startapp=');
    expect(anchors(text).some((link) => link.href === CANONICAL)).toBe(true);
  });
});

describe.each([
  {
    name: 'text-only note',
    overrides: { type: 'note', body_md: 'First paragraph.\n\nSecond paragraph.' },
  },
  {
    name: 'Markdown article',
    overrides: {
      type: 'article',
      title: 'Markdown article',
      body_md: '## Section one\n\n**Bold** and *italic*.\n\n- one\n- two',
    },
  },
  {
    name: 'image post with caption',
    overrides: {
      type: 'photo',
      title: 'Image post',
      body_md: '',
      metadata: {
        image: 'https://cdn.example.com/photo.jpg',
        caption: 'A caption',
      },
    },
  },
  {
    name: 'video / supported media',
    overrides: {
      type: 'video',
      title: 'Video post',
      body_md: 'Video description.',
      source_url: 'https://www.youtube.com/watch?v=abc123def45',
    },
  },
  {
    name: 'quote post',
    overrides: {
      type: 'quote',
      title: 'Quote post',
      body_md: '> Quoted line.',
    },
  },
  {
    name: 'mixed post',
    overrides: {
      type: 'mixed',
      title: 'Mixed post',
      body_md: 'Commentary about the image.',
      metadata: { image: 'https://cdn.example.com/mixed.jpg' },
    },
  },
])('Instant View for $name', ({ overrides }) => {
  it('keeps the Instant View Flow link and all publication content', async () => {
    process.env.TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH = HASH;
    const calls = installFetch();

    const result = await publishTelegramContent(content(overrides));

    expect(result.ok).toBe(true);
    const text = deliveredText(calls);
    const links = instantViewLinks(text);

    expect(links.length).toBeGreaterThanOrEqual(1);
    expect(links.every((link) => link.pageUrl === CANONICAL)).toBe(true);
    expect(links.every((link) => link.hash === HASH)).toBe(true);
    expect(text).toContain('>[ Flow ]</a>');
    expect(text).not.toContain('startapp=');
  });
});
