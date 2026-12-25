import { buildSourceIndex } from './metadata';
import type { IssueEntry, IssuePayload } from './types';
import { defaultJournalMeta, isJournalOfferKey, type JournalIssueMeta } from './journal';

export type EditableIssueEntry = {
  id: string;
  title?: string;
  body?: string;
  description?: string;
  alt?: string;
  caption?: string;
};

export type EditableIssueSections = {
  /** `null` removes the lead; `undefined` leaves it unchanged. */
  lead?: EditableIssueEntry | null;
  latest?: EditableIssueEntry[];
  links?: EditableIssueEntry[];
  videos?: EditableIssueEntry[];
  photos?: EditableIssueEntry[];
  /** Short header summary. */
  summary?: string;
  /** Pierrot's author column, two or three paragraphs. */
  pierrotIntro?: string[];
  journal?: Partial<JournalIssueMeta>;
};

const LIMITS = {
  title: 500,
  body: 20_000,
  description: 2_000,
  alt: 500,
  caption: 2_000,
} as const;

type EditableField = keyof typeof LIMITS;

function mergeEntry<T extends IssueEntry>(
  original: T,
  edited: EditableIssueEntry,
  fields: EditableField[]
): T {
  let next: T = original;

  for (const field of fields) {
    const value = edited[field];

    if (value === undefined) continue;

    if (typeof value !== 'string') {
      throw new Error(`${field} must be a string.`);
    }

    next = {
      ...next,
      [field]: value.trim().slice(0, LIMITS[field]),
    };
  }

  return next;
}

function applyArraySection<T extends IssueEntry>(
  original: T[],
  edited: EditableIssueEntry[] | undefined,
  fields: EditableField[],
  label: string
): T[] {
  if (edited === undefined) return original;

  if (!Array.isArray(edited)) {
    throw new Error(`${label} must be an array.`);
  }

  const byId = new Map(original.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of edited) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) {
      throw new Error(`${label} contains an entry without a valid id.`);
    }

    if (seen.has(item.id)) {
      throw new Error(`${label} contains a duplicate entry.`);
    }
    seen.add(item.id);

    const existing = byId.get(item.id);

    if (!existing) {
      throw new Error(`${label} entry ${item.id} is not part of this issue.`);
    }

    result.push(mergeEntry(existing, item, fields));
  }

  return result;
}

/**
 * Apply manual edits to an issue payload without replacing source identity.
 *
 * The client may edit copy, reorder entries, or remove entries. It may not
 * add records, change IDs, or alter source URLs. The original Flow items are
 * never touched; only the issue snapshot changes.
 */
export function applyIssueEdits(
  payload: IssuePayload,
  sections: EditableIssueSections
): IssuePayload {
  if (
    !Array.isArray(payload.latest) ||
    !Array.isArray(payload.links) ||
    !Array.isArray(payload.videos) ||
    !Array.isArray(payload.photos)
  ) {
    throw new Error('Invalid issue payload.');
  }

  let lead = payload.lead;

  if (sections.lead === null) {
    lead = null;
  } else if (sections.lead !== undefined) {
    if (!lead) {
      throw new Error('This issue has no lead to edit.');
    }

    if (sections.lead.id !== lead.id) {
      throw new Error('The lead id does not match this issue.');
    }

    lead = mergeEntry(lead, sections.lead, ['title', 'body']);
  }

  const latest = applyArraySection(payload.latest, sections.latest, ['title', 'body'], 'latest');

  const links = applyArraySection(
    payload.links,
    sections.links,
    ['title', 'body', 'description'],
    'links'
  );

  const videos = applyArraySection(payload.videos, sections.videos, ['title', 'body'], 'videos');

  const photos = applyArraySection(
    payload.photos,
    sections.photos,
    ['title', 'body', 'alt', 'caption'],
    'photos'
  );

  let summary = payload.summary;

  if (sections.summary !== undefined) {
    if (typeof sections.summary !== 'string') {
      throw new Error('summary must be a string.');
    }

    summary = sections.summary.trim().slice(0, 240);
  }

  let pierrotIntro = payload.pierrotIntro;

  if (sections.pierrotIntro !== undefined) {
    if (!Array.isArray(sections.pierrotIntro)) {
      throw new Error('pierrotIntro must be an array.');
    }

    const paragraphs = sections.pierrotIntro
      .map((paragraph) => {
        if (typeof paragraph !== 'string') {
          throw new Error('pierrotIntro paragraphs must be strings.');
        }

        return paragraph.trim().slice(0, 1_500);
      })
      .filter(Boolean);

    if (paragraphs.length > 3) {
      throw new Error('pierrotIntro accepts at most three paragraphs.');
    }

    pierrotIntro = paragraphs;
  }

  let journal = payload.journal;
  if (sections.journal !== undefined) {
    if (!sections.journal || typeof sections.journal !== 'object' || Array.isArray(sections.journal)) {
      throw new Error('journal must be an object.');
    }
    const base = journal || defaultJournalMeta(payload);
    const input = sections.journal;
    const knownIds = new Set(
      [
        ...(payload.items || []),
        ...(payload.lead ? [payload.lead] : []),
        ...payload.latest,
        ...payload.links,
        ...payload.videos,
        ...payload.photos,
      ].map((entry) => entry.id)
    );
    let selectedIds = base.selectedIds;
    if (input.selectedIds !== undefined) {
      if (!Array.isArray(input.selectedIds)) throw new Error('journal.selectedIds must be an array.');
      selectedIds = [...new Set(input.selectedIds.map(String))];
      if (selectedIds.length < 1 || selectedIds.length > 9) {
        throw new Error('journal.selectedIds must contain 1–9 materials.');
      }
      for (const id of selectedIds) {
        if (!knownIds.has(id)) throw new Error(`journal material ${id} is not part of this issue.`);
      }
    }
    const text = (value: unknown, fallback: string, max: number, field: string) => {
      if (value === undefined) return fallback;
      if (typeof value !== 'string') throw new Error(`journal.${field} must be a string.`);
      return value.trim().slice(0, max) || fallback;
    };
    let column = base.column;
    if (input.column !== undefined) {
      if (!Array.isArray(input.column)) throw new Error('journal.column must be an array.');
      column = input.column
        .map((paragraph) => {
          if (typeof paragraph !== 'string') throw new Error('journal.column paragraphs must be strings.');
          return paragraph.trim().slice(0, 2000);
        })
        .filter(Boolean)
        .slice(0, 4);
    }
    if (input.offer !== undefined && !isJournalOfferKey(input.offer)) {
      throw new Error('journal.offer is not a known offer.');
    }
    journal = {
      version: 1,
      theme: text(input.theme, base.theme, 160, 'theme'),
      column,
      subject: text(input.subject, base.subject, 160, 'subject'),
      preheader: text(input.preheader, base.preheader, 180, 'preheader'),
      offer: input.offer || base.offer,
      selectedIds,
      coverId:
        input.coverId === null
          ? null
          : typeof input.coverId === 'string' && knownIds.has(input.coverId)
            ? input.coverId
            : base.coverId,
      pierrotLine: text(input.pierrotLine, base.pierrotLine, 240, 'pierrotLine'),
    };
    summary = journal.theme;
    pierrotIntro = journal.column;
  }

  const external: IssueEntry[] = [];

  if (lead && (lead.type === 'link' || lead.type === 'video')) {
    external.push(lead);
  }

  external.push(...links, ...videos);

  // Keep the source snapshot in `items` aligned with section edits. The
  // newspaper itself renders the category arrays, but the snapshot is used
  // for the Published metric and later re-rendering.
  const editedById = new Map<
    string,
    Partial<Pick<IssueEntry, 'title' | 'body' | 'description' | 'alt' | 'caption'>>
  >();

  const remember = (
    entry: IssueEntry,
    fields: Array<'title' | 'body' | 'description' | 'alt' | 'caption'>
  ) => {
    const existing = editedById.get(entry.id) || {};

    for (const field of fields) {
      const value = entry[field];
      if (typeof value === 'string') existing[field] = value;
    }

    editedById.set(entry.id, existing);
  };

  if (lead) remember(lead, ['title', 'body']);
  latest.forEach((entry) => remember(entry, ['title', 'body']));
  links.forEach((entry) => remember(entry, ['title', 'body', 'description']));
  videos.forEach((entry) => remember(entry, ['title', 'body']));
  photos.forEach((entry) => remember(entry, ['title', 'body', 'alt', 'caption']));

  const items = Array.isArray(payload.items)
    ? payload.items.map((entry) => {
        const edited = editedById.get(entry.id);
        return edited ? { ...entry, ...edited } : entry;
      })
    : null;

  // Keep the versioned composition's summary and column aligned with the
  // editorial edits. Source identity, ledger and part order stay untouched.
  const editorialComposition = payload.editorialComposition
    ? {
        ...payload.editorialComposition,
        ...(summary !== undefined ? { summary } : {}),
        ...(pierrotIntro !== undefined ? { column: pierrotIntro } : {}),
      }
    : undefined;

  return {
    ...payload,
    ...(items ? { items } : {}),
    ...(summary !== undefined ? { summary } : {}),
    ...(pierrotIntro !== undefined ? { pierrotIntro } : {}),
    ...(editorialComposition ? { editorialComposition } : {}),
    ...(journal ? { journal } : {}),
    lead,
    latest,
    links,
    videos,
    photos,
    sourceIndex: buildSourceIndex(external),
  };
}
