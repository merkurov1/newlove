import {
  TEMPLE_DATE_LOCALES,
  type TempleLanguage,
} from '@/lib/i18n/config';
import type { TempleCopy } from '@/lib/i18n/temple';
import type { AbsolutionRecord } from './records';

/**
 * Versioned certificate view model.
 *
 * The database remains the source of truth: ticket number, display name,
 * burden key, language, design version and issue date are copied into this
 * view. A future redesign must add a new design version instead of rewriting
 * an already-issued record.
 */
export type AbsolutionCertificate = {
  id?: string;
  ceremonyId: string;
  certificateNumber: string;
  pilgrimName: string;
  burdenKey: string;
  language: TempleLanguage;
  designVersion: string;
  issuedAt: string;
};

export function certificateFromRecord(
  record: AbsolutionRecord
): AbsolutionCertificate {
  return {
    id: record.id,
    ceremonyId: record.completionKey,
    certificateNumber: record.ticketNumber,
    pilgrimName: record.displayName,
    burdenKey: record.burdenKey,
    language: record.language,
    designVersion: record.designVersion,
    issuedAt: record.issuedAt,
  };
}

export function burdenLabel(copy: TempleCopy, burdenKey: string): string {
  const options = copy.absolution.burdenOptions as Record<string, string>;

  return options[burdenKey] || burdenKey;
}

export function formatCertificateDate(
  issuedAt: string,
  language: TempleLanguage
): string {
  const date = new Date(issuedAt);

  if (Number.isNaN(date.getTime())) return '';

  const locale = TEMPLE_DATE_LOCALES[language] || TEMPLE_DATE_LOCALES.en;

  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
