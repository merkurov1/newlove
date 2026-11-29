/**
 * Stable presentation constants shared by the composer, the parser and the
 * Telegram/admin renderers. Keeping these here avoids a composer <-> renderer
 * import cycle.
 */

import type { EditorialFormat } from './types';

export const PIERROT_SIGNATURE = '— Пьеро';

/**
 * Flow Selection is a compact list. The composer fits item titles, reasons and
 * links into this budget instead of letting validation reject an otherwise
 * source-grounded issue as "too long".
 */
export const FLOW_SELECTION_MAX_LENGTH = 1200;

export const FORMAT_LABELS: Record<EditorialFormat, string> = {
  daily_summary: 'Вечерний Перо',
  project_update: 'Пьеро · обновление проекта',
  flow_selection: 'Пьеро · выбор из Flow',
  temple_report: 'Пьеро · отчёт Храма',
  personal_activity: 'Пьеро · личная активность',
  pierrot_note: 'Пьеро · заметка',
};

/**
 * Labels used by drafts stored before the «Вечерний Перо» redesign. They are
 * still parsed and accepted so an already-reviewed draft keeps its meaning and
 * can be displayed without a migration.
 */
export const LEGACY_FORMAT_LABELS: Partial<Record<EditorialFormat, string>> = {
  daily_summary: 'Пьеро · сводка дня',
};
