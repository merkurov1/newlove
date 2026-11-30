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
  daily_summary: 'Вечерний Пьеро',
  project_update: 'Пьеро · обновление проекта',
  flow_selection: 'Пьеро · выбор из Flow',
  temple_report: 'Пьеро · отчёт Храма',
  personal_activity: 'Пьеро · личная активность',
  pierrot_note: 'Пьеро · заметка',
};

/**
 * Labels that were stored in historical Daily Summary bodies. They remain
 * accepted by the parser and presentation layer so old drafts keep opening,
 * rendering and editing without rewriting their bytes or hashes.
 */
export const LEGACY_FORMAT_LABELS: Partial<Record<EditorialFormat, readonly string[]>> = {
  daily_summary: ['Пьеро · сводка дня'],
};

export function acceptedFormatLabels(format: EditorialFormat): string[] {
  return [FORMAT_LABELS[format], ...(LEGACY_FORMAT_LABELS[format] ?? [])];
}

export function isAcceptedFormatLabel(format: EditorialFormat, value: string): boolean {
  return acceptedFormatLabels(format).includes(value.trim());
}
