import {
  burdenLabel,
  certificateFromRecord,
  formatCertificateDate,
} from '../certificate';
import type { AbsolutionRecord } from '../records';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

const record: AbsolutionRecord = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  completionKey: '11111111-1111-4111-8111-111111111111',
  ticketNumber: 'A1B2C3D4E5',
  burdenKey: 'doomscroll',
  displayName: 'Pilgrim',
  schemaVersion: 1,
  issuedAt: '2026-11-30T12:00:00.000Z',
  identitySource: 'telegram',
  language: 'fr',
  designVersion: 'absolution-v1',
};

describe('Absolution historical certificate view', () => {
  it('reproduces every stored certificate field', () => {
    expect(certificateFromRecord(record)).toEqual({
      id: record.id,
      ceremonyId: record.completionKey,
      certificateNumber: record.ticketNumber,
      pilgrimName: record.displayName,
      burdenKey: record.burdenKey,
      language: 'fr',
      designVersion: 'absolution-v1',
      issuedAt: record.issuedAt,
    });
  });

  it('uses the stored burden key for the stored language', () => {
    expect(burdenLabel(TEMPLE_COPY.fr, 'doomscroll')).toBe(
      TEMPLE_COPY.fr.absolution.burdenOptions.doomscroll
    );
    expect(burdenLabel(TEMPLE_COPY.es, 'doomscroll')).toBe(
      TEMPLE_COPY.es.absolution.burdenOptions.doomscroll
    );
    expect(burdenLabel(TEMPLE_COPY.en, 'unknown_key')).toBe('unknown_key');
  });

  it('formats the original issue date in the stored locale', () => {
    expect(formatCertificateDate(record.issuedAt, 'en')).toContain('2026');
    expect(formatCertificateDate(record.issuedAt, 'fr')).toContain('2026');
    expect(formatCertificateDate('not-a-date', 'en')).toBe('');
  });
});
