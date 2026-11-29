/**
 * Database-editable template for the editorial Daily Summary.
 *
 * The template owns presentation only: block order, block enablement, section
 * headings and static phrases. Source facts, numbers, dates, links and the
 * decision whether a block has any eligible content are never moved here.
 *
 * A missing, unreachable or invalid database configuration resolves to the
 * built-in default below. The legacy block schema stays valid for already-stored
 * configs, while the composer renders the approved «Вечерний Перо» layout from
 * the optional `eveningDigest` object (or its built-in defaults when absent).
 */

import { normalizeEveningDigestTemplate, type EveningDigestTemplate } from './eveningDigest';

export const DAILY_SUMMARY_TEMPLATE_FORMAT = 'daily_summary';
export const DAILY_SUMMARY_TEMPLATE_SCHEMA_VERSION = 1;

export const DAILY_SUMMARY_BLOCK_TYPES = [
  'headline',
  'context',
  'flow',
  'temple',
  'projects',
  'observation',
  'sources',
] as const;

export type DailySummaryBlockType = (typeof DAILY_SUMMARY_BLOCK_TYPES)[number];

/**
 * Blocks that make the issue an editorial Daily Summary rather than an
 * arbitrary text. They may be reordered and restyled, but not removed or
 * disabled. Optional source blocks remain fully switchable.
 */
export const DAILY_SUMMARY_REQUIRED_BLOCKS = [
  'headline',
  'context',
  'observation',
  'sources',
] as const satisfies readonly DailySummaryBlockType[];

export type HeadlineBlock = {
  type: 'headline';
  enabled: boolean;
  level: 1 | 2 | 3;
  linkFlowHeadline: boolean;
};

export type ContextBlock = {
  type: 'context';
  enabled: boolean;
  prefix: string;
};

export type FlowBlock = {
  type: 'flow';
  enabled: boolean;
  heading: string;
  headingLevel: 1 | 2 | 3;
  maxItems: number;
  maxItemsWhenHeadlineLinked: number;
  defaultType: string;
  titleTemplate: string;
};

export type TempleBlock = {
  type: 'temple';
  enabled: boolean;
  heading: string;
  headingLevel: 1 | 2 | 3;
  /**
   * Kept for already-stored template compatibility. The metrics line is the
   * canonical `Храм сегодня: … · … · …` format and is no longer re-prefixed.
   */
  paragraphPrefix: string;
  factSeparator: string;
  sentenceEnd: string;
};

export type ProjectsBlock = {
  type: 'projects';
  enabled: boolean;
  heading: string;
  headingLevel: 1 | 2 | 3;
  maxItems: number;
  summaryPrefix: string;
  sentenceEnd: string;
};

export type ObservationBlock = {
  type: 'observation';
  enabled: boolean;
  prefix: string;
  multipleFacts: string;
  singleFact: string;
};

export type SourcesBlock = {
  type: 'sources';
  enabled: boolean;
  prefix: string;
  listSeparator: string;
  sourcesSuffix: string;
  periodPrefix: string;
  periodSeparator: string;
  timezoneSuffix: string;
};

export type DailySummaryTemplateBlock =
  | HeadlineBlock
  | ContextBlock
  | FlowBlock
  | TempleBlock
  | ProjectsBlock
  | ObservationBlock
  | SourcesBlock;

export type DailySummaryFallbackTitles = {
  flow: string;
  journal: string;
  temple: string;
  owner: string;
};

export type DailySummaryTemplate = {
  schemaVersion: 1;
  format: 'daily_summary';
  fallbackTitles: DailySummaryFallbackTitles;
  blocks: DailySummaryTemplateBlock[];
  /**
   * Optional copy/settings for the approved «Вечерний Перо» layout. Absent in
   * already-stored v1 configs, which then use the built-in evening defaults.
   */
  eveningDigest?: EveningDigestTemplate;
};

export const DEFAULT_DAILY_SUMMARY_TEMPLATE: DailySummaryTemplate = {
  schemaVersion: DAILY_SUMMARY_TEMPLATE_SCHEMA_VERSION,
  format: DAILY_SUMMARY_TEMPLATE_FORMAT,
  fallbackTitles: {
    flow: 'Новое в Flow',
    journal: 'Новый выпуск Journal',
    temple: 'Неделя в Храме',
    owner: 'Заметка о проекте',
  },
  blocks: [
    {
      type: 'headline',
      enabled: true,
      level: 1,
      linkFlowHeadline: true,
    },
    {
      type: 'context',
      enabled: true,
      prefix: 'Контекст: ',
    },
    {
      type: 'flow',
      enabled: true,
      heading: 'Flow',
      headingLevel: 2,
      maxItems: 3,
      maxItemsWhenHeadlineLinked: 2,
      defaultType: 'материал',
      titleTemplate: '«{title}»',
    },
    {
      type: 'temple',
      enabled: true,
      heading: 'Сегодня в Храме',
      headingLevel: 2,
      paragraphPrefix: 'За сегодня: ',
      factSeparator: ', ',
      sentenceEnd: '.',
    },
    {
      type: 'projects',
      enabled: true,
      heading: 'Проекты',
      headingLevel: 2,
      maxItems: 2,
      summaryPrefix: ': ',
      sentenceEnd: '.',
    },
    {
      type: 'observation',
      enabled: true,
      prefix: 'Наблюдение: ',
      multipleFacts:
        'это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.',
      singleFact:
        'одного события достаточно, чтобы отметить день, но не достаточно, чтобы делать вывод о динамике.',
    },
    {
      type: 'sources',
      enabled: true,
      prefix: 'Источники: ',
      listSeparator: ', ',
      sourcesSuffix: '.',
      periodPrefix: ' Период: ',
      periodSeparator: ' — ',
      timezoneSuffix: ' UTC.',
    },
  ],
};

export type DailySummaryTemplateResolution = {
  template: DailySummaryTemplate;
  source: 'database' | 'fallback';
  version: number;
  issues: string[];
  reason: string | null;
};

export type DailySummaryTemplateValidation =
  | { ok: true; template: DailySummaryTemplate; issues: [] }
  | { ok: false; template: DailySummaryTemplate; issues: string[] };

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;
const FORBIDDEN_TEMPLATE_CONTENT = [
  /bot\d{6,}:[A-Za-z0-9_-]{20,}/i,
  /service_role/i,
  /BEGIN [A-Z ]*PRIVATE KEY/,
  /https?:\/\//i,
  /\d/,
];

const MAX_HEADING_LENGTH = 80;
const MAX_PHRASE_LENGTH = 500;
const MAX_PREFIX_LENGTH = 120;
const MAX_TITLE_TEMPLATE_LENGTH = 120;
const MAX_TYPE_LENGTH = 40;
const MAX_SEPARATOR_LENGTH = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneDefaultTemplate(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

export function fallbackDailySummaryTemplate(
  reason: string,
  issues: readonly string[] = []
): DailySummaryTemplateResolution {
  return {
    template: cloneDefaultTemplate(),
    source: 'fallback',
    version: 0,
    issues: [...issues],
    reason,
  };
}

function hasForbiddenContent(value: string): boolean {
  return FORBIDDEN_TEMPLATE_CONTENT.some((pattern) => pattern.test(value));
}

function cleanLine(value: string): string {
  return value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();
}

function cleanPrefix(value: string): string {
  return value.replace(CONTROL_CHARACTERS, ' ');
}

function sanitizeLine(
  value: unknown,
  fallback: string,
  label: string,
  maxLength: number,
  issues: string[]
): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    issues.push(`${label} must be a string.`);
    return fallback;
  }

  const cleaned = cleanLine(value);

  if (!cleaned) {
    issues.push(`${label} must not be empty.`);
    return fallback;
  }

  if (cleaned.length > maxLength) {
    issues.push(`${label} is longer than ${maxLength} characters.`);
    return fallback;
  }

  if (hasForbiddenContent(cleaned)) {
    issues.push(`${label} contains a URL, secret, number or credential-like value.`);
    return fallback;
  }

  return cleaned;
}

function sanitizePrefix(value: unknown, fallback: string, label: string, issues: string[]): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    issues.push(`${label} must be a string.`);
    return fallback;
  }

  const cleaned = cleanPrefix(value);

  if (cleaned.length > MAX_PREFIX_LENGTH) {
    issues.push(`${label} is longer than ${MAX_PREFIX_LENGTH} characters.`);
    return fallback;
  }

  if (hasForbiddenContent(cleaned)) {
    issues.push(`${label} contains a URL, secret, number or credential-like value.`);
    return fallback;
  }

  return cleaned;
}

function sanitizeSeparator(
  value: unknown,
  fallback: string,
  label: string,
  issues: string[]
): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    issues.push(`${label} must be a string.`);
    return fallback;
  }

  const cleaned = cleanPrefix(value);

  if (cleaned.length > MAX_SEPARATOR_LENGTH) {
    issues.push(`${label} is longer than ${MAX_SEPARATOR_LENGTH} characters.`);
    return fallback;
  }

  if (hasForbiddenContent(cleaned)) {
    issues.push(`${label} contains a URL, secret, number or credential-like value.`);
    return fallback;
  }

  return cleaned;
}

function sanitizeLevel(
  value: unknown,
  fallback: 1 | 2 | 3,
  label: string,
  issues: string[]
): 1 | 2 | 3 {
  if (value === undefined) return fallback;

  if (value !== 1 && value !== 2 && value !== 3) {
    issues.push(`${label} must be 1, 2 or 3.`);
    return fallback;
  }

  return value;
}

function sanitizeLimit(value: unknown, fallback: number, label: string, issues: string[]): number {
  if (value === undefined) return fallback;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10) {
    issues.push(`${label} must be an integer between 0 and 10.`);
    return fallback;
  }

  return value;
}

function sanitizeBoolean(
  value: unknown,
  fallback: boolean,
  label: string,
  issues: string[]
): boolean {
  if (value === undefined) return fallback;

  if (typeof value !== 'boolean') {
    issues.push(`${label} must be a boolean.`);
    return fallback;
  }

  return value;
}

function sanitizeTitleTemplate(value: unknown, fallback: string, issues: string[]): string {
  const template = sanitizeLine(
    value,
    fallback,
    'flow.titleTemplate',
    MAX_TITLE_TEMPLATE_LENGTH,
    issues
  );

  if (!template.includes('{title}')) {
    issues.push('flow.titleTemplate must contain the {title} placeholder.');
    return fallback;
  }

  return template;
}

function parseHeadline(value: Record<string, unknown>, issues: string[]): HeadlineBlock {
  return {
    type: 'headline',
    enabled: sanitizeBoolean(value.enabled, true, 'headline.enabled', issues),
    level: sanitizeLevel(value.level, 1, 'headline.level', issues),
    linkFlowHeadline: sanitizeBoolean(
      value.linkFlowHeadline,
      true,
      'headline.linkFlowHeadline',
      issues
    ),
  };
}

function parseContext(value: Record<string, unknown>, issues: string[]): ContextBlock {
  return {
    type: 'context',
    enabled: sanitizeBoolean(value.enabled, true, 'context.enabled', issues),
    prefix: sanitizePrefix(value.prefix, 'Контекст: ', 'context.prefix', issues),
  };
}

function parseFlow(value: Record<string, unknown>, issues: string[]): FlowBlock {
  return {
    type: 'flow',
    enabled: sanitizeBoolean(value.enabled, true, 'flow.enabled', issues),
    heading: sanitizeLine(value.heading, 'Flow', 'flow.heading', MAX_HEADING_LENGTH, issues),
    headingLevel: sanitizeLevel(value.headingLevel, 2, 'flow.headingLevel', issues),
    maxItems: sanitizeLimit(value.maxItems, 3, 'flow.maxItems', issues),
    maxItemsWhenHeadlineLinked: sanitizeLimit(
      value.maxItemsWhenHeadlineLinked,
      2,
      'flow.maxItemsWhenHeadlineLinked',
      issues
    ),
    defaultType: sanitizeLine(
      value.defaultType,
      'материал',
      'flow.defaultType',
      MAX_TYPE_LENGTH,
      issues
    ),
    titleTemplate: sanitizeTitleTemplate(value.titleTemplate, '«{title}»', issues),
  };
}

function parseTemple(value: Record<string, unknown>, issues: string[]): TempleBlock {
  return {
    type: 'temple',
    enabled: sanitizeBoolean(value.enabled, true, 'temple.enabled', issues),
    heading: sanitizeLine(
      value.heading,
      'Сегодня в Храме',
      'temple.heading',
      MAX_HEADING_LENGTH,
      issues
    ),
    headingLevel: sanitizeLevel(value.headingLevel, 2, 'temple.headingLevel', issues),
    paragraphPrefix: sanitizePrefix(
      value.paragraphPrefix,
      'За сегодня: ',
      'temple.paragraphPrefix',
      issues
    ),
    factSeparator: sanitizeSeparator(value.factSeparator, ', ', 'temple.factSeparator', issues),
    sentenceEnd: sanitizeSeparator(value.sentenceEnd, '.', 'temple.sentenceEnd', issues),
  };
}

function parseProjects(value: Record<string, unknown>, issues: string[]): ProjectsBlock {
  return {
    type: 'projects',
    enabled: sanitizeBoolean(value.enabled, true, 'projects.enabled', issues),
    heading: sanitizeLine(value.heading, 'Проекты', 'projects.heading', MAX_HEADING_LENGTH, issues),
    headingLevel: sanitizeLevel(value.headingLevel, 2, 'projects.headingLevel', issues),
    maxItems: sanitizeLimit(value.maxItems, 2, 'projects.maxItems', issues),
    summaryPrefix: sanitizePrefix(value.summaryPrefix, ': ', 'projects.summaryPrefix', issues),
    sentenceEnd: sanitizeSeparator(value.sentenceEnd, '.', 'projects.sentenceEnd', issues),
  };
}

function parseObservation(value: Record<string, unknown>, issues: string[]): ObservationBlock {
  return {
    type: 'observation',
    enabled: sanitizeBoolean(value.enabled, true, 'observation.enabled', issues),
    prefix: sanitizePrefix(value.prefix, 'Наблюдение: ', 'observation.prefix', issues),
    multipleFacts: sanitizeLine(
      value.multipleFacts,
      'это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.',
      'observation.multipleFacts',
      MAX_PHRASE_LENGTH,
      issues
    ),
    singleFact: sanitizeLine(
      value.singleFact,
      'одного события достаточно, чтобы отметить день, но не достаточно, чтобы делать вывод о динамике.',
      'observation.singleFact',
      MAX_PHRASE_LENGTH,
      issues
    ),
  };
}

function parseSources(value: Record<string, unknown>, issues: string[]): SourcesBlock {
  return {
    type: 'sources',
    enabled: sanitizeBoolean(value.enabled, true, 'sources.enabled', issues),
    prefix: sanitizePrefix(value.prefix, 'Источники: ', 'sources.prefix', issues),
    listSeparator: sanitizeSeparator(value.listSeparator, ', ', 'sources.listSeparator', issues),
    sourcesSuffix: sanitizeSeparator(value.sourcesSuffix, '.', 'sources.sourcesSuffix', issues),
    periodPrefix: sanitizePrefix(value.periodPrefix, ' Период: ', 'sources.periodPrefix', issues),
    periodSeparator: sanitizeSeparator(
      value.periodSeparator,
      ' — ',
      'sources.periodSeparator',
      issues
    ),
    timezoneSuffix: sanitizePrefix(value.timezoneSuffix, ' UTC.', 'sources.timezoneSuffix', issues),
  };
}

function parseBlock(
  value: unknown,
  index: number,
  issues: string[]
): DailySummaryTemplateBlock | null {
  if (!isRecord(value)) {
    issues.push(`blocks[${index}] must be an object.`);
    return null;
  }

  const type = value.type;

  if (
    typeof type !== 'string' ||
    !DAILY_SUMMARY_BLOCK_TYPES.includes(type as DailySummaryBlockType)
  ) {
    issues.push(`blocks[${index}].type is not a supported block type.`);
    return null;
  }

  switch (type as DailySummaryBlockType) {
    case 'headline':
      return parseHeadline(value, issues);
    case 'context':
      return parseContext(value, issues);
    case 'flow':
      return parseFlow(value, issues);
    case 'temple':
      return parseTemple(value, issues);
    case 'projects':
      return parseProjects(value, issues);
    case 'observation':
      return parseObservation(value, issues);
    case 'sources':
      return parseSources(value, issues);
  }
}

function sanitizeFallbackTitles(value: unknown, issues: string[]): DailySummaryFallbackTitles {
  if (value !== undefined && !isRecord(value)) {
    issues.push('fallbackTitles must be an object.');
  }

  const source = isRecord(value) ? value : {};
  const fallback = DEFAULT_DAILY_SUMMARY_TEMPLATE.fallbackTitles;

  return {
    flow: sanitizeLine(
      source.flow,
      fallback.flow,
      'fallbackTitles.flow',
      MAX_HEADING_LENGTH,
      issues
    ),
    journal: sanitizeLine(
      source.journal,
      fallback.journal,
      'fallbackTitles.journal',
      MAX_HEADING_LENGTH,
      issues
    ),
    temple: sanitizeLine(
      source.temple,
      fallback.temple,
      'fallbackTitles.temple',
      MAX_HEADING_LENGTH,
      issues
    ),
    owner: sanitizeLine(
      source.owner,
      fallback.owner,
      'fallbackTitles.owner',
      MAX_HEADING_LENGTH,
      issues
    ),
  };
}

/**
 * Validates untrusted JSON from the database and returns a complete template.
 *
 * Any schema violation falls back to the entire built-in template rather than
 * merging a half-edited value set into a live issue. The returned `issues`
 * explain why without echoing secrets.
 */
export function normalizeDailySummaryTemplate(input: unknown): DailySummaryTemplateValidation {
  const issues: string[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      template: cloneDefaultTemplate(),
      issues: ['Template config must be a JSON object.'],
    };
  }

  if (
    input.schemaVersion !== undefined &&
    input.schemaVersion !== DAILY_SUMMARY_TEMPLATE_SCHEMA_VERSION
  ) {
    issues.push(`schemaVersion must be ${DAILY_SUMMARY_TEMPLATE_SCHEMA_VERSION}.`);
  }

  if (input.format !== undefined && input.format !== DAILY_SUMMARY_TEMPLATE_FORMAT) {
    issues.push(`format must be ${DAILY_SUMMARY_TEMPLATE_FORMAT}.`);
  }

  if (!Array.isArray(input.blocks)) {
    issues.push('blocks must be an array.');
  }

  const rawBlocks = Array.isArray(input.blocks) ? input.blocks : [];
  const parsed: DailySummaryTemplateBlock[] = [];
  const seen = new Set<DailySummaryBlockType>();

  rawBlocks.forEach((entry, index) => {
    const block = parseBlock(entry, index, issues);

    if (!block) return;

    if (seen.has(block.type)) {
      issues.push(`blocks contains more than one ${block.type} block.`);
      return;
    }

    seen.add(block.type);
    parsed.push(block);
  });

  for (const required of DAILY_SUMMARY_REQUIRED_BLOCKS) {
    if (!seen.has(required)) {
      issues.push(`Required block ${required} is missing.`);
    }
  }

  const disabledRequired = parsed
    .filter(
      (block) =>
        !block.enabled &&
        (DAILY_SUMMARY_REQUIRED_BLOCKS as readonly DailySummaryBlockType[]).includes(block.type)
    )
    .map((block) => block.type);

  if (disabledRequired.length > 0) {
    issues.push(`Required blocks cannot be disabled: ${disabledRequired.join(', ')}.`);
  }

  if (parsed.length === 0) {
    issues.push('blocks must contain at least one supported block.');
  }

  let eveningDigest: EveningDigestTemplate | undefined;

  if (input.eveningDigest !== undefined) {
    const evening = normalizeEveningDigestTemplate(input.eveningDigest);

    if (evening.ok) {
      eveningDigest = evening.template;
    } else {
      issues.push(...evening.issues.map((issue) => `eveningDigest: ${issue}`));
    }
  }

  const template: DailySummaryTemplate = {
    schemaVersion: DAILY_SUMMARY_TEMPLATE_SCHEMA_VERSION,
    format: DAILY_SUMMARY_TEMPLATE_FORMAT,
    fallbackTitles: sanitizeFallbackTitles(input.fallbackTitles, issues),
    blocks: parsed.length > 0 ? parsed : cloneDefaultTemplate().blocks,
    ...(eveningDigest ? { eveningDigest } : {}),
  };

  if (issues.length > 0) {
    return {
      ok: false,
      template: cloneDefaultTemplate(),
      issues: [...new Set(issues)],
    };
  }

  // Omitted optional blocks stay omitted: absence means the owner removed them
  // from the issue. Required blocks are already guaranteed to be present.
  return { ok: true, template, issues: [] };
}
