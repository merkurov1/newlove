/**
 * «Вечерний Перо» — the approved Daily Summary layout.
 *
 * The layout has one technical responsibility: turn the already-selected
 * verified events into three recurring sections (Pierrot commentary, Today in
 * Flow, Temple) plus an optional hero photo taken from the Flow originals. It
 * never invents a fact, a link, a metric or an image.
 *
 * All copy and the small presentation settings live in an optional
 * `eveningDigest` object inside the existing database-editable Daily Summary
 * template. The code owns block order, data selection and rendering; the
 * database owns wording, headings and item limits.
 */

import { safeTelegramHref, type EditorialBlock } from './presentation';
import {
  buildTempleTodayFacts,
  isTempleDailyEvent,
  parseTempleDailyPayload,
  templeEventDay,
  TEMPLE_TODAY_SEPARATOR,
} from './templeDaily';
import type { EditorialEvent, EditorialMedia } from './types';

export const EVENING_DIGEST_SCHEMA_VERSION = 1;

export const EVENING_DIGEST_TITLE = 'Вечерний Перо';
export const EVENING_DIGEST_SUBTITLE = 'Ежедневные хроники';

export type EveningDigestHeadingLevel = 2 | 3;

export type EveningDigestTemplate = {
  schemaVersion: 1;
  title: string;
  subtitle: string;
  commentary: {
    heading: string;
    headingLevel: EveningDigestHeadingLevel;
    /** Static editorial line used only when the sources contain no observation. */
    fallback: string;
    /** Optional prefix before a source observation, for example `Мой комментарий: `. */
    prefix: string;
  };
  flow: {
    heading: string;
    headingLevel: EveningDigestHeadingLevel;
    maxItems: number;
    titleTemplate: string;
  };
  temple: {
    heading: string;
    headingLevel: EveningDigestHeadingLevel;
    /** Shown only when the source explicitly reports that daily metrics are unavailable. */
    unavailable: string;
  };
  hero: {
    enabled: boolean;
    /** Fixed at one by design; kept in the config so the invariant is explicit. */
    maxItems: 1;
  };
};

export const DEFAULT_EVENING_DIGEST_TEMPLATE: EveningDigestTemplate = {
  schemaVersion: EVENING_DIGEST_SCHEMA_VERSION,
  title: EVENING_DIGEST_TITLE,
  subtitle: EVENING_DIGEST_SUBTITLE,
  commentary: {
    heading: 'Комментарий Пьеро',
    headingLevel: 2,
    fallback:
      'Собрал то, что показалось важным за день. Это не отчёт о результате и не рейтинг, а срез наблюдений; подробности и первоисточники — по ссылкам ниже.',
    prefix: '',
  },
  flow: {
    heading: 'Сегодня в Flow',
    headingLevel: 2,
    maxItems: 4,
    titleTemplate: '«{title}»',
  },
  temple: {
    heading: 'Храм',
    headingLevel: 2,
    unavailable: 'Метрики Храма сегодня недоступны: источник не ответил.',
  },
  hero: {
    enabled: true,
    maxItems: 1,
  },
};

export type EveningDigestValidation =
  | { ok: true; template: EveningDigestTemplate; issues: [] }
  | { ok: false; template: EveningDigestTemplate; issues: string[] };

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;
const FORBIDDEN_COPY = [/bot\d{6,}:[A-Za-z0-9_-]{20,}/i, /service_role/i, /https?:\/\//i, /\d/];
const NON_IMAGE_MEDIA_EXTENSION =
  /\.(?:mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav|ogg|oga|flac|pdf|zip)$/iu;
const GENERATED_MEDIA_FLAGS = [
  'generated',
  'synthetic',
  'placeholder',
  'isGeneratedCard',
  'is_generated_card',
] as const;

const MAX_TITLE_LENGTH = 80;
const MAX_HEADING_LENGTH = 80;
const MAX_COPY_LENGTH = 400;
const MAX_PREFIX_LENGTH = 120;
const MAX_TITLE_TEMPLATE_LENGTH = 120;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneDefault(): EveningDigestTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_EVENING_DIGEST_TEMPLATE)) as EveningDigestTemplate;
}

function cleanText(value: string): string {
  return value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeText(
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

  const cleaned = cleanText(value);

  if (!cleaned) {
    issues.push(`${label} must not be empty.`);
    return fallback;
  }

  if (cleaned.length > maxLength) {
    issues.push(`${label} is longer than ${maxLength} characters.`);
    return fallback;
  }

  if (FORBIDDEN_COPY.some((pattern) => pattern.test(cleaned))) {
    issues.push(`${label} contains a URL, secret or number.`);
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

  const cleaned = value.replace(CONTROL_CHARACTERS, ' ');

  if (cleaned.length > MAX_PREFIX_LENGTH) {
    issues.push(`${label} is longer than ${MAX_PREFIX_LENGTH} characters.`);
    return fallback;
  }

  if (FORBIDDEN_COPY.some((pattern) => pattern.test(cleaned))) {
    issues.push(`${label} contains a URL, secret or number.`);
    return fallback;
  }

  return cleaned;
}

function sanitizeHeadingLevel(
  value: unknown,
  fallback: EveningDigestHeadingLevel,
  label: string,
  issues: string[]
): EveningDigestHeadingLevel {
  if (value === undefined) return fallback;

  if (value !== 2 && value !== 3) {
    issues.push(`${label} must be 2 or 3.`);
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

/**
 * Validates the optional database copy for the evening layout. Any invalid
 * value returns the complete built-in template, never a half-applied config.
 */
export function normalizeEveningDigestTemplate(input: unknown): EveningDigestValidation {
  const issues: string[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      template: cloneDefault(),
      issues: ['eveningDigest must be a JSON object.'],
    };
  }

  if (input.schemaVersion !== undefined && input.schemaVersion !== EVENING_DIGEST_SCHEMA_VERSION) {
    issues.push(`schemaVersion must be ${EVENING_DIGEST_SCHEMA_VERSION}.`);
  }

  const commentary = isRecord(input.commentary) ? input.commentary : {};
  const flow = isRecord(input.flow) ? input.flow : {};
  const temple = isRecord(input.temple) ? input.temple : {};
  const hero = isRecord(input.hero) ? input.hero : {};
  const defaults = DEFAULT_EVENING_DIGEST_TEMPLATE;

  if (input.commentary !== undefined && !isRecord(input.commentary)) {
    issues.push('commentary must be an object.');
  }
  if (input.flow !== undefined && !isRecord(input.flow)) {
    issues.push('flow must be an object.');
  }
  if (input.temple !== undefined && !isRecord(input.temple)) {
    issues.push('temple must be an object.');
  }
  if (input.hero !== undefined && !isRecord(input.hero)) {
    issues.push('hero must be an object.');
  }

  const template: EveningDigestTemplate = {
    schemaVersion: EVENING_DIGEST_SCHEMA_VERSION,
    title: sanitizeText(input.title, defaults.title, 'title', MAX_TITLE_LENGTH, issues),
    subtitle: sanitizeText(input.subtitle, defaults.subtitle, 'subtitle', MAX_TITLE_LENGTH, issues),
    commentary: {
      heading: sanitizeText(
        commentary.heading,
        defaults.commentary.heading,
        'commentary.heading',
        MAX_HEADING_LENGTH,
        issues
      ),
      headingLevel: sanitizeHeadingLevel(
        commentary.headingLevel,
        defaults.commentary.headingLevel,
        'commentary.headingLevel',
        issues
      ),
      fallback: sanitizeText(
        commentary.fallback,
        defaults.commentary.fallback,
        'commentary.fallback',
        MAX_COPY_LENGTH,
        issues
      ),
      prefix: sanitizePrefix(
        commentary.prefix,
        defaults.commentary.prefix,
        'commentary.prefix',
        issues
      ),
    },
    flow: {
      heading: sanitizeText(
        flow.heading,
        defaults.flow.heading,
        'flow.heading',
        MAX_HEADING_LENGTH,
        issues
      ),
      headingLevel: sanitizeHeadingLevel(
        flow.headingLevel,
        defaults.flow.headingLevel,
        'flow.headingLevel',
        issues
      ),
      maxItems: sanitizeLimit(flow.maxItems, defaults.flow.maxItems, 'flow.maxItems', issues),
      titleTemplate: sanitizeText(
        flow.titleTemplate,
        defaults.flow.titleTemplate,
        'flow.titleTemplate',
        MAX_TITLE_TEMPLATE_LENGTH,
        issues
      ),
    },
    temple: {
      heading: sanitizeText(
        temple.heading,
        defaults.temple.heading,
        'temple.heading',
        MAX_HEADING_LENGTH,
        issues
      ),
      headingLevel: sanitizeHeadingLevel(
        temple.headingLevel,
        defaults.temple.headingLevel,
        'temple.headingLevel',
        issues
      ),
      unavailable: sanitizeText(
        temple.unavailable,
        defaults.temple.unavailable,
        'temple.unavailable',
        MAX_COPY_LENGTH,
        issues
      ),
    },
    hero: {
      enabled: sanitizeBoolean(hero.enabled, defaults.hero.enabled, 'hero.enabled', issues),
      maxItems: 1,
    },
  };

  if (!template.flow.titleTemplate.includes('{title}')) {
    issues.push('flow.titleTemplate must contain the {title} placeholder.');
  }

  if (issues.length > 0) {
    return { ok: false, template: cloneDefault(), issues: [...new Set(issues)] };
  }

  return { ok: true, template, issues: [] };
}

/** Never throws: an absent or damaged database value resolves to the built-in copy. */
export function resolveEveningDigestTemplate(value: unknown): EveningDigestTemplate {
  if (value === undefined || value === null) return cloneDefault();

  const validation = normalizeEveningDigestTemplate(value);

  return validation.ok ? validation.template : cloneDefault();
}

function payloadString(payload: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = payload[key];

    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }

  return null;
}

function withoutBareLinks(value: string): string {
  return value
    .replace(/https?:\/\/[^\s<>"')\]]+/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function eventTitle(event: EditorialEvent): string {
  return (
    payloadString(event.payload, ['title', 'headline', 'name']) ??
    (event.source === 'flow' ? 'Публикация Flow' : 'Материал')
  );
}

function eventOriginalUrl(event: EditorialEvent): string | null {
  return safeTelegramHref(payloadString(event.payload, ['url', 'sourceUrl', 'source_url', 'link']));
}

function displayType(event: EditorialEvent): string | null {
  return payloadString(event.payload, ['type', 'kind']);
}

function applyTitleTemplate(titleTemplate: string, title: string): string {
  return titleTemplate.split('{title}').join(title);
}

function isGeneratedMedia(entry: Record<string, unknown>): boolean {
  return GENERATED_MEDIA_FLAGS.some((flag) => entry[flag] === true);
}

function mediaMime(entry: Record<string, unknown>): string {
  return payloadString(entry, ['mime', 'mimeType', 'mime_type'])?.toLowerCase() ?? '';
}

function urlLooksLikeNonImage(url: string): boolean {
  try {
    return NON_IMAGE_MEDIA_EXTENSION.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function mediaIsPhoto(entry: Record<string, unknown>): boolean {
  if (isGeneratedMedia(entry)) return false;

  const kind = payloadString(entry, ['kind', 'type', 'mediaType'])?.toLowerCase() ?? '';
  const mime = mediaMime(entry);

  // An explicit non-photo kind wins: a video thumbnail is not the original
  // publication photo even if its own MIME type is an image format.
  if (kind && !['photo', 'image', 'picture', 'фото', 'изображение'].includes(kind)) {
    return false;
  }

  // An explicit MIME type is more trustworthy than a filename.
  if (mime) return mime.startsWith('image/');

  return true;
}

function mediaEntry(value: unknown): EditorialMedia | null {
  if (typeof value === 'string') {
    const url = safeTelegramHref(value);

    return url && !urlLooksLikeNonImage(url) ? { kind: 'photo', url } : null;
  }

  if (!isRecord(value) || !mediaIsPhoto(value)) return null;

  const url = safeTelegramHref(
    value.url ??
      value.public_url ??
      value.publicUrl ??
      value.image_url ??
      value.imageUrl ??
      value.src
  );

  if (!url) return null;

  const mime = mediaMime(value);

  // A video, audio or document URL is not an original photo even when the
  // source record omitted its type. An explicit image MIME type wins.
  if (!mime && urlLooksLikeNonImage(url)) return null;

  const alt = payloadString(value, ['alt', 'alt_text', 'altText', 'caption', 'description']);

  return { kind: 'photo', url, ...(alt ? { alt } : {}) };
}

/**
 * Reads only media that was attached to the Flow publication itself. Link
 * previews, generated OG cards and video thumbnails are deliberately absent:
 * the digest must never present an invented or externally generated image as
 * original media.
 */
export function extractOriginalEventMedia(event: EditorialEvent): EditorialMedia[] {
  if (event.source !== 'flow') return [];

  const payload = event.payload;
  const media: EditorialMedia[] = [];

  for (const key of ['media', 'images', 'photos', 'attachments']) {
    const value = payload[key];

    if (!Array.isArray(value)) continue;

    for (const entry of value) {
      const normalized = mediaEntry(entry);

      if (normalized) media.push(normalized);
    }
  }

  for (const key of [
    'image',
    'imageUrl',
    'image_url',
    'photo',
    'photoUrl',
    'photo_url',
    'public_url',
    'publicUrl',
    'mediaUrl',
    'media_url',
    'src',
  ]) {
    const normalized = mediaEntry(payload[key]);

    if (normalized) media.push(normalized);
  }

  const seen = new Set<string>();

  return media.filter((entry) => {
    if (seen.has(entry.url)) return false;

    seen.add(entry.url);
    return true;
  });
}

function utcDay(value: string): string | null {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

function flowEvents(
  events: readonly EditorialEvent[],
  template: EveningDigestTemplate,
  now?: string
): EditorialEvent[] {
  if (template.flow.maxItems <= 0) return [];

  const seen = new Set<string>();
  const selected: EditorialEvent[] = [];
  const currentDay = now ? utcDay(now) : null;

  for (const event of events) {
    if (event.source !== 'flow') continue;
    if (!eventOriginalUrl(event)) continue;
    // «Сегодня в Flow» is the current UTC day, not an arbitrary 24-hour tail
    // that may cross midnight and put yesterday's item under today's heading.
    if (currentDay && utcDay(event.occurredAt) !== currentDay) continue;

    const key = event.identityKey || `${event.sourceId}:${eventTitle(event)}`;

    if (seen.has(key)) continue;

    seen.add(key);
    selected.push(event);

    if (selected.length >= template.flow.maxItems) break;
  }

  return selected;
}

function commentaryText(
  events: readonly EditorialEvent[],
  template: EveningDigestTemplate
): string {
  for (const event of events) {
    const raw = payloadString(event.payload, [
      'observation',
      'commentary',
      'pierrotCommentary',
      'pierrot_commentary',
    ]);

    if (!raw) continue;

    const text = withoutBareLinks(raw);

    if (text) return `${template.commentary.prefix}${text}`;
  }

  return template.commentary.fallback;
}

function currentTempleEvent(events: readonly EditorialEvent[], now: string): EditorialEvent | null {
  const nowMs = Date.parse(now);

  if (!Number.isFinite(nowMs)) return null;

  const day = new Date(nowMs).toISOString().slice(0, 10);

  return events.find((event) => isTempleDailyEvent(event) && templeEventDay(event) === day) ?? null;
}

function templeBlocks(event: EditorialEvent, template: EveningDigestTemplate): EditorialBlock[] {
  const snapshot = parseTempleDailyPayload(event.payload);

  if (!snapshot) return [];

  if (!snapshot.dailyAvailable) {
    return [
      { kind: 'heading', level: template.temple.headingLevel, text: template.temple.heading },
      { kind: 'paragraph', text: template.temple.unavailable },
    ];
  }

  const facts = buildTempleTodayFacts(snapshot);

  if (facts.length === 0) {
    return [
      { kind: 'heading', level: template.temple.headingLevel, text: template.temple.heading },
      { kind: 'paragraph', text: template.temple.unavailable },
    ];
  }

  return [
    { kind: 'heading', level: template.temple.headingLevel, text: template.temple.heading },
    {
      kind: 'paragraph',
      text: `Храм сегодня: ${facts.join(TEMPLE_TODAY_SEPARATOR)}.`,
    },
  ];
}

export type EveningDigestInput = {
  events: readonly EditorialEvent[];
  now: string;
  template?: EveningDigestTemplate;
};

export type EveningDigestComposition = {
  blocks: EditorialBlock[];
  media: EditorialMedia[];
  flowEvents: EditorialEvent[];
  templeEvent: EditorialEvent | null;
};

/**
 * Builds the approved block order:
 *   title → subtitle → Pierrot commentary → Today in Flow → Temple → signature.
 * The signature is appended by the canonical content serializer, not here.
 */
export function buildEveningDigest(input: EveningDigestInput): EveningDigestComposition {
  const template = input.template ?? DEFAULT_EVENING_DIGEST_TEMPLATE;
  const selectedFlow = flowEvents(input.events, template, input.now);
  const temple = currentTempleEvent(input.events, input.now);
  const blocks: EditorialBlock[] = [
    { kind: 'heading', level: 1, text: template.title },
    { kind: 'paragraph', text: template.subtitle },
    {
      kind: 'heading',
      level: template.commentary.headingLevel,
      text: template.commentary.heading,
    },
    { kind: 'paragraph', text: commentaryText(input.events, template) },
  ];

  if (selectedFlow.length > 0) {
    blocks.push({
      kind: 'heading',
      level: template.flow.headingLevel,
      text: template.flow.heading,
    });

    for (const event of selectedFlow) {
      const url = eventOriginalUrl(event);

      if (!url) continue;

      const type = displayType(event);

      blocks.push({
        kind: 'material',
        title: applyTitleTemplate(template.flow.titleTemplate, eventTitle(event)),
        ...(type ? { meta: type } : {}),
        link: { url },
      });
    }
  }

  if (temple) blocks.push(...templeBlocks(temple, template));

  const hero =
    template.hero.enabled && selectedFlow.length > 0
      ? (extractOriginalEventMedia(selectedFlow[0])[0] ??
        selectedFlow
          .slice(1)
          .map((event) => extractOriginalEventMedia(event)[0])
          .find((entry): entry is EditorialMedia => Boolean(entry)) ??
        null)
      : null;

  return {
    blocks,
    media: hero ? [hero] : [],
    flowEvents: selectedFlow,
    templeEvent: temple,
  };
}

/**
 * Deterministic hero selection used by tests and callers that only need the
 * media payload. It is always at most one photo from the selected Flow items.
 */
export function selectEveningDigestHeroMedia(
  events: readonly EditorialEvent[],
  template: EveningDigestTemplate = DEFAULT_EVENING_DIGEST_TEMPLATE,
  now?: string
): EditorialMedia[] {
  if (!template.hero.enabled) return [];

  const selected = flowEvents(events, template, now);

  for (const event of selected) {
    const [first] = extractOriginalEventMedia(event);

    if (first) return [first];
  }

  return [];
}
