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
import { FLOW_ONE, FLOW_TWO, draftFor } from '../testing/fixtures';

const HASH = 'a1b2c3d4e5f607';
const ENV = { TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: HASH };
const FLOW_URL = 'https://www.merkurov.love/flow/doroga-k-hramu';
const FLOW_URL_TWO = 'https://www.merkurov.love/flow/foto-iz-masterskoy';
const IV_URL = `https://t.me/iv?url=${encodeURIComponent(FLOW_URL)}&rhash=${HASH}`;
const IV_URL_TWO = `https://t.me/iv?url=${encodeURIComponent(FLOW_URL_TWO)}&rhash=${HASH}`;

function flowDraft() {
  return draftFor('flow_selection', [FLOW_ONE, FLOW_TWO]);
}

describe('Flow Instant View links', () => {
  it('wraps a canonical public Flow URL when a server hash is configured', () => {
    expect(resolveEditorialReviewHref(FLOW_URL, undefined, ENV)).toBe(IV_URL);
  });

  it('keeps an external URL as an ordinary safe link', () => {
    expect(resolveEditorialReviewHref('https://example.com/news', undefined, ENV)).toBe(
      'https://example.com/news'
    );
    expect(
      renderInlineTelegramHtml('[External](https://example.com/news)', {
        resolveHref: (url, context) => resolveEditorialReviewHref(url, context, ENV),
      })
    ).toBe('<a href="https://example.com/news">External</a>');
  });

  it('does not wrap Journal or other non-Flow canonical URLs', () => {
    const journal = 'https://www.merkurov.love/journal/issue-1';

    expect(resolveEditorialReviewHref(journal, undefined, ENV)).toBe(journal);
  });

  it('falls back to the canonical URL when the hash is missing or invalid', () => {
    expect(resolveEditorialReviewHref(FLOW_URL, undefined, {})).toBe(FLOW_URL);
    expect(
      resolveEditorialReviewHref(FLOW_URL, undefined, {
        TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: 'not-a-hash',
      })
    ).toBe(FLOW_URL);
  });

  it('puts the IV wrapper only in the server-delivered review message', () => {
    const draft = flowDraft();
    const serverParts = buildEditorialReviewMessages(draft, {
      resolveHref: (url, context) => resolveEditorialReviewHref(url, context, ENV),
    });
    const serverText = serverParts.join('\n').replace(/&amp;/g, '&');
    const adminHtml = renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft));

    expect(serverText).toContain(IV_URL);
    expect(serverText).toContain(IV_URL_TWO);
    expect(adminHtml).not.toContain('t.me/iv');
    expect(adminHtml).not.toContain(HASH);
    expect(adminHtml).toContain('https://www.merkurov.love/flow/doroga-k-hramu');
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
