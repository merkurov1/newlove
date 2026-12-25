import type { IssueEntry, IssueLang, IssuePayload } from './types';

export type JournalOfferKey = 'temple' | 'card' | 'kitchen' | 'bar';

export type JournalIssueMeta = {
  version: 1;
  theme: string;
  column: string[];
  subject: string;
  preheader: string;
  offer: JournalOfferKey;
  selectedIds: string[];
  coverId: string | null;
  pierrotLine: string;
};

export const JOURNAL_OFFER_KEYS: JournalOfferKey[] = ['temple', 'card', 'kitchen', 'bar'];

export const JOURNAL_OFFERS: Record<
  JournalOfferKey,
  Record<IssueLang, { title: string; body: string; cta: string; href: string }>
> = {
  temple: {
    ru: {
      title: 'Оставить свет кому-то',
      body: 'Digital Temple: короткий ритуал и Vigil, который светится от людей.',
      cta: 'Войти в Храм',
      href: 'https://www.merkurov.love/temple',
    },
    en: {
      title: 'Leave a light for someone',
      body: 'The Digital Temple: a short ritual and a Vigil kept by people.',
      cta: 'Enter the Temple',
      href: 'https://www.merkurov.love/temple',
    },
  },
  card: {
    ru: {
      title: 'Открытка Heart & Angel',
      body: 'Настоящая открытка, которую можно отправить человеку. £29 с доставкой.',
      cta: 'Заказать открытку',
      href: 'https://www.merkurov.love/heartandangel/card',
    },
    en: {
      title: 'A Heart & Angel postcard',
      body: 'A real postcard to send to a real person. £29, postage included.',
      cta: 'Order the postcard',
      href: 'https://www.merkurov.love/heartandangel/card',
    },
  },
  kitchen: {
    ru: {
      title: 'Merkurov’s Kitchen',
      body: 'Антон и Пьеро готовят. Первый сезон скоро, список уже открыт.',
      cta: 'Занять место',
      href: 'https://www.merkurov.love/ru/kitchen',
    },
    en: {
      title: 'Merkurov’s Kitchen',
      body: 'Anton and Pierrot cook. The first season is coming; the list is open.',
      cta: 'Join the list',
      href: 'https://www.merkurov.love/kitchen',
    },
  },
  bar: {
    ru: {
      title: 'Бар, где всегда ночь',
      body: 'Pierrot’s Bar: 15 мест, YouTube выбран за вас, можно молчать рядом.',
      cta: 'Зайти в бар',
      href: 'https://www.merkurov.love/talks',
    },
    en: {
      title: 'The bar where it is always night',
      body: 'Pierrot’s Bar: 15 seats, YouTube chosen for you, silence allowed.',
      cta: 'Enter the bar',
      href: 'https://www.merkurov.love/talks',
    },
  },
};

const clean = (value: unknown, max = 500): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function isJournalOfferKey(value: unknown): value is JournalOfferKey {
  return JOURNAL_OFFER_KEYS.includes(value as JournalOfferKey);
}

/** One offer per issue, rotating weekly so the same block never repeats back to back. */
export function journalOfferForDate(date: Date): JournalOfferKey {
  const week = Math.floor(date.getTime() / (7 * 24 * 60 * 60 * 1000));
  return JOURNAL_OFFER_KEYS[Math.abs(week) % JOURNAL_OFFER_KEYS.length];
}

function entryScore(entry: IssueEntry, leadId: string): number {
  let score = 0;
  if (entry.id === leadId) score += 100;
  if (entry.own) score += 12;
  if (entry.image || entry.metadata?.public_url || entry.metadata?.image) score += 8;
  const body = String(entry.body || '').trim();
  if (body.length >= 280) score += 10;
  else if (body.length >= 80) score += 6;
  else if (body.length > 0) score += 2;
  if (entry.title?.trim()) score += 4;
  if (entry.type === 'article') score += 6;
  if (entry.type === 'video') score += 4;
  if (entry.type === 'photo') score += 3;
  return score;
}

/**
 * Default editorial selection: 7–9 materials when the week has them, with
 * format diversity (a frame and a video are kept when they exist). The rest
 * stays reachable as “more in Flow”; nothing is deleted from the snapshot.
 */
export function selectJournalEntryIds(
  entries: IssueEntry[],
  leadId = '',
  limit = 9
): string[] {
  const unique = [...new Map(entries.filter((e) => e?.id).map((e) => [e.id, e])).values()];
  const ranked = [...unique].sort(
    (a, b) =>
      entryScore(b, leadId) - entryScore(a, leadId) ||
      String(b.publishedAt).localeCompare(String(a.publishedAt))
  );
  const target = Math.min(limit, unique.length);
  const selected: IssueEntry[] = [];
  const take = (entry: IssueEntry | undefined) => {
    if (entry && selected.length < target && !selected.some((s) => s.id === entry.id)) {
      selected.push(entry);
    }
  };

  take(ranked.find((e) => e.id === leadId) || ranked[0]);
  // Keep one of each format in the issue when the week produced it.
  for (const type of ['photo', 'video', 'link', 'article', 'note']) {
    take(ranked.find((e) => e.type === type));
  }
  for (const entry of ranked) {
    if (selected.length >= target) break;
    take(entry);
  }
  // If the week is rich, never publish a thin selection below seven.
  return selected.map((e) => e.id);
}

export function defaultJournalMeta(payload: IssuePayload): JournalIssueMeta {
  const entries = payload.items?.length
    ? payload.items
    : [
        ...(payload.lead ? [payload.lead] : []),
        ...payload.latest,
        ...payload.links,
        ...payload.videos,
        ...payload.photos,
      ];
  const selectedIds = selectJournalEntryIds(entries, payload.lead?.id || '');
  const theme =
    clean(payload.editorialComposition?.concept?.title, 160) ||
    clean(payload.summary, 160) ||
    clean(payload.lead?.title, 160) ||
    (payload.lang === 'ru' ? 'Неделя в потоке' : 'The week in Flow');
  const cover =
    entries.find((e) => selectedIds.includes(e.id) && e.type === 'photo') ||
    entries.find((e) => selectedIds.includes(e.id) && (e.image || e.metadata?.image));
  const column = (payload.editorialComposition?.column || payload.pierrotIntro || [])
    .map((p) => clean(p, 2000))
    .filter(Boolean)
    .slice(0, 4);

  return {
    version: 1,
    theme,
    column,
    subject: theme,
    preheader:
      clean(payload.summary, 180) ||
      (payload.lang === 'ru'
        ? 'И ещё несколько вещей недели.'
        : 'And a few more things from the week.'),
    offer: journalOfferForDate(new Date(payload.period.end)),
    selectedIds,
    coverId: cover?.id || null,
    pierrotLine:
      payload.lang === 'ru'
        ? 'Пьеро: я всё прочитал. Остальное — во Flow.'
        : 'Pierrot: I read it all. The rest is in Flow.',
  };
}

export function readJournalMeta(payload: IssuePayload): JournalIssueMeta | null {
  const raw = (payload as IssuePayload & { journal?: unknown }).journal;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const meta = raw as Partial<JournalIssueMeta>;
  if (!Array.isArray(meta.selectedIds)) return null;
  const fallback = defaultJournalMeta(payload);
  return {
    version: 1,
    theme: clean(meta.theme, 160) || fallback.theme,
    column: Array.isArray(meta.column)
      ? meta.column.map((p) => clean(p, 2000)).filter(Boolean).slice(0, 4)
      : fallback.column,
    subject: clean(meta.subject, 160) || fallback.subject,
    preheader: clean(meta.preheader, 180) || fallback.preheader,
    offer: isJournalOfferKey(meta.offer) ? meta.offer : fallback.offer,
    selectedIds: [...new Set(meta.selectedIds.map(String))].slice(0, 9),
    coverId: typeof meta.coverId === 'string' ? meta.coverId : fallback.coverId,
    pierrotLine: clean(meta.pierrotLine, 240) || fallback.pierrotLine,
  };
}

export type JournalSectionKey = 'main' | 'read' | 'watch' | 'frame';

export function journalSectionOf(entry: IssueEntry, mainId: string): JournalSectionKey {
  if (entry.id === mainId) return 'main';
  if (entry.type === 'video') return 'watch';
  if (entry.type === 'photo') return 'frame';
  return 'read';
}

export function curatedJournalEntries(
  payload: IssuePayload,
  meta: JournalIssueMeta
): { selected: IssueEntry[]; more: IssueEntry[]; cover: IssueEntry | null } {
  const all = new Map<string, IssueEntry>();
  const add = (entry: IssueEntry | null | undefined) => {
    if (entry?.id && !all.has(entry.id)) all.set(entry.id, entry);
  };
  (payload.items || []).forEach(add);
  add(payload.lead);
  payload.latest.forEach(add);
  payload.links.forEach(add);
  payload.videos.forEach(add);
  payload.photos.forEach(add);

  const selected = meta.selectedIds
    .map((id) => all.get(id))
    .filter((entry): entry is IssueEntry => Boolean(entry));
  const selectedSet = new Set(selected.map((e) => e.id));
  const more = [...all.values()].filter((e) => !selectedSet.has(e.id));
  const cover =
    (meta.coverId ? all.get(meta.coverId) : undefined) ||
    selected.find((e) => e.type === 'photo') ||
    selected.find((e) => e.image || e.metadata?.image || e.metadata?.public_url) ||
    null;
  return { selected, more, cover };
}

/** Tag own-site links in the email so clicks are attributable per issue. */
export function withJournalUtm(url: string, campaign: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'merkurov.love' && !parsed.hostname.endsWith('.merkurov.love')) {
      return url;
    }
    if (!parsed.searchParams.has('utm_source')) {
      parsed.searchParams.set('utm_source', 'newsletter');
      parsed.searchParams.set('utm_medium', 'email');
      parsed.searchParams.set('utm_campaign', campaign);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export function journalCampaign(number: number | null | undefined, slug: string): string {
  return number != null ? `journal-${number}` : `journal-${slug}`.slice(0, 60);
}
