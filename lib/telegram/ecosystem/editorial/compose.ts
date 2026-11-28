/**
 * Deterministic draft composition for the six approved formats.
 *
 * The composer is a strict template, not a free-writing model. Every fact it
 * prints comes from a normalized event payload. If a required fact is absent it
 * throws `ComposeError`; the pipeline records a blocked draft instead of
 * inventing text. The signature is always Pierrot's.
 */

import { EDITORIAL_CHANNEL_KEY, type EditorialEvent, type EditorialFormat } from './types';

export const PIERROT_SIGNATURE = '— Пьеро';

export const FORMAT_LABELS: Record<EditorialFormat, string> = {
  daily_summary: 'Пьеро · сводка дня',
  project_update: 'Пьеро · обновление проекта',
  flow_selection: 'Пьеро · выбор из Flow',
  temple_report: 'Пьеро · отчёт Храма',
  personal_activity: 'Пьеро · личная активность',
  pierrot_note: 'Пьеро · заметка',
};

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
  sourceKeys: string[];
  sourceEventIds: string[];
};

export type ComposeInput = {
  format: EditorialFormat;
  channelKey?: string;
  events: readonly EditorialEvent[];
  now: string;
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

function eventTitle(event: EditorialEvent): string {
  const direct = str(event.payload, ['title', 'headline', 'name', 'project']);

  if (direct) return direct;

  // A format label is not a new fact. It lets a metrics-only event lead a
  // summary when it is the strongest verified event of the day.
  if (event.source === 'temple' || event.source === 'vigil') return 'Неделя в Храме';
  if (event.source === 'flow') return 'Новое в Flow';
  if (event.source === 'journal') return 'Новый выпуск Journal';
  if (event.source === 'owner') return 'Заметка о проекте';

  throw new ComposeError('Source payload has no usable headline.', 'missing_fact');
}

function eventSummary(event: EditorialEvent): string {
  return (
    str(event.payload, ['summary', 'description', 'excerpt', 'detail', 'why']) ?? eventTitle(event)
  );
}

function eventUrl(event: EditorialEvent): string | null {
  return str(event.payload, ['url', 'sourceUrl', 'source_url', 'link']);
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function formatBlock(lines: readonly string[]): string {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function flowItems(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'flow');
}

function templeEvents(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'temple' || event.source === 'vigil');
}

function projectEvents(events: readonly EditorialEvent[]): EditorialEvent[] {
  return events.filter((event) => event.source === 'owner' || event.source === 'journal');
}

function composeDailySummary(input: ComposeInput): string {
  const events = [...input.events];

  if (events.length === 0) {
    throw new ComposeError('Daily Summary requires at least one event.', 'missing_fact');
  }

  const headline = events[0];
  const flow = flowItems(events).slice(0, 3);
  const temple = templeEvents(events).slice(0, 2);
  const projects = projectEvents(events).slice(0, 2);
  const lines: string[] = [FORMAT_LABELS.daily_summary, '', eventTitle(headline)];

  lines.push('', `Контекст: ${eventSummary(headline)}`);

  if (flow.length > 0) {
    lines.push('', 'Flow');

    for (const event of flow) {
      const title = eventTitle(event);
      const type = str(event.payload, ['type', 'kind']) ?? 'материал';
      const summary = str(event.payload, ['summary', 'description', 'excerpt']) ?? '';
      const url = eventUrl(event);
      const detail = summary && summary !== title ? ` — ${summary}` : '';
      const link = url ? ` ${url}` : '';

      lines.push(`— «${title}» (${type}):${detail}${link}`);
    }
  }

  if (temple.length > 0) {
    lines.push('', 'Храм');

    for (const event of temple) {
      const sparks = num(event.payload, ['sparks', 'sparkCount', 'acceptedSparks']);
      const participants = num(event.payload, ['participants', 'uniqueParticipants']);
      const rituals = list(event.payload, ['rituals', 'ritualLines']);
      const facts: string[] = [];

      if (sparks !== null) facts.push(`${sparks} искр`);
      if (participants !== null) facts.push(`${participants} устойчивых идентичностей`);
      if (rituals.length > 0) facts.push(`ритуалы: ${rituals.join(', ')}`);

      if (facts.length > 0) {
        lines.push(`— ${facts.join('; ')}.`);
      } else {
        lines.push(`— ${eventSummary(event)}.`);
      }
    }
  }

  if (projects.length > 0) {
    lines.push('', 'Проекты');

    for (const event of projects) {
      const title = eventTitle(event);
      const summary = str(event.payload, ['summary', 'detail', 'why']) ?? '';
      lines.push(`— ${title}${summary ? `: ${summary}` : ''}.`);
    }
  }

  const totalFacts = flow.length + temple.length + projects.length;

  lines.push(
    '',
    totalFacts > 1
      ? 'Наблюдение: это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.'
      : 'Наблюдение: одного события достаточно, чтобы отметить день, но не достаточно, чтобы делать вывод о динамике.'
  );

  const sources = uniqueStrings(events.map(sourceLabel));
  const start = str(headline.payload, ['windowStart']) ?? headline.occurredAt;
  const end = str(headline.payload, ['windowEnd']) ?? headline.occurredAt;

  lines.push(
    '',
    `Источники: ${sources.join(', ')}. Период: ${displayDate(start)} — ${displayDate(end)} UTC.`,
    PIERROT_SIGNATURE
  );

  return formatBlock(lines);
}

function composeProjectUpdate(input: ComposeInput): string {
  const event = input.events[0];

  if (!event) throw new ComposeError('Project Update requires an event.', 'missing_fact');

  const payload = event.payload;
  const project = requireStr(payload, ['project', 'projectName', 'product'], 'project');
  const change = requireStr(payload, ['change', 'title', 'summary'], 'change');
  const why = requireStr(payload, ['why', 'impact', 'significance'], 'why');
  const readerAction = str(payload, ['readerAction', 'whatYouCanDo', 'artifact']);
  const url = eventUrl(event);
  const lines = [
    FORMAT_LABELS.project_update,
    '',
    `Проект: ${project}`,
    `Что изменилось: ${change}`,
    `Почему это важно: ${why}`,
  ];

  if (readerAction) lines.push(`Что теперь можно: ${readerAction}`);
  if (url) lines.push(`Ссылка: ${url}`);

  lines.push(
    '',
    'Это событие отмечено как изменение в работе проекта, а не как обещание будущих функций.',
    '',
    `Источник: ${sourceLabel(event)}. Дата: ${displayDate(event.occurredAt)} UTC.`,
    PIERROT_SIGNATURE
  );

  return formatBlock(lines);
}

function composeFlowSelection(input: ComposeInput): string {
  const items = flowItems(input.events).slice(0, 4);
  const unique = uniqueStrings(items.map((event) => event.identityKey));
  const selected = unique
    .map((key) => items.find((event) => event.identityKey === key))
    .filter((event): event is EditorialEvent => Boolean(event));

  if (selected.length < 2) {
    throw new ComposeError('Flow Selection requires at least two items.', 'missing_fact');
  }

  const lines = [
    FORMAT_LABELS.flow_selection,
    '',
    'Выбор, а не зеркало ленты: несколько материалов с причиной прочитать каждый.',
    '',
  ];

  for (const event of selected) {
    const title = eventTitle(event);
    const type = str(event.payload, ['type', 'kind']) ?? 'материал';
    const why = requireStr(event.payload, ['why', 'summary', 'description', 'excerpt'], 'why');
    const url = eventUrl(event);

    lines.push(`— «${title}» (${type}): ${why}${url ? ` ${url}` : ''}`);
  }

  const common = str(selected[0].payload, ['common', 'selectionReason']);

  lines.push(
    '',
    common
      ? `Что общего: ${common}`
      : 'Что общего: эти материалы выбраны за конкретную мысль, а не за то, что вышли в одну ленту.',
    '',
    `Источники: ${uniqueStrings(selected.map(sourceLabel)).join(', ')}.`,
    PIERROT_SIGNATURE
  );

  return formatBlock(lines);
}

function composeTempleReport(input: ComposeInput): string {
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

  const lines = [
    FORMAT_LABELS.temple_report,
    '',
    `Период: ${displayDate(start)} — ${displayDate(end)} UTC.`,
  ];

  const vigilFacts: string[] = [`${sparks} искр`];

  if (participants !== null) vigilFacts.push(`${participants} устойчивых идентичностей`);
  if (returning !== null) vigilFacts.push(`${returning} вернулись более одного раза`);

  lines.push(`Vigil: ${vigilFacts.join(', ')}.`);

  if (rituals.length > 0) lines.push(`Ритуалы: ${rituals.join(', ')}.`);
  if (sessions !== null) {
    lines.push(
      telegramShare !== null
        ? `Сессии: ${sessions}; доля Telegram — ${telegramShare}.`
        : `Сессии: ${sessions}.`
    );
  }
  if (materials.length > 0) lines.push(`Новые материалы: ${materials.join(', ')}.`);

  lines.push(
    '',
    observation
      ? `Одно наблюдение: ${observation}`
      : 'Одно наблюдение: это срез ритма, а не доказательство роста.',
    '',
    'Методика: псевдонимные идентичности, не «люди»; период — семь полных суток UTC; приватное содержание ритуалов не публикуется. Счётчики описывают действия и сессии, а не людей в канале.',
    PIERROT_SIGNATURE
  );

  return formatBlock(lines);
}

function composePersonalActivity(input: ComposeInput): string {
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

  const lines = [
    FORMAT_LABELS.personal_activity,
    '',
    `Антон опубликовал «${title}» — ${type}, ${displayDate(event.occurredAt)} UTC.`,
  ];

  if (summary) lines.push('', summary);
  if (url) lines.push('', `Ссылка: ${url}`);

  lines.push(
    '',
    observation
      ? `Наблюдение: ${observation}`
      : 'Наблюдение: это собственная публикация Антона; Пьеро только отмечает её и не говорит от его имени.',
    '',
    `Источник: ${sourceLabel(event)}.`,
    PIERROT_SIGNATURE
  );

  return formatBlock(lines);
}

function composePierrotNote(input: ComposeInput): string {
  const event = input.events[0];

  if (!event) throw new ComposeError('Pierrot Note requires an event.', 'missing_fact');

  const title = eventTitle(event);
  const facts = list(event.payload, ['facts', 'observations', 'points']);
  const observation = requireStr(event.payload, ['observation', 'thesis'], 'observation');
  const trigger = str(event.payload, ['trigger', 'triggerKind']) ?? event.eventKind;

  if (facts.length === 0) {
    throw new ComposeError('Pierrot Note requires at least one source fact.', 'missing_fact');
  }

  const lines = [
    FORMAT_LABELS.pierrot_note,
    '',
    title,
    '',
    ...facts.map((fact) => `— ${fact}`),
    '',
    `Наблюдение Пьеро: ${observation}`,
    '',
    `Повод: ${trigger}. Это редакционная интерпретация, а не попытка говорить за Антона.`,
    `Источник: ${sourceLabel(event)}. Дата: ${displayDate(event.occurredAt)} UTC.`,
    PIERROT_SIGNATURE,
  ];

  return formatBlock(lines);
}

const COMPOSERS: Record<EditorialFormat, (input: ComposeInput) => string> = {
  daily_summary: composeDailySummary,
  project_update: composeProjectUpdate,
  flow_selection: composeFlowSelection,
  temple_report: composeTempleReport,
  personal_activity: composePersonalActivity,
  pierrot_note: composePierrotNote,
};

export function composeDraft(input: ComposeInput): ComposedDraft {
  const channelKey = input.channelKey ?? EDITORIAL_CHANNEL_KEY;
  const body = COMPOSERS[input.format](input);

  return {
    channelKey,
    format: input.format,
    body,
    sourceKeys: uniqueStrings(input.events.map((event) => event.identityKey)),
    sourceEventIds: input.events
      .map((event) => event.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  };
}
