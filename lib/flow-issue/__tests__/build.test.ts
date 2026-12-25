/**
 * @jest-environment node
 */

import { ANALYSIS_VERSION, buildAnalysisInput, contentHash } from '../analysis';
import { buildIssuePayload, calculateMetrics } from '../build';
import { renderIssue } from '../render';
import { buildIssueTitle } from '../title';
import type { FlowItem, IssueAI, IssuePayload } from '../types';

function item(overrides: Partial<FlowItem> = {}): FlowItem {
  return {
    id: 'item-1',
    type: 'note',
    status: 'published',
    visibility: 'public',
    lang: 'en',
    slug: 'item-1',
    title: 'A note',
    body_md:
      'A concrete note with a specific observation, a number such as 42, and enough detail to be useful to a reader.',
    source_url: null,
    ai_allowed: true,
    metadata: {},
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    published_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function analysis(overrides: Partial<IssueAI> = {}): IssueAI {
  return {
    lang: 'en',
    kind: 'world',
    model: 'test-model',
    at: '2026-10-02T00:00:00.000Z',
    schemaVersion: ANALYSIS_VERSION,
    topic: 'technology',
    subtopic: '',
    summary: 'A summary.',
    thesis: 'A thesis.',
    editorialValue: 4,
    originality: 4,
    specificity: 4,
    readerValue: 4,
    contextRequired: '',
    confidence: 0.85,
    role: 'supporting',
    rationale: 'Test analysis.',
    ...overrides,
  };
}

function withAnalysis(source: FlowItem, overrides: Partial<IssueAI> = {}): FlowItem {
  const cached = {
    ...analysis(overrides),
    contentHash: contentHash(buildAnalysisInput(source)),
  };

  return {
    ...source,
    metadata: {
      ...(source.metadata || {}),
      issue_ai: cached,
    },
  };
}

function query(result: { data: unknown; error: null }) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    gte: () => chain,
    lte: () => chain,
    in: () => chain,
    order: () => chain,
    maybeSingle: async () => result,
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };

  return chain;
}

function fakeSupabase(items: FlowItem[]) {
  return {
    from(table: string) {
      if (table === 'flow_issue_template_versions') {
        return query({ data: null, error: null });
      }

      return query({ data: items, error: null });
    },
  };
}

const start = new Date('2026-09-01T00:00:00.000Z');
const end = new Date('2026-10-28T00:00:00.000Z');

function payloadIds(payload: IssuePayload): string[] {
  return [
    payload.lead?.id,
    ...payload.latest.map((entry) => entry.id),
    ...payload.links.map((entry) => entry.id),
    ...payload.videos.map((entry) => entry.id),
    ...payload.photos.map((entry) => entry.id),
  ].filter((id): id is string => Boolean(id));
}

describe('buildIssuePayload', () => {
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeAll(() => {
    // No network calls: cached analyses cover every item in these tests.
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
  });

  it('builds Russian and English issues from the same source records', async () => {
    const items = [
      withAnalysis(
        item({
          id: 'older-strong',
          title: 'An older strong argument',
          published_at: '2026-09-20T10:00:00.000Z',
        }),
        {
          editorialValue: 5,
          originality: 5,
          specificity: 5,
          readerValue: 5,
          role: 'lead',
          confidence: 0.9,
        }
      ),
      withAnalysis(
        item({
          id: 'newer-supporting',
          title: 'A newer supporting note',
          published_at: '2026-10-20T10:00:00.000Z',
        }),
        {
          editorialValue: 4,
          originality: 3,
          specificity: 4,
          readerValue: 4,
          confidence: 0.85,
        }
      ),
    ];

    const supabase = fakeSupabase(items);
    const ru = await buildIssuePayload(supabase as any, 'ru', start, end);
    const en = await buildIssuePayload(supabase as any, 'en', start, end);

    expect(payloadIds(ru)).toEqual(payloadIds(en));
    expect(ru.lead?.id).toBe('older-strong');
    expect(en.lead?.id).toBe('older-strong');

    // The issue feed contains every material in the period, not only the
    // editorially selected sections.
    expect(ru.items.map((entry) => entry.id).sort()).toEqual(['newer-supporting', 'older-strong']);
    expect(en.items).toHaveLength(2);

    expect(buildIssueTitle(ru)).toBe('An older strong argument | Поток - 28 октября 2026 г.');
    expect(buildIssueTitle(en)).toBe('An older strong argument | Flow - 28 October 2026');
    expect(ru.summary.length).toBeGreaterThan(0);
    expect(ru.pierrotIntro.length).toBeGreaterThanOrEqual(2);

    // Without a lead, the headline falls back to the best selected category
    // entry, not to the raw source snapshot.
    const withoutLead = { ...ru, lead: null };
    const fallbackTitle = buildIssueTitle(withoutLead);
    expect(fallbackTitle).toContain(ru.items[0].title);
    expect(fallbackTitle).toContain('| Поток - ');
    expect(fallbackTitle).not.toContain('«');
  });

  it('keeps the full published count separate from the editorial selection', async () => {
    const items = [
      withAnalysis(
        item({
          id: 'lead-item',
          title: 'The lead material',
          published_at: '2026-10-20T10:00:00.000Z',
        }),
        {
          role: 'lead',
          editorialValue: 5,
          originality: 5,
          specificity: 5,
          readerValue: 5,
          confidence: 0.9,
        }
      ),
      withAnalysis(
        item({
          id: 'supporting-item',
          title: 'A supporting material',
          published_at: '2026-10-19T10:00:00.000Z',
        }),
        {
          role: 'supporting',
          editorialValue: 4,
          originality: 4,
          specificity: 4,
          readerValue: 4,
        }
      ),
      withAnalysis(
        item({
          id: 'omitted-item',
          title: 'An omitted material',
          published_at: '2026-10-18T10:00:00.000Z',
        }),
        { role: 'omit' }
      ),
    ];

    const payload = await buildIssuePayload(fakeSupabase(items) as any, 'ru', start, end);

    expect(payload.items).toHaveLength(3);
    expect(payload.stats.published).toBe(3);

    const selected = [
      payload.lead?.id,
      ...payload.latest.map((entry) => entry.id),
      ...payload.links.map((entry) => entry.id),
      ...payload.videos.map((entry) => entry.id),
      ...payload.photos.map((entry) => entry.id),
    ].filter(Boolean);

    expect(selected.length).toBeLessThan(3);
    expect(selected).not.toContain('omitted-item');
  });

  it('still generates a payload when AI is unavailable', async () => {
    const items = [
      item({
        id: 'heuristic-note',
        title: 'A long note',
        body_md: Array.from({ length: 80 }, (_, index) => `word${index}`).join(' '),
      }),
    ];

    const payload = await buildIssuePayload(fakeSupabase(items) as any, 'ru', start, end);

    expect(payload.schemaVersion).toBe(2);
    expect(Array.isArray(payload.latest)).toBe(true);
    // Regression: a heuristic-only run used to leave the issue empty.
    expect(payload.latest.map((entry) => entry.id)).toContain('heuristic-note');
    expect(payload.analysis).toEqual({
      model: 0,
      heuristic: 1,
    });

    const rendered = renderIssue(payload, {
      title: 'Fallback issue',
      slug: 'fallback-issue',
      number: 1,
    });

    expect(rendered.htmlWeb).toContain('A long note');
    expect(rendered.textEmail).toContain('A long note');
  });

  it('uses composer link_previews for issue cards and the source index', async () => {
    const link = withAnalysis(
      item({
        id: 'link-preview',
        type: 'link',
        title: 'Why archives matter',
        body_md: '',
        source_url: 'https://example.com/archives',
        metadata: {
          link_previews: [
            {
              url: 'https://example.com/archives',
              title: 'Why archives matter',
              description: 'A detailed argument about public memory.',
              site_name: 'Example Journal',
              image: 'https://example.com/cover.jpg',
            },
          ],
        },
      }),
      {
        role: 'link',
        editorialValue: 4,
        originality: 3,
        specificity: 4,
        readerValue: 4,
        confidence: 0.85,
      }
    );

    const payload = await buildIssuePayload(fakeSupabase([link]) as any, 'ru', start, end);

    expect(payload.links).toHaveLength(1);
    expect(payload.links[0].description).toContain('public memory');
    expect(payload.links[0].siteName).toBe('Example Journal');
    expect(payload.links[0].image).toBe('https://example.com/cover.jpg');
    expect(payload.sourceIndex).toEqual([
      expect.objectContaining({
        id: 'link-preview',
        source: 'Example Journal',
        title: 'Why archives matter',
        url: 'https://example.com/archives',
      }),
    ]);
  });

  it('includes every published video, including ones without a usable analysis', async () => {
    const videos = Array.from({ length: 6 }, (_, index) =>
      withAnalysis(
        item({
          id: `video-${index}`,
          type: 'video',
          title: `Published video ${index}`,
          body_md: '',
          metadata: {
            youtube: {
              video_id: `video-id-${index}`,
              title: `Published video ${index}`,
              thumbnail_url: `https://i.ytimg.com/vi/video-id-${index}/hqdefault.jpg`,
            },
          },
        }),
        {
          role: 'omit',
          editorialValue: 0,
          originality: 0,
          specificity: 0,
          readerValue: 0,
          confidence: 0.1,
        }
      )
    );

    const payload = await buildIssuePayload(fakeSupabase(videos) as any, 'ru', start, end);

    expect(payload.videos.map((entry) => entry.id).sort()).toEqual(
      videos.map((entry) => entry.id).sort()
    );
    expect(payload.videos.every((entry) => entry.videoId)).toBe(true);
    expect(payload.videos.every((entry) => entry.image)).toBe(true);
  });

  it('selects only the photos declared for the EN or RU issue language', async () => {
    const photoAnalysis = {
      role: 'visual' as const,
      editorialValue: 5,
      originality: 5,
      specificity: 5,
      readerValue: 5,
      confidence: 0.95,
    };

    const items = [
      withAnalysis(
        item({
          id: 'photo-en',
          type: 'photo',
          lang: 'en',
          title: 'English frame',
          body_md: '',
          metadata: {
            public_url: 'https://cdn.example.com/en-photo.jpg',
            alt: 'English frame',
          },
          published_at: '2026-10-20T10:00:00.000Z',
        }),
        photoAnalysis
      ),
      withAnalysis(
        item({
          id: 'photo-ru',
          type: 'photo',
          lang: 'ru',
          title: 'Русский кадр',
          body_md: '',
          metadata: {
            public_url: 'https://cdn.example.com/ru-photo.jpg',
            alt: 'Русский кадр',
          },
          published_at: '2026-10-19T10:00:00.000Z',
        }),
        photoAnalysis
      ),
      withAnalysis(
        item({
          id: 'note-en',
          lang: 'en',
          title: 'English note',
          published_at: '2026-10-18T10:00:00.000Z',
        }),
        { role: 'supporting' }
      ),
      withAnalysis(
        item({
          id: 'note-ru',
          lang: 'ru',
          title: 'Русская заметка',
          published_at: '2026-10-17T10:00:00.000Z',
        }),
        { role: 'supporting' }
      ),
    ];

    const supabase = fakeSupabase(items);
    const en = await buildIssuePayload(supabase as any, 'en', start, end);
    const ru = await buildIssuePayload(supabase as any, 'ru', start, end);
    const selectedPhotoIds = (payload: IssuePayload) => [
      payload.lead?.type === 'photo' ? payload.lead.id : null,
      ...payload.photos.map((entry) => entry.id),
    ].filter((id): id is string => Boolean(id));

    expect(selectedPhotoIds(en)).toContain('photo-en');
    expect(selectedPhotoIds(en)).not.toContain('photo-ru');
    expect(en.items.map((entry) => entry.id)).toContain('photo-en');
    expect(en.items.map((entry) => entry.id)).not.toContain('photo-ru');

    expect(selectedPhotoIds(ru)).toContain('photo-ru');
    expect(selectedPhotoIds(ru)).not.toContain('photo-en');
    expect(ru.items.map((entry) => entry.id)).toContain('photo-ru');
    expect(ru.items.map((entry) => entry.id)).not.toContain('photo-en');

    // Non-photo material keeps its existing canonical behaviour: both notes
    // remain visible to both editions for the translation pipeline.
    expect(en.items.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['note-en', 'note-ru'])
    );
    expect(ru.items.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['note-en', 'note-ru'])
    );
  });

  it('keeps legacy photos without an explicit EN/RU language in both editions', async () => {
    const items = [
      withAnalysis(
        item({
          id: 'photo-legacy',
          type: 'photo',
          lang: null,
          title: 'Legacy frame',
          body_md: '',
          metadata: {
            public_url: 'https://cdn.example.com/legacy-photo.jpg',
            alt: 'Legacy frame',
          },
        }),
        { role: 'visual' }
      ),
    ];

    const supabase = fakeSupabase(items);
    const en = await buildIssuePayload(supabase as any, 'en', start, end);
    const ru = await buildIssuePayload(supabase as any, 'ru', start, end);

    expect(en.items.map((entry) => entry.id)).toContain('photo-legacy');
    expect(ru.items.map((entry) => entry.id)).toContain('photo-legacy');
  });

  it('keeps old payloads rendering through the existing HTML/email contract', async () => {
    const items = [
      withAnalysis(
        item({
          id: 'render-note',
          title: 'Render me',
          body_md: 'A body that should appear in both web and email output.',
        }),
        { role: 'lead' }
      ),
    ];

    const payload = await buildIssuePayload(fakeSupabase(items) as any, 'ru', start, end);
    const rendered = renderIssue(payload, {
      title: 'Test issue',
      slug: 'test-issue',
      number: 1,
    });

    expect(rendered.htmlWeb).toContain('<!doctype html>');
    expect(rendered.htmlWeb).toContain('Render me');
    // New payloads render the curated Journal: no internal metrics.
    expect(rendered.htmlWeb).toContain('data-journal-cover');
    expect(rendered.htmlWeb).not.toContain('Дней работы потока');
    expect(rendered.htmlEmail).toContain('Render me');
    expect(rendered.textEmail).toContain('Render me');
    expect(rendered.textEmail).toContain('Оффер недели');

    // Legacy payloads without the journal layer keep the old contract.
    const legacy = { ...payload, journal: undefined };
    const legacyRendered = renderIssue(legacy, {
      title: 'Test issue',
      slug: 'test-issue',
      number: 1,
    });
    expect(legacyRendered.htmlWeb).toContain('Опубликовано');
    expect(legacyRendered.htmlWeb).toContain('Дней работы потока');
  });
});

describe('calculateMetrics', () => {
  it('counts published records only and leaves drafts at zero', () => {
    const published = [item({ id: 'one' }), item({ id: 'two' })];
    const stats = calculateMetrics(published, start, end);

    expect(stats.published).toBe(2);
    expect(stats.total).toBe(2);
    expect(stats.drafts).toBe(0);
  });
});
