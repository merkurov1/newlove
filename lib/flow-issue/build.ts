import {
  classifyNewItems,
  generateEditorialColumn,
  heuristicLanguage,
  translateIssueEntries,
} from './deepseek';
import {
  buildEditorialComposition,
  reconcileEditorialComposition,
} from './composition';
import { buildCandidate, candidateFromItem, isHeuristicAnalysis, selectIssueContent } from './editorial';
import { buildSourceIndex, getLinkPresentation } from './metadata';
import { defaultJournalMeta } from './journal';
import { extractTextFragments, hasTextContent } from '@/lib/flow/text';
import { DEFAULT_ISSUE_TEMPLATE, normalizeIssueTemplate } from './template';
import type {
  FlowItem,
  IssueEntry,
  IssueKind,
  IssueLang,
  IssuePayload,
  IssueTemplateSettings,
} from './types';

const SITE = 'https://www.merkurov.love';
const DAY = 86_400_000;

const SELECT_ITEMS =
  'id,type,status,visibility,lang,slug,title,body_md,source_url,ai_allowed,metadata,created_at,updated_at,published_at';

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const safeDate = (value: unknown): Date | null => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const itemText = (item: FlowItem) =>
  extractTextFragments(item).join('\n\n');

/**
 * Metrics keep their original eligibility rule: a published record with a
 * title or body. Do not broaden this without treating it as a metrics change.
 */
const itemHasCoreContent = (item: FlowItem): boolean =>
  Boolean(clean(item.title) || clean(item.body_md));

/**
 * Selection eligibility is broader: a link or video whose only usable text is
 * preview metadata is still a real candidate, even though it never counted
 * toward the old metrics denominator.
 */
const itemIsSelectable = (item: FlowItem): boolean => {
  if (itemHasCoreContent(item)) return true;

  const metadata = item.metadata || {};

  // Every published video belongs to the issue. A missing transcript,
  // thumbnail or AI analysis must never make it unselectable.
  if (item.type === 'video') return true;

  // A photo may be selected by its visual material even when it has no text.
  if (item.type === 'photo') {
    return Boolean(
      clean(metadata.public_url) ||
        clean(metadata.alt) ||
        clean(metadata.caption) ||
        hasTextContent(item)
    );
  }

  // Selection follows actual text, not the item's declared type. A link whose
  // only text is in a preview, or a future/imported type with a text field,
  // remains selectable.
  return hasTextContent(item);
};

const itemUrl = (item: FlowItem): string | null => {
  const metadata = item.metadata || {};

  const raw =
    clean(metadata.canonical_url) ||
    clean(item.source_url) ||
    (item.slug ? `${SITE}/flow/${item.slug}` : '');

  try {
    const url = new URL(raw);

    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

function isOwn(item: FlowItem, url: string | null): boolean {
  if (item.type === 'note' || item.type === 'photo') {
    return true;
  }

  if (!url) return false;

  try {
    const host = new URL(url).hostname.toLowerCase();

    return host === 'merkurov.love' || host.endsWith('.merkurov.love');
  } catch {
    return false;
  }
}

function inferLanguage(item: FlowItem): IssueLang | 'other' {
  if (item.lang === 'ru' || item.lang === 'en') {
    return item.lang;
  }

  const cached = item.metadata?.issue_ai?.lang;

  if (cached === 'ru' || cached === 'en' || cached === 'other') {
    return cached;
  }

  return heuristicLanguage(itemText(item));
}

function inferKind(item: FlowItem): IssueKind {
  const cached = item.metadata?.issue_ai?.kind;

  if (cached === 'about_flow' || cached === 'world' || cached === 'other') {
    return cached;
  }

  return 'other';
}

/**
 * Photos belong to the issue edition declared by `items.lang`. Text, links and
 * videos keep the existing canonical behaviour and may still be translated
 * into the other edition. Legacy photos without an explicit EN/RU language
 * remain available to both editions so old issues do not lose material.
 */
function itemBelongsToIssueLanguage(item: FlowItem, lang: IssueLang): boolean {
  if (item.type !== 'photo') return true;

  const declared = typeof item.lang === 'string' ? item.lang.trim().toLowerCase() : '';

  if (declared !== 'ru' && declared !== 'en') return true;

  return declared === lang;
}

function toEntry(item: FlowItem): IssueEntry {
  const metadata = item.metadata || {};
  const url = itemUrl(item);
  const link = getLinkPresentation(metadata);

  return {
    id: item.id,
    type: item.type,
    title:
      clean(item.title) || clean(metadata.title) || link.title || clean(metadata.youtube?.title),
    body: clean(item.body_md),
    url,
    publishedAt: item.published_at || item.created_at,
    createdAt: item.created_at,
    metadata,
    lang: inferLanguage(item),
    kind: inferKind(item),
    own: isOwn(item, url),
    aiAllowed: item.ai_allowed === true,
  };
}

/**
 * Add the presentation fields used by the full issue feed. The legacy
 * section arrays remain untouched; these fields only enrich `payload.items`.
 */
function toFeedEntry(item: FlowItem, entry: IssueEntry): IssueEntry {
  const metadata = item.metadata || {};
  const link = getLinkPresentation(metadata);

  switch (item.type) {
    case 'link':
      return {
        ...entry,
        title: entry.title || link.title,
        description: link.description,
        image: link.image,
      };

    case 'video': {
      const videoId = clean(metadata.youtube?.video_id);
      return {
        ...entry,
        title: clean(metadata.youtube?.title) || entry.title,
        image: clean(metadata.youtube?.thumbnail_url),
        url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : entry.url,
        caption: clean(metadata.youtube?.title),
      };
    }

    case 'photo':
      return {
        ...entry,
        image: clean(metadata.public_url),
        alt: clean(metadata.alt),
        caption: clean(metadata.caption) || entry.body,
      };

    default:
      return entry;
  }
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function countBy<T extends string>(values: T[]): Record<string, number> {
  return values.reduce<Record<string, number>>((counts, value) => {
    counts[value] = (counts[value] || 0) + 1;
    return counts;
  }, {});
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function calculateMetrics(
  published: FlowItem[],
  start: Date,
  end: Date
): IssuePayload['stats'] {
  const entries = published.map(toEntry);

  const delays = published
    .map((item) => {
      const created = safeDate(item.created_at);
      const publishedAt = safeDate(item.published_at);

      if (!created || !publishedAt) return null;

      return Math.max(0, Math.round((publishedAt.getTime() - created.getTime()) / 1000));
    })
    .filter((value): value is number => value !== null);

  const dayCounts = new Map<string, number>();
  const byUtcHour = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: 0,
  }));

  for (const item of published) {
    const date = safeDate(item.published_at);
    if (!date) continue;

    const key = dayKey(date);
    dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
    byUtcHour[date.getUTCHours()].count++;
  }

  const byType = countBy(published.map((item) => item.type));
  const byKind = countBy(entries.map((entry) => entry.kind));

  const mismatch = published.filter((item) => {
    const detected = inferLanguage(item);
    return detected !== 'other' && item.lang !== detected;
  }).length;

  const photoAltEqualsFilename = published.filter((item) => {
    if (item.type !== 'photo') return false;

    const alt = clean(item.metadata?.alt);
    const filename = clean(item.metadata?.filename);

    return Boolean(alt && filename && alt === filename);
  }).length;

  const startDay = new Date(start);
  startDay.setUTCHours(0, 0, 0, 0);

  const endDay = new Date(end);
  endDay.setUTCHours(0, 0, 0, 0);

  const perDay: { date: string; count: number }[] = [];

  for (let cursor = startDay.getTime(); cursor <= endDay.getTime(); cursor += DAY) {
    const date = new Date(cursor);
    const key = dayKey(date);

    perDay.push({
      date: key,
      count: dayCounts.get(key) || 0,
    });
  }

  const delayBuckets = new Map<number, number>();

  for (const seconds of delays) {
    const bucket = seconds <= 0 ? 0 : Math.floor(Math.log10(seconds));

    delayBuckets.set(bucket, (delayBuckets.get(bucket) || 0) + 1);
  }

  const delayDistribution = [...delayBuckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bucket, count]) => ({
      seconds: bucket === 0 ? 1 : Math.pow(10, bucket),
      count,
    }));

  return {
    // These metrics describe the published source period. The editorial
    // selection is stored separately in lead/latest/links/videos/photos.
    total: published.length,
    published: published.length,
    drafts: 0,
    days: Math.max(1, Math.ceil((end.getTime() - start.getTime()) / DAY)),
    medianDelaySeconds: median(delays),
    byType,
    byKind: {
      about_flow: byKind.about_flow || 0,
      world: byKind.world || 0,
      other: byKind.other || 0,
    },
    own: entries.filter((entry) => entry.own).length,
    external: entries.filter((entry) => !entry.own).length,
    byUtcHour,
    perDay,
    delays: delayDistribution,
    quality: {
      langFieldMismatch: mismatch,
      photoAltEqualsFilename,
      emptyDrafts: 0,
    },
  };
}

async function loadActiveTemplate(supabase: any): Promise<{
  version: number;
  config: IssueTemplateSettings;
}> {
  const { data, error } = await supabase
    .from('flow_issue_template_versions')
    .select('version,config')
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw error;

  return {
    version: Number(data?.version) || 0,
    config: normalizeIssueTemplate(data?.config ?? DEFAULT_ISSUE_TEMPLATE),
  };
}

/**
 * Start of the Flow project: the very first item ever created, regardless of
 * its current status or visibility. The issue period is irrelevant here.
 * An explicit FLOW_STARTED_AT can still override the database value.
 */
async function loadFlowStartedAt(supabase: any): Promise<Date | null> {
  const configured =
    safeDate(process.env.FLOW_STARTED_AT) || safeDate(process.env.NEXT_PUBLIC_FLOW_STARTED_AT);

  if (configured) return configured;

  try {
    let query: any = supabase
      .from('items')
      .select('created_at,published_at')
      .order('created_at', { ascending: true });

    if (typeof query.limit === 'function') {
      query = query.limit(1);
    }

    const { data, error } = await query.maybeSingle();

    if (error) return null;

    return safeDate(data?.created_at) || safeDate(data?.published_at) || null;
  } catch (error) {
    console.warn(
      '[flow-issue] flow start lookup failed',
      error instanceof Error ? error.message : 'unknown_error'
    );

    return null;
  }
}

function flowActiveDays(startedAt: Date | null, issueDate: Date): number {
  if (!startedAt) return 1;

  const start = new Date(startedAt);
  start.setUTCHours(0, 0, 0, 0);

  const end = new Date(issueDate);
  end.setUTCHours(0, 0, 0, 0);

  return Math.max(1, Math.floor((end.getTime() - start.getTime()) / DAY) + 1);
}

export async function resolveIssueWindow(
  supabase: any,
  lang: IssueLang,
  requestedStart?: string | null,
  requestedEnd?: string | null
) {
  const end = safeDate(requestedEnd) || new Date();

  if (requestedStart) {
    const start = safeDate(requestedStart);

    if (!start) {
      throw new Error('Некорректная дата начала периода.');
    }

    if (start.getTime() >= end.getTime()) {
      throw new Error('Начало периода должно быть раньше окончания.');
    }

    return { start, end };
  }

  const { data: lastIssue, error: lastError } = await supabase
    .from('letters')
    .select('period_end')
    .eq('kind', 'issue')
    .eq('lang', lang)
    .eq('status', 'published')
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastError) throw lastError;

  const previousEnd = safeDate(lastIssue?.period_end);

  if (previousEnd) {
    if (previousEnd.getTime() >= end.getTime()) {
      throw new Error('Конец периода должен быть позже конца предыдущего опубликованного выпуска.');
    }

    return { start: previousEnd, end };
  }

  const { data: firstItem, error: firstError } = await supabase
    .from('items')
    .select('published_at,created_at')
    .eq('status', 'published')
    .eq('visibility', 'public')
    .not('published_at', 'is', null)
    .order('published_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (firstError) throw firstError;

  const start = safeDate(firstItem?.published_at) || safeDate(firstItem?.created_at) || end;

  return { start, end };
}

export async function buildIssuePayload(
  supabase: any,
  lang: IssueLang,
  start: Date,
  end: Date
): Promise<IssuePayload> {
  const [publishedResult, activeTemplate, flowStartedAt] = await Promise.all([
    supabase
      .from('items')
      .select(SELECT_ITEMS)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .gte('published_at', start.toISOString())
      .lte('published_at', end.toISOString())
      .order('published_at', { ascending: false }),

    loadActiveTemplate(supabase),
    loadFlowStartedAt(supabase),
  ]);

  if (publishedResult.error) throw publishedResult.error;

  const records = ((publishedResult.data || []) as FlowItem[]).filter(
    (item) => safeDate(item.published_at) !== null
  );

  /**
   * Every published record is analysed, even when it cannot be ranked (empty
   * text, no transcript, unsupported type). Analysis is still only sent to a
   * model for `ai_allowed === true` records; everything else uses the local
   * heuristic. This gives the composition a decision for each source ID.
   */
  const analyses = await classifyNewItems(supabase, records);

  // Diagnostics: a fully heuristic run is a degraded composition, not a
  // failure, and the admin UI should be able to say so.
  const analysisSources = { model: 0, heuristic: 0 };

  for (const item of records) {
    const analysis = analyses.get(item.id);

    if (!analysis) continue;

    if (isHeuristicAnalysis(analysis)) analysisSources.heuristic++;
    else analysisSources.model++;
  }

  const ids = records.map((item) => item.id);
  let classifiedItems = records;

  if (ids.length > 0) {
    const { data, error } = await supabase.from('items').select(SELECT_ITEMS).in('id', ids);

    if (error) throw error;

    classifiedItems = ((data || []) as FlowItem[]).map((item) => {
      const analysis = analyses.get(item.id);

      // Only AI-eligible records may carry AI metadata. The per-run map is
      // merged so a failed cache write does not discard a valid analysis.
      if (!analysis || item.ai_allowed !== true) return item;

      return {
        ...item,
        metadata: {
          ...(item.metadata || {}),
          issue_ai: analysis,
        },
      };
    });
  }

  // Presentation entries for every record of the period. `items` stays the
  // canonical edition snapshot; the map is only used while composing.
  const entryById = new Map<string, IssueEntry>();

  for (const item of records) {
    entryById.set(item.id, toFeedEntry(item, toEntry(item)));
  }

  // Snapshot of every published record in the period. It powers the
  // "Published" metric and keeps the canonical source set available for
  // audits. It is deliberately not rendered as one long feed. Photos are the
  // exception: each edition shows only the photos declared for its language.
  const issueItems = [...records]
    .filter((item) => itemBelongsToIssueLanguage(item, lang))
    .sort(
      (first, second) =>
        (safeDate(second.published_at)?.getTime() || 0) -
        (safeDate(first.published_at)?.getTime() || 0)
    )
    .map((item) => entryById.get(item.id) || toFeedEntry(item, toEntry(item)));

  // Text, link and video records stay canonical for both language editions so
  // the existing translation pipeline keeps working. Photos are selected from
  // their declared items.lang edition only.
  const editionItems = classifiedItems.filter((item) =>
    itemBelongsToIssueLanguage(item, lang)
  );

  const selectableIds = new Set(records.filter(itemIsSelectable).map((item) => item.id));

  const candidateFor = (item: FlowItem) => {
    const entry = entryById.get(item.id) || toEntry(item);
    const analysis = analyses.get(item.id);

    // Prefer the analysis produced in this run. A failed cache write must not
    // downgrade the composition to the local heuristic.
    return analysis
      ? buildCandidate(entry, analysis, end)
      : candidateFromItem(item, toEntry(item), end);
  };

  const legacyCandidates = editionItems
    .filter((item) => selectableIds.has(item.id))
    .map(candidateFor);

  const compositionCandidates = editionItems.map(candidateFor);

  const { config: template, version: templateVersion } = activeTemplate;

  const selection = selectIssueContent(legacyCandidates, template.limits, end);

  const lead = selection.lead;
  const latest = selection.latest;

  const links = selection.links.map((entry) => {
    const metadata = entry.metadata;
    const link = getLinkPresentation(metadata);
    const originalDate = safeDate(metadata.published_at)?.toISOString() || null;

    const addedAt = safeDate(entry.publishedAt);
    const original = safeDate(originalDate);

    const ageDays =
      addedAt && original
        ? Math.max(0, Math.floor((addedAt.getTime() - original.getTime()) / DAY))
        : null;

    return {
      ...entry,
      title: entry.title || link.title,
      description: link.description,
      siteName: link.siteName,
      author: link.author,
      image: link.image,
      originalDate,
      ageDays,
    };
  });

  const videos = selection.videos.map((entry) => {
    const videoId = clean(entry.metadata.youtube?.video_id);

    return {
      ...entry,
      title: clean(entry.metadata.youtube?.title) || entry.title,
      image: clean(entry.metadata.youtube?.thumbnail_url),
      videoId: videoId || null,
      url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : entry.url,
    };
  });

  const photos = selection.photos.map((entry) => ({
    ...entry,
    image: clean(entry.metadata.public_url),
    alt: clean(entry.metadata.alt),
    caption: entry.body,
  }));

  // The source index describes the issue that was actually assembled,
  // not every external record in the period.
  const externalEntries: IssueEntry[] = [];

  if (lead && (lead.type === 'link' || lead.type === 'video')) {
    externalEntries.push(lead);
  }

  externalEntries.push(...selection.links, ...selection.videos);

  const sourceIndex = buildSourceIndex(externalEntries);

  // Explicit payload shape prevents TypeScript from inferring lead as
  // a non-null IssueEntry and fixes the nullable-lead assignment error.
  type IssueContent = Pick<
    IssuePayload,
    'lead' | 'latest' | 'links' | 'videos' | 'photos' | 'sourceIndex'
  >;

  let payloadEntries: IssueContent = {
    lead,
    latest,
    links,
    videos,
    photos,
    sourceIndex,
  };

  if (lang === 'en') {
    const aiAllowedById = new Map(
      classifiedItems.map((item) => [item.id, item.ai_allowed === true])
    );
    const translationInput: {
      key: string;
      title: string;
      body: string;
      description: string;
      alt: string;
      caption: string;
      aiAllowed: boolean;
    }[] = [];

    if (lead) {
      translationInput.push({
        key: 'lead',
        title: lead.title || '',
        body: lead.body || '',
        description: '',
        alt: '',
        caption: '',
        aiAllowed: aiAllowedById.get(lead.id) === true,
      });
    }

    latest.forEach((entry, index) => {
      translationInput.push({
        key: `latest:${index}`,
        title: entry.title || '',
        body: entry.body || '',
        description: '',
        alt: '',
        caption: '',
        aiAllowed: aiAllowedById.get(entry.id) === true,
      });
    });

    links.forEach((entry, index) => {
      translationInput.push({
        key: `links:${index}`,
        title: entry.title || '',
        body: entry.body || '',
        description: typeof entry.description === 'string' ? entry.description : '',
        alt: '',
        caption: '',
        aiAllowed: aiAllowedById.get(entry.id) === true,
      });
    });

    videos.forEach((entry, index) => {
      translationInput.push({
        key: `videos:${index}`,
        title: entry.title || '',
        body: entry.body || '',
        description: '',
        alt: '',
        caption: '',
        aiAllowed: aiAllowedById.get(entry.id) === true,
      });
    });

    photos.forEach((entry, index) => {
      translationInput.push({
        key: `photos:${index}`,
        title: entry.title || '',
        body: entry.body || '',
        description: '',
        alt: typeof entry.alt === 'string' ? entry.alt : '',
        caption: typeof entry.caption === 'string' ? entry.caption : '',
        aiAllowed: aiAllowedById.get(entry.id) === true,
      });
    });

    const translated = await translateIssueEntries(translationInput);
    const translations = new Map(translated.map((entry) => [entry.key, entry]));

    const translateEntry = <T extends { title: string; body: string }>(
      entry: T,
      key: string
    ): T => {
      const tr = translations.get(key);
      if (!tr) return entry;

      return {
        ...entry,
        title: tr.title || entry.title,
        body: tr.body || entry.body,
      };
    };

    const translationKeyById = new Map<string, string>();

    if (lead) translationKeyById.set(lead.id, 'lead');

    links.forEach((entry, index) => translationKeyById.set(entry.id, `links:${index}`));
    videos.forEach((entry, index) => translationKeyById.set(entry.id, `videos:${index}`));

    payloadEntries = {
      lead: lead ? translateEntry(lead, 'lead') : null,

      latest: latest.map((entry, index) => translateEntry(entry, `latest:${index}`)),

      links: links.map((entry, index) => {
        const tr = translations.get(`links:${index}`);
        if (!tr) return entry;

        return {
          ...entry,
          title: tr.title || entry.title,
          body: tr.body || entry.body,
          description: tr.description || entry.description,
        };
      }),

      videos: videos.map((entry, index) => translateEntry(entry, `videos:${index}`)),

      photos: photos.map((entry, index) => {
        const tr = translations.get(`photos:${index}`);
        if (!tr) return entry;

        return {
          ...entry,
          title: tr.title || entry.title,
          body: tr.body || entry.body,
          alt: tr.alt || entry.alt,
          caption: tr.caption || entry.caption,
        };
      }),

      sourceIndex: sourceIndex.map((source) => {
        const key = translationKeyById.get(source.id);
        const tr = key ? translations.get(key) : undefined;

        return tr ? { ...source, title: tr.title || source.title } : source;
      }),
    };
  }

  const stats = calculateMetrics(records, start, end);
  const activeDays = flowActiveDays(flowStartedAt, end);

  // Keep the metrics unambiguous: published records are counted once;
  // drafts are not included in the issue header.
  const displayStats = {
    ...stats,
    total: undefined,
    drafts: undefined,
    flowStartedAt: flowStartedAt?.toISOString() || null,
    flowActiveDays: activeDays,
  } as unknown as IssuePayload['stats'];

  const period = {
    start: start.toISOString(),
    end: end.toISOString(),
    timezone: 'UTC' as const,
  };

  /**
   * Editorial composition of the whole period. It is built from every
   * published record, not from the legacy selection, so no template limit or
   * section rule can remove material from the issue.
   */
  let composition = buildEditorialComposition({
    lang,
    period,
    records,
    editionIds: new Set(
      records.filter((item) => itemBelongsToIssueLanguage(item, lang)).map((item) => item.id)
    ),
    entries: entryById,
    analyses,
    candidates: new Map(
      compositionCandidates.map((candidate) => [candidate.entry.id, candidate])
    ),
    leadId: selection.lead?.id || null,
    windowEnd: end,
  });

  // Pierrot's column is written for the entire composition. The model input
  // is chunked, ordered by the composition sequence and filtered to
  // ai_allowed === true materials. If it fails, the deterministic local
  // column produced by the composer remains.
  try {
    const generated = await generateEditorialColumn({
      composition,
      entries: entryById,
      analyses,
      lang,
      period,
    });

    if (generated && generated.paragraphs.length >= 2) {
      const generatedBy: 'model' | 'hybrid' =
        composition.diagnostics.model_analysis_count > 0 ? 'model' : 'hybrid';

      composition = {
        ...composition,
        summary: generated.summary,
        column: generated.paragraphs,
        columnSource: 'model',
        generatedBy,
        diagnostics: {
          ...composition.diagnostics,
          column_source: 'model',
        },
      };
    }
  } catch (error) {
    console.warn(
      '[flow-issue] editorial column generation failed; using local column',
      error instanceof Error ? error.message : 'unknown_error'
    );
  }

  // Final reconciliation runs after every transformation so the payload can
  // never claim completeness while an ID is missing or duplicated.
  composition = reconcileEditorialComposition(composition, records, entryById);

  const payload: IssuePayload = {
    schemaVersion: 2,
    lang,
    period,
    stats: displayStats,
    items: issueItems,
    summary: composition.summary,
    pierrotIntro: composition.column,
    editorialComposition: composition,
    lead: payloadEntries.lead,
    latest: payloadEntries.latest,
    links: payloadEntries.links,
    videos: payloadEntries.videos,
    photos: payloadEntries.photos,
    sourceIndex: payloadEntries.sourceIndex,
    templateVersion,
    template,
    analysis: analysisSources,
    design: {
      template: 'classic',
      tokens: {
        accent: template.theme.accent,
        paper: template.theme.paper,
        ink: template.theme.ink,
      },
    },
  };
  payload.journal = defaultJournalMeta(payload);
  return payload;
}
