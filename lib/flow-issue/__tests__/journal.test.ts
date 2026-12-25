import { defaultJournalMeta, selectJournalEntryIds, withJournalUtm } from '../journal';
import { renderIssue } from '../render';
import { applyIssueEdits } from '../edit';
import type { IssueEntry, IssuePayload } from '../types';
import { DEFAULT_ISSUE_TEMPLATE } from '../template';

function entry(id: string, type: string, extra: Partial<IssueEntry> = {}): IssueEntry {
  return {
    id,
    type,
    title: `Title ${id}`,
    body: 'Body '.repeat(30),
    url: `https://www.merkurov.love/flow/${id}`,
    publishedAt: '2026-12-24T10:00:00.000Z',
    createdAt: '2026-12-24T10:00:00.000Z',
    metadata: type === 'photo' ? { public_url: 'https://example.com/p.jpg' } : {},
    lang: 'ru',
    kind: 'other',
    own: true,
    image: type === 'photo' ? 'https://example.com/p.jpg' : undefined,
    ...extra,
  };
}

function payload(): IssuePayload {
  const items = [
    entry('lead', 'note'),
    entry('a1', 'article'),
    entry('l1', 'link'),
    entry('v1', 'video'),
    entry('p1', 'photo'),
    entry('n1', 'note'),
    entry('n2', 'note'),
    entry('n3', 'note'),
    entry('n4', 'note'),
    entry('x1', 'note'),
    entry('x2', 'photo'),
    entry('x3', 'link'),
  ];
  const base = {
    schemaVersion: 2 as const,
    lang: 'ru' as const,
    period: { start: '2026-12-19T00:00:00.000Z', end: '2026-12-25T00:00:00.000Z', timezone: 'UTC' as const },
    stats: {
      total: 12, published: 12, drafts: 0, days: 7, medianDelaySeconds: null,
      byType: {}, byKind: { about_flow: 0, world: 0, other: 12 }, own: 12, external: 0,
      byUtcHour: [], perDay: [], delays: [],
      quality: { langFieldMismatch: 0, photoAltEqualsFilename: 0, emptyDrafts: 0 },
    },
    items,
    summary: 'Своими руками',
    pierrotIntro: ['Колонка.'],
    lead: items[0],
    latest: items.slice(5, 9),
    links: [items[2] as any],
    videos: [items[3] as any],
    photos: [items[4] as any],
    sourceIndex: [],
    templateVersion: 1,
    template: DEFAULT_ISSUE_TEMPLATE,
    design: { template: 'classic' as const, tokens: { accent: '#7A2233', paper: '#FAF8F5', ink: '#1C1A1B' } },
  } satisfies IssuePayload;
  return { ...base, journal: defaultJournalMeta(base) };
}

describe('journal curation', () => {
  it('selects 7–9 with format diversity', () => {
    const p = payload();
    const ids = selectJournalEntryIds(p.items!, 'lead');
    expect(ids.length).toBeGreaterThanOrEqual(7);
    expect(ids.length).toBeLessThanOrEqual(9);
    expect(ids[0]).toBe('lead');
    expect(ids).toContain('p1');
    expect(ids).toContain('v1');
  });

  it('renders curated web/email/text without internal metrics', () => {
    const p = payload();
    const rendered = renderIssue(p, { title: 'Своими руками', slug: 'ru-issue-33', number: 33 });
    expect(rendered.htmlWeb).toContain('data-journal-cover');
    expect(rendered.htmlWeb).toContain('Ещё во Flow');
    expect(rendered.htmlWeb).not.toContain('Главные цифры');
    expect(rendered.htmlEmail).toContain(p.journal!.preheader);
    expect(rendered.htmlEmail).toContain('utm_campaign=journal-33');
    expect(rendered.htmlEmail).not.toContain('Главные цифры');
    expect(rendered.textEmail).toContain('Оффер недели');
    expect(rendered.textEmail).toContain('Пьеро:');
  });

  it('applies admin journal edits and rejects foreign ids', () => {
    const p = payload();
    const edited = applyIssueEdits(p, {
      journal: { theme: 'Новая тема', subject: 'Новая тема', selectedIds: p.journal!.selectedIds.slice(0, 7), offer: 'kitchen' },
    });
    expect(edited.journal?.theme).toBe('Новая тема');
    expect(edited.journal?.offer).toBe('kitchen');
    expect(edited.journal?.selectedIds).toHaveLength(7);
    expect(() =>
      applyIssueEdits(p, { journal: { selectedIds: ['foreign'] } })
    ).toThrow();
  });

  it('tags only own links with UTM', () => {
    expect(withJournalUtm('https://www.merkurov.love/temple', 'journal-33')).toContain('utm_source=newsletter');
    expect(withJournalUtm('https://example.com/x', 'journal-33')).toBe('https://example.com/x');
  });
});
