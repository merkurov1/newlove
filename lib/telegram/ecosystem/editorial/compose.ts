/**
 * Deterministic draft composition for the six approved formats.
 *
 * The composer is a strict template, not a free-writing model. Every fact it
 * prints comes from a normalized event payload. If a required fact is absent it
 * throws `ComposeError`; the pipeline records a blocked draft instead of
 * inventing text. The signature is always Pierrot's.
 *
 * Each format builds the same typed content model, then serializes it once to
 * the canonical draft body. The renderer parses that body back into blocks, so
 * old stored drafts and newly composed drafts share one presentation path.
 */

import { FLOW_SELECTION_MAX_LENGTH, FORMAT_LABELS, PIERROT_SIGNATURE } from './constants';
import {
  DEFAULT_DAILY_SUMMARY_TEMPLATE,
  type DailySummaryFallbackTitles,
  type DailySummaryTemplate,
  type DailySummaryTemplateBlock,
} from './dailySummaryTemplate';
import {
  serializeEditorialContent,
  type EditorialBlock,
  type EditorialContent,
} from './presentation';
import {
  buildTempleDailyBlocksFromPayload,
  isTempleDailyEvent,
  templeEventDay,
} from './templeDaily';
import { EDITORIAL_CHANNEL_KEY, type EditorialEvent, type EditorialFormat } from './types';

export { FORMAT_LABELS, PIERROT_SIGNATURE };

const SOURCE_LABELS: Record<string, string> = {
  flow: 'Flow',
  journal: 'Journal',
  temple: 'Temple',
  vigil: 'Vigil',
  owner: 'заметка владельца',
};

export class ComposeError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = 'ComposeError';
  }
}

export type ComposedDraft = {
  channelKey: string;
  format: EditorialFormat;
  body: string;
  content: EditorialContent;
  sourceKeys: string[];
  sourceEventIds: string[];
};

export type ComposeInput = {
  format: EditorialFormat;
  channelKey?: string;
  events: readonly EditorialEvent[];
  now: string;
  /** Active DB template for the Daily Summary; omitted means built-in default. */
  dailySummaryTemplate?: DailySummaryTemplate;
};

function str(payload: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = payload[key];

    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }

  return null;
}

function num(payload: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const value = payload[key];

    if (typeof value === 'number' && Number.isFinite(value)) return value;

    if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
      return Number(value.trim());
    }
  }

  return null;
}

function list(payload: Record<string, unknown>, keys: readonly string[]): string[] {
  for (const key of keys) {
    const value = payload[key];

    if (Array.isArray(value)) {
      return value.filter((entry): entry is string => typeof entry === 'string' && Boolean(entry));
    }
  }

  return [];
}

function requireStr(
  payload: Record<string, unknown>,
  keys: readonly string[],
  field: string
): string {
  const value = str(payload, keys);

  if (!value) {
    throw new ComposeError(`Source payload is missing ${field}.`, 'missing_fact');
  }

  return value;
}

function displayDate(value: string): string {
  const ms = Date.parse(value);

  if (!Number.isFinite(ms)) return value;

  return new Date(ms).toISOString().slice(0, 10);
}

function sourceLabel(event: EditorialEvent): string {
  return SOURCE_LABELS[event.source] ?? event.source;
}

function eventTitle(event: EditorialEvent, fallbacks?: DailySummaryFallbackTitles): string {
  const direct = str(event.payload, ['title', 'headline', 'name', 'project']);

  if (direct) return direct;

  // A format label is not a new fact. It lets a metrics-only event lead a
  // summary when it is the strongest verified event of the day.
  if (event.source === 'temple' || event.source === 'vigil') {
    return fallbacks?.temple ?? 'Неделя в Храме';
  }
  if (event.source === 'flow') return fallbacks?.flow ?? 'Новое в Flow';
  if (event.source === 'journal') return fallbacks?.journal ?? 'Новый выпуск Journal';
  if (event.source === 'owner') return fallbacks?.owner ?? 'Заметка о проекте';

  throw new ComposeError('Source payload has no usable headline.', 'missing_fact');
}

function eventSummary(event: EditorialEvent, fallbacks?: DailySummaryFallbackTitles): string {
  return (
    str(event.payload, ['summary', 'description', 'excerpt', 'detail', 'why']) ??
    eventTitle(event, fallbacks)
  );
}

function eventUrl(event: EditorialEvent): string | null {
  return str(event.payload, ['url', 'sourceUrl', 'source_url', 'link']);
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function flowItems(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'flow');
}

function templeEvents(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'temple' || event.source === 'vigil');
}

function dailyTempleEvents(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter(isTempleDailyEvent);
}

function projectEvents(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'owner' || event.source === 'journal');
}

function content(format: EditorialFormat, blocks: EditorialBlock[]): EditorialContent {
  return {
    format,
    kicker: FORMAT_LABELS[format],
    blocks,
    signature: PIERROT_SIGNATURE,
  };
}

function material(
  title: string,
  type: string | null,
  text: string | null,
  url: string | null
): EditorialBlock {
  return {
    kind: 'material',
    title,
    ...(type ? { meta: type } : {}),
    ...(text ? { text } : {}),
    ...(url ? { link: { url } } : {}),
  };
}

function dailyBlock<T extends DailySummaryTemplateBlock['type']>(
  template: DailySummaryTemplate,
  type: T
): Extract<DailySummaryTemplateBlock, { type: T }> | null {
  return (
    (template.blocks.find((block) => block.type === type) as
      | Extract<DailySummaryTemplateBlock, { type: T }>
      | undefined) ?? null
  );
}

function applyTitleTemplate(titleTemplate: string, title: string): string {
  return titleTemplate.split('{title}').join(title);
}

function composeDailySummary(input: ComposeInput): EditorialContent {
  const events = [...input.events];

  if (events.length === 0) {
    throw new ComposeError('Daily Summary requires at least one event.', 'missing_fact');
  }

  const template = input.dailySummaryTemplate ?? DEFAULT_DAILY_SUMMARY_TEMPLATE;
  const fallbackTitles = template.fallbackTitles;
  const headline = events[0];
  const supporting = events.filter((event) => event.identityKey !== headline.identityKey);
  const headlineUrl = eventUrl(headline);
  const headlineIsLinkedFlow = headline.source === 'flow' && Boolean(headlineUrl);
  const flowBlock = dailyBlock(template, 'flow');
  const templeBlock = dailyBlock(template, 'temple');
  const projectsBlock = dailyBlock(template, 'projects');
  const flowLimit = flowBlock
    ? headlineIsLinkedFlow
      ? flowBlock.maxItemsWhenHeadlineLinked
      : flowBlock.maxItems
    : 0;
  const flow = flowBlock?.enabled ? flowItems(supporting).slice(0, flowLimit) : [];
  const currentDay = displayDate(input.now);
  const dailyTemple = dailyTempleEvents(events).find(
    (event) => templeEventDay(event) === currentDay
  );
  const templeBlocks =
    templeBlock?.enabled && dailyTemple
      ? buildTempleDailyBlocksFromPayload(dailyTemple.payload, {
          heading: templeBlock.heading,
          headingLevel: templeBlock.headingLevel,
          paragraphPrefix: templeBlock.paragraphPrefix,
          factSeparator: templeBlock.factSeparator,
          sentenceEnd: templeBlock.sentenceEnd,
        })
      : [];
  const projects = projectsBlock?.enabled
    ? projectEvents(supporting).slice(0, projectsBlock.maxItems)
    : [];
  const totalFacts = flow.length + (templeBlocks.length > 0 ? 1 : 0) + projects.length;
  const blocks: EditorialBlock[] = [];

  for (const block of template.blocks) {
    if (!block.enabled) continue;

    switch (block.type) {
      case 'headline': {
        const headlineTitle = eventTitle(headline, fallbackTitles);

        blocks.push({
          kind: 'heading',
          level: block.level,
          text:
            block.linkFlowHeadline && headlineIsLinkedFlow
              ? `[${headlineTitle}](${headlineUrl})`
              : headlineTitle,
        });
        break;
      }

      case 'context':
        blocks.push({
          kind: 'paragraph',
          text: `${block.prefix}${eventSummary(headline, fallbackTitles)}`,
        });
        break;

      case 'flow':
        if (flow.length === 0) break;

        blocks.push({ kind: 'heading', level: block.headingLevel, text: block.heading });

        for (const event of flow) {
          const title = eventTitle(event, fallbackTitles);
          const type = str(event.payload, ['type', 'kind']) ?? block.defaultType;
          const summary = str(event.payload, ['summary', 'description', 'excerpt']) ?? '';
          const url = eventUrl(event);
          const detail = summary && summary !== title ? summary : null;

          blocks.push(material(applyTitleTemplate(block.titleTemplate, title), type, detail, url));
        }
        break;

      case 'temple':
        if (templeBlocks.length > 0) blocks.push(...templeBlocks);
        break;

      case 'projects': {
        if (projects.length === 0) break;

        blocks.push({ kind: 'heading', level: block.headingLevel, text: block.heading });

        for (const event of projects) {
          const title = eventTitle(event, fallbackTitles);
          const summary = (str(event.payload, ['summary', 'detail', 'why']) ?? '').replace(
            /[.!?]+$/u,
            ''
          );

          blocks.push({
            kind: 'bullets',
            items: [
              `${title}${summary ? `${block.summaryPrefix}${summary}` : ''}${block.sentenceEnd}`,
            ],
          });
        }
        break;
      }

      case 'observation':
        blocks.push({
          kind: 'quote',
          text: `${block.prefix}${totalFacts > 1 ? block.multipleFacts : block.singleFact}`,
        });
        break;

      case 'sources': {
        const sources = uniqueStrings(events.map(sourceLabel));
        const start = str(headline.payload, ['windowStart']) ?? headline.occurredAt;
        const end = str(headline.payload, ['windowEnd']) ?? headline.occurredAt;

        blocks.push({
          kind: 'meta',
          text: `${block.prefix}${sources.join(block.listSeparator)}${block.sourcesSuffix}${block.periodPrefix}${displayDate(start)}${block.periodSeparator}${displayDate(end)}${block.timezoneSuffix}`,
        });
        break;
      }
    }
  }

  return content('daily_summary', blocks);
}

function composeProjectUpdate(input: ComposeInput): EditorialContent {
  const event = input.events[0];

  if (!event) throw new ComposeError('Project Update requires an event.', 'missing_fact');

  const payload = event.payload;
  const project = requireStr(payload, ['project', 'projectName', 'product'], 'project');
  const change = requireStr(payload, ['change', 'title', 'summary'], 'change');
  const why = requireStr(payload, ['why', 'impact', 'significance'], 'why');
  const readerAction = str(payload, ['readerAction', 'whatYouCanDo', 'artifact']);
  const url = eventUrl(event);
  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: project },
    { kind: 'paragraph', text: `Что изменилось: ${change}` },
    { kind: 'paragraph', text: `Почему это важно: ${why}` },
  ];

  if (readerAction) {
    blocks.push({ kind: 'paragraph', text: `Что теперь можно: ${readerAction}` });
  }

  if (url) {
    blocks.push(material(`Открыть ${project}`, null, null, url));
  }

  blocks.push({
    kind: 'paragraph',
    text: 'Это событие отмечено как изменение в работе проекта, а не как обещание будущих функций.',
  });
  blocks.push({
    kind: 'meta',
    text: `Источник: ${sourceLabel(event)}. Дата: ${displayDate(event.occurredAt)} UTC.`,
  });

  return content('project_update', blocks);
}

type FlowSelectionItem = {
  event: EditorialEvent;
  title: string;
  type: string;
  why: string;
  url: string | null;
  text: string | null;
};

function truncateFlowSelectionText(value: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (value.length <= maxLength) return value;

  const target = maxLength - 1;

  if (target <= 0) return '…';

  const slice = value.slice(0, target);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
    slice.lastIndexOf('… ')
  );
  let cut = slice;

  if (sentenceEnd >= Math.floor(target * 0.5)) {
    cut = slice.slice(0, sentenceEnd + 1);
  } else {
    // Prefer a token boundary even when it is far from the cap. This avoids
    // cutting a source number or URL in half and inventing an unverifiable fact.
    const lastSpace = slice.lastIndexOf(' ');

    cut = lastSpace > 0 ? slice.slice(0, lastSpace) : '';
  }

  cut = cut
    .trim()
    .replace(/[.,;:!?…—–-]+$/u, '')
    .trim();

  return cut ? `${cut}…` : '…';
}

function flowSelectionBlocks(input: {
  items: readonly FlowSelectionItem[];
  includeIntro: boolean;
  quote: string | null;
}): EditorialBlock[] {
  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: 'Выбор, а не зеркало ленты' },
  ];

  if (input.includeIntro) {
    blocks.push({
      kind: 'paragraph',
      text: 'Несколько материалов с причиной прочитать каждый.',
    });
  }

  blocks.push({ kind: 'heading', level: 2, text: 'Материалы' });

  for (const item of input.items) {
    blocks.push(material(`«${item.title}»`, item.type, item.text, item.url));
  }

  if (input.quote) {
    blocks.push({ kind: 'quote', text: input.quote });
  }

  blocks.push({
    kind: 'meta',
    text: `Источники: ${uniqueStrings(input.items.map((item) => sourceLabel(item.event))).join(', ')}.`,
  });

  return blocks;
}

function flowSelectionBodyLength(blocks: readonly EditorialBlock[]): number {
  return serializeEditorialContent(content('flow_selection', [...blocks])).length;
}

function longestFlowTextIndex(items: readonly FlowSelectionItem[]): number {
  let index = -1;
  let length = 0;

  items.forEach((item, itemIndex) => {
    const current = item.text?.length ?? 0;

    if (current > length) {
      length = current;
      index = itemIndex;
    }
  });

  return index;
}

function longestFlowTitleIndex(items: readonly FlowSelectionItem[]): number {
  let index = -1;
  let length = 1;

  items.forEach((item, itemIndex) => {
    if (item.title.length > length) {
      length = item.title.length;
      index = itemIndex;
    }
  });

  return index;
}

function composeFlowSelection(input: ComposeInput): EditorialContent {
  const sourceItems = flowItems(input.events).slice(0, 4);
  const unique = uniqueStrings(sourceItems.map((event) => event.identityKey));
  const selected = unique
    .map((key) => sourceItems.find((event) => event.identityKey === key))
    .filter((event): event is EditorialEvent => Boolean(event));

  if (selected.length < 2) {
    throw new ComposeError('Flow Selection requires at least two items.', 'missing_fact');
  }

  const baseItems: FlowSelectionItem[] = selected.map((event) => ({
    event,
    title: eventTitle(event),
    type: str(event.payload, ['type', 'kind']) ?? 'материал',
    why: requireStr(event.payload, ['why', 'summary', 'description', 'excerpt'], 'why'),
    url: eventUrl(event),
    text: null,
  }));

  let items: FlowSelectionItem[] = baseItems.map((item) => ({ ...item, text: item.why }));
  const common = str(selected[0].payload, ['common', 'selectionReason']);
  let includeIntro = true;
  let quote: string | null = common
    ? `Что общего: ${common}`
    : 'Что общего: эти материалы выбраны за конкретную мысль, а не за то, что вышли в одну ленту.';
  let blocks = flowSelectionBlocks({ items, includeIntro, quote });
  let length = flowSelectionBodyLength(blocks);

  // Keep all titles and links, but shorten description blocks at sentence or
  // word boundaries until the body fits the format limit. Optional framing is
  // removed only after descriptions are exhausted, so an oversized payload is
  // never reported as "no sources" by validation.
  while (length > FLOW_SELECTION_MAX_LENGTH) {
    const textIndex = longestFlowTextIndex(items);

    if (textIndex >= 0) {
      const overflow = length - FLOW_SELECTION_MAX_LENGTH;
      const current = items[textIndex].text ?? '';
      const next = truncateFlowSelectionText(current, Math.max(0, current.length - overflow - 1));

      items = items.map((item, index) =>
        index === textIndex ? { ...item, text: next || null } : item
      );
      blocks = flowSelectionBlocks({ items, includeIntro, quote });
      length = flowSelectionBodyLength(blocks);
      continue;
    }

    if (quote) {
      const overflow = length - FLOW_SELECTION_MAX_LENGTH;
      const next = truncateFlowSelectionText(quote, Math.max(0, quote.length - overflow - 1));

      quote = next && next !== '…' ? next : null;
      blocks = flowSelectionBlocks({ items, includeIntro, quote });
      length = flowSelectionBodyLength(blocks);
      continue;
    }

    if (includeIntro) {
      includeIntro = false;
      blocks = flowSelectionBlocks({ items, includeIntro, quote });
      length = flowSelectionBodyLength(blocks);
      continue;
    }

    if (items.length > 2) {
      items = items.slice(0, -1);
      blocks = flowSelectionBlocks({ items, includeIntro, quote });
      length = flowSelectionBodyLength(blocks);
      continue;
    }

    const titleIndex = longestFlowTitleIndex(items);

    if (titleIndex < 0) break;

    const overflow = length - FLOW_SELECTION_MAX_LENGTH;
    const current = items[titleIndex].title;
    const next = truncateFlowSelectionText(current, Math.max(0, current.length - overflow - 1));

    if (!next || next.length >= current.length) break;

    items = items.map((item, index) => (index === titleIndex ? { ...item, title: next } : item));
    blocks = flowSelectionBlocks({ items, includeIntro, quote });
    length = flowSelectionBodyLength(blocks);
  }

  if (length > FLOW_SELECTION_MAX_LENGTH) {
    throw new ComposeError(
      'Flow Selection cannot fit the format length limit without dropping source links.',
      'flow_selection_too_long'
    );
  }

  return content('flow_selection', blocks);
}

function composeTempleReport(input: ComposeInput): EditorialContent {
  const event = templeEvents(input.events)[0];

  if (!event) throw new ComposeError('Temple Report requires a temple event.', 'missing_fact');

  const payload = event.payload;
  const start = requireStr(payload, ['windowStart'], 'windowStart');
  const end = requireStr(payload, ['windowEnd'], 'windowEnd');
  const sparks = num(payload, ['sparks', 'sparkCount', 'acceptedSparks']);
  const participants = num(payload, ['participants', 'uniqueParticipants']);
  const returning = num(payload, ['returningParticipants', 'returning']);
  const sessions = num(payload, ['sessions']);
  const telegramShare = num(payload, ['telegramSessions', 'telegramShare']);
  const rituals = list(payload, ['rituals', 'ritualLines']);
  const materials = list(payload, ['materials']);
  const observation = str(payload, ['observation']);

  if (sparks === null) {
    throw new ComposeError('Temple Report requires a spark count.', 'missing_fact');
  }

  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: eventTitle(event) },
    { kind: 'meta', text: `Период: ${displayDate(start)} — ${displayDate(end)} UTC.` },
    { kind: 'heading', level: 2, text: 'Vigil' },
  ];

  const vigilFacts: string[] = [`${sparks} искр`];

  if (participants !== null) vigilFacts.push(`${participants} устойчивых идентичностей`);
  if (returning !== null) vigilFacts.push(`${returning} вернулись более одного раза`);

  blocks.push({ kind: 'paragraph', text: `Vigil: ${vigilFacts.join(', ')}.` });

  if (rituals.length > 0) {
    blocks.push({ kind: 'heading', level: 2, text: 'Ритуалы' });
    blocks.push({ kind: 'bullets', items: rituals });
  }

  if (sessions !== null) {
    blocks.push({
      kind: 'paragraph',
      text:
        telegramShare !== null
          ? `Сессии: ${sessions}; доля Telegram — ${telegramShare}.`
          : `Сессии: ${sessions}.`,
    });
  }

  if (materials.length > 0) {
    blocks.push({ kind: 'paragraph', text: `Новые материалы: ${materials.join(', ')}.` });
  }

  blocks.push({
    kind: 'quote',
    text: observation
      ? `Одно наблюдение: ${observation}`
      : 'Одно наблюдение: это срез ритма, а не доказательство роста.',
  });
  blocks.push({
    kind: 'meta',
    text: 'Методика: псевдонимные идентичности, не «люди»; период — семь полных суток UTC; приватное содержание ритуалов не публикуется. Счётчики описывают действия и сессии, а не людей в канале.',
  });

  return content('temple_report', blocks);
}

function composePersonalActivity(input: ComposeInput): EditorialContent {
  const event = input.events[0];

  if (!event) throw new ComposeError('Personal Activity requires an event.', 'missing_fact');

  const title = eventTitle(event);
  const type = str(event.payload, ['type', 'kind']) ?? 'публикация';
  const summary = str(event.payload, ['summary', 'description', 'excerpt', 'why']);
  const url = eventUrl(event);
  const observation = str(event.payload, ['observation']);

  if (!summary && !url) {
    throw new ComposeError(
      'Personal Activity requires a summary or a source link.',
      'missing_fact'
    );
  }

  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: `Антон опубликовал «${title}»` },
    {
      kind: 'meta',
      text: `${type}, ${displayDate(event.occurredAt)} UTC.`,
    },
  ];

  if (summary) blocks.push({ kind: 'paragraph', text: summary });
  if (url) blocks.push(material('Открыть публикацию', null, null, url));

  blocks.push({
    kind: 'quote',
    text: observation
      ? `Наблюдение: ${observation}`
      : 'Наблюдение: это собственная публикация Антона; Пьеро только отмечает её и не говорит от его имени.',
  });
  blocks.push({ kind: 'meta', text: `Источник: ${sourceLabel(event)}.` });

  return content('personal_activity', blocks);
}

function composePierrotNote(input: ComposeInput): EditorialContent {
  const event = input.events[0];

  if (!event) throw new ComposeError('Pierrot Note requires an event.', 'missing_fact');

  const title = eventTitle(event);
  const facts = list(event.payload, ['facts', 'observations', 'points']);
  const observation = requireStr(event.payload, ['observation', 'thesis'], 'observation');
  const trigger = str(event.payload, ['trigger', 'triggerKind']) ?? event.eventKind;

  if (facts.length === 0) {
    throw new ComposeError('Pierrot Note requires at least one source fact.', 'missing_fact');
  }

  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: title },
    { kind: 'heading', level: 2, text: 'Факты' },
    { kind: 'bullets', items: facts },
    { kind: 'quote', text: `Наблюдение Пьеро: ${observation}` },
    {
      kind: 'meta',
      text: `Повод: ${trigger}. Это редакционная интерпретация, а не попытка говорить за Антона.`,
    },
    {
      kind: 'meta',
      text: `Источник: ${sourceLabel(event)}. Дата: ${displayDate(event.occurredAt)} UTC.`,
    },
  ];

  return content('pierrot_note', blocks);
}

const COMPOSERS: Record<EditorialFormat, (input: ComposeInput) => EditorialContent> = {
  daily_summary: composeDailySummary,
  project_update: composeProjectUpdate,
  flow_selection: composeFlowSelection,
  temple_report: composeTempleReport,
  personal_activity: composePersonalActivity,
  pierrot_note: composePierrotNote,
};

export function composeDraft(input: ComposeInput): ComposedDraft {
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const content = COMPOSERS[input.format](input);
  const body = serializeEditorialContent(content);

  return {
    channelKey,
    format: input.format,
    body,
    content,
    sourceKeys: uniqueStrings(input.events.map((event) => event.identityKey)),
    sourceEventIds: input.events
      .map((event) => event.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  };
}
