/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('@/lib/serverAuth', () => ({
  requireAdmin: jest.fn(async () => ({ id: 'owner-1' })),
}));

jest.mock('@/components/youtube/YouTubeProjectWorkspace', () => ({
  __esModule: true,
  default: ({ project, notice }: { project: string; notice?: string | null }) => (
    <div data-project={project} data-notice={notice || ''} />
  ),
}));

const { default: YouTubeManagementPage } = require('../page') as {
  default: (props: { searchParams?: Promise<Record<string, string>> }) => Promise<unknown>;
};

const PROJECT_SLUGS = ['art-engine', 'unframed', 'pierrot', 'heart-and-angel'];

const PROJECT_NAMES: Record<string, string> = {
  'art-engine': 'Art Engine',
  unframed: 'UNFRAMED',
  pierrot: 'Pierrot',
  'heart-and-angel': 'Heart &amp; Angel',
};

async function renderPage(searchParams: Record<string, string> = {}) {
  // Next.js 16 passes searchParams as a Promise. Passing a resolved object here
  // hid the synchronous-access regression, so the test must model the framework.
  return renderToStaticMarkup(
    (await YouTubeManagementPage({ searchParams: Promise.resolve(searchParams) })) as never
  );
}

describe('Dedicated YouTube project workspace route', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each(PROJECT_SLUGS)('selects the %s project for the workspace', async (slug) => {
    const html = await renderPage({ project: slug });

    expect(html).toContain(`data-project="${slug}"`);
    expect(html).toContain(`/admin/pierrot/youtube?project=${slug}`);
    // The heading must reflect the resolved query param, not the default.
    expect(html).toContain(`<h1 class="pw-page-title">${PROJECT_NAMES[slug]}</h1>`);
    expect(html).toContain(
      `<a aria-current="page" href="/admin/pierrot/youtube?project=${slug}">`
    );
  });

  it('does not mark the default project active while another project is selected', async () => {
    const html = await renderPage({ project: 'pierrot' });

    expect(html).not.toContain(
      '<a aria-current="page" href="/admin/pierrot/youtube?project=art-engine">'
    );
  });

  it('keeps every project in the workspace navigation', async () => {
    const html = await renderPage({ project: 'unframed' });

    for (const slug of PROJECT_SLUGS) {
      expect(html).toContain(`/admin/pierrot/youtube?project=${slug}`);
    }
  });

  it('falls back to the Art Engine workspace for an unknown slug', async () => {
    const html = await renderPage({ project: 'not-a-project' });

    expect(html).toContain('data-project="art-engine"');
  });

  it('returns YouTube management OAuth results to the YouTube workspace notice', async () => {
    const html = await renderPage({
      project: 'pierrot',
      youtube_management: 'success',
      yt_channel: 'Pierrot channel',
    });

    expect(html).toContain('data-project="pierrot"');
    expect(html).toContain('Управление YouTube подключено');
    expect(html).toContain('Pierrot channel');
  });

  it('turns a connect preflight failure into a human-readable notice with the safe reason', async () => {
    const html = await renderPage({
      project: 'art-engine',
      youtube_channels: 'error',
      reason: 'redirect_uri_mismatch',
    });

    expect(html).toContain('data-project="art-engine"');
    expect(html).toContain('Redirect URI не зарегистрирован');
    expect(html).toContain('код: redirect_uri_mismatch');
  });

  it('explains a missing multi-channel migration on the same project page', async () => {
    const html = await renderPage({
      project: 'unframed',
      youtube_channels: 'error',
      reason: 'migration_required',
      missing: 'youtube_channels',
    });

    expect(html).toContain('data-project="unframed"');
    expect(html).toContain('миграция multi-channel YouTube не применена');
    expect(html).toContain('youtube_channels');
  });
});
