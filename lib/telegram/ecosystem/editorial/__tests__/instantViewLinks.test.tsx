/** @jest-environment node */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

import EditorialMessagePreview from '@/components/pierrot/workspace/EditorialMessagePreview';
import {
  buildEditorialReviewBlocks,
  parseEditorialContent,
  renderEditorialBlocksHtml,
  renderInlineTelegramHtml,
  serializeEditorialContent,
} from '../presentation';
import { buildEditorialReviewMessages } from '../reviewMessage';
import { resolveEditorialReviewHref } from '../reviewLinks.server';
import type { EditorialHrefContext } from '../presentation';
import { FLOW_ONE, FLOW_TWO, draftFor } from '../testing/fixtures';

const HASH = 'a1b2c3d4e5f607';
const ENV = { TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: HASH };
const FLOW_URL = 'https://www.merkurov.love/flow/doroga-k-hramu';
const FLOW_URL_TWO = 'https://www.merkurov.love/flow/foto-iz-masterskoy';
const IV_URL = `https://t.me/iv?url=${encodeURIComponent(FLOW_URL)}&rhash=${HASH}`;

function context(overrides: Partial<EditorialHrefContext> = {}): EditorialHrefContext {
  return {
    format: 'flow_selection',
    kind: 'material',
    meta: 'article',
    label: '«Дорога к храму»',
    ...overrides,
  };
}

function flowDraft() {
  return draftFor('flow_selection', [FLOW_ONE, FLOW_TWO]);
}

describe('editorial Instant View links', () => {
  it('never treats a Flow URL alone as an article', () => {
    expect(resolveEditorialReviewHref(FLOW_URL, undefined, ENV)).toBe(FLOW_URL);
    expect(
      resolveEditorialReviewHref(FLOW_URL, context({ meta: undefined }), ENV)
    ).toBe(FLOW_URL);
    expect(resolveEditorialReviewHref(FLOW_URL, context({ kind: 'inline' }), ENV)).toBe(FLOW_URL);
  });

  it('wraps an explicit article with a readable label and a valid server hash', () => {
    expect(resolveEditorialReviewHref(FLOW_URL, context(), ENV)).toBe(IV_URL);
  });

  it.each(['link', 'photo', 'note', 'video', 'profile', 'document', 'product'])(
    'keeps a %s Flow publication on its canonical URL',
    (meta) => {
      expect(resolveEditorialReviewHref(FLOW_URL, context({ meta }), ENV)).toBe(FLOW_URL);
    }
  );

  it('keeps an external URL as an ordinary safe link even with an article label', () => {
    const external = 'https://example.com/news';

    expect(resolveEditorialReviewHref(external, context({ label: 'Новость' }), ENV)).toBe(external);
    expect(
      renderInlineTelegramHtml(`[External](${external})`, {
        resolveHref: (url, entry) => resolveEditorialReviewHref(url, entry, ENV),
      })
    ).toBe('<a href="https://example.com/news">External</a>');
  });

  it('only builds Instant View for a supported canonical Flow page', () => {
    const journal = 'https://www.merkurov.love/journal/issue-1';
    const profile = 'https://www.merkurov.love/@pierrot';

    expect(resolveEditorialReviewHref(journal, context({ meta: 'article' }), ENV)).toBe(journal);
    expect(resolveEditorialReviewHref(profile, context({ meta: 'article' }), ENV)).toBe(profile);
  });

  it('falls back to the canonical URL when the hash is missing or invalid', () => {
    expect(resolveEditorialReviewHref(FLOW_URL, context(), {})).toBe(FLOW_URL);
    expect(
      resolveEditorialReviewHref(FLOW_URL, context(), {
        TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: 'not-a-hash',
      })
    ).toBe(FLOW_URL);
  });

  it('wraps only the article material in the server-delivered review message', () => {
    const draft = flowDraft();
    const serverParts = buildEditorialReviewMessages(draft, {
      resolveHref: (url, entry) => resolveEditorialReviewHref(url, entry, ENV),
    });
    const serverText = serverParts.join('\n').replace(/&amp;/g, '&');
    const adminHtml = renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft));

    expect(serverText).toContain(IV_URL);
    expect(serverText).toContain(FLOW_URL_TWO);
    expect(serverText).not.toContain(
      `https://t.me/iv?url=${encodeURIComponent(FLOW_URL_TWO)}`
    );
    expect(adminHtml).not.toContain('t.me/iv');
    expect(adminHtml).not.toContain(HASH);
    expect(adminHtml).toContain(FLOW_URL);
    expect(adminHtml).toContain(FLOW_URL_TWO);
  });

  it('keeps the hash out of typed content, the stored body and the admin preview', () => {
    const draft = flowDraft();
    const parsed = parseEditorialContent(draft.body, draft.format);
    const serialized = serializeEditorialContent(parsed);
    const preview = renderToStaticMarkup(<EditorialMessagePreview draft={draft} lang="ru" />);

    expect(JSON.stringify(parsed)).not.toContain(HASH);
    expect(serialized).not.toContain(HASH);
    expect(serialized).not.toContain('t.me/iv');
    expect(preview).not.toContain(HASH);
    expect(preview).not.toContain('t.me/iv');
  });

  it('does not log or hard-code the server-only hash', () => {
    const source = readFileSync(path.resolve(__dirname, '../reviewLinks.server.ts'), 'utf8');

    expect(source).not.toMatch(/console\./);
    expect(source).not.toContain(HASH);
    expect(source).toContain('buildTelegramInstantViewUrl');
  });

  it('keeps the client preview free of the Instant View resolver and env names', () => {
    const preview = readFileSync(
      path.resolve(
        __dirname,
        '../../../../../components/pierrot/workspace/EditorialMessagePreview.tsx'
      ),
      'utf8'
    );
    const presentation = readFileSync(path.resolve(__dirname, '../presentation.ts'), 'utf8');

    for (const source of [preview, presentation]) {
      expect(source).not.toContain('reviewLinks.server');
      expect(source).not.toContain('TELEGRAM_INSTANT_VIEW');
      expect(source).not.toContain('t.me/iv');
      expect(source).not.toContain(HASH);
    }
  });
});
