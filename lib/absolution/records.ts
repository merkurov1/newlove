/**
 * Shared contract for private Absolution certificates.
 *
 * This module is intentionally safe to import from the client: it contains
 * only the allowlisted burden keys, validation helpers and the wire shape of a
 * private record. It never contains identity resolution or database access.
 *
 * The private record deliberately stores the minimum needed to recreate the
 * user's own certificate:
 * - an opaque record id;
 * - a client idempotency (completion) key;
 * - a server-issued timestamp and ticket number;
 * - the burden enum key and certificate display-name snapshot;
 * - the server-derived identity namespace key and schema version.
 *
 * Free-form confession text, raw identity proof (Telegram initData, Supabase
 * tokens) and the rendered PNG are never part of this contract.
 */

import { TEMPLE_LANGUAGES, type TempleLanguage } from '@/lib/i18n/config';

export const ABSOLUTION_TABLE = 'temple_absolution_records';

export const ABSOLUTION_SCHEMA_VERSION = 1;

export const ABSOLUTION_DESIGN_VERSION = 'absolution-v1';

export const ABSOLUTION_BURDEN_KEYS = [
  'doomscroll',
  'envy',
  'crypto',
  'ai',
  'vanity',
  'wrath',
  'lust',
] as const;

export type AbsolutionBurdenKey = (typeof ABSOLUTION_BURDEN_KEYS)[number];

/** Client-generated key. It is an idempotency token, never an identity. */
export const ABSOLUTION_COMPLETION_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export const ABSOLUTION_MAX_DISPLAY_NAME_LENGTH = 120;
export const ABSOLUTION_MAX_BODY_BYTES = 4096;
export const ABSOLUTION_MAX_HISTORY_ITEMS = 50;

/** Server-issued ticket number, rendered with a leading `#` in the UI. */
export const ABSOLUTION_TICKET_PATTERN = /^[A-Z0-9]{6,16}$/;

/**
 * Public columns selected by the private API routes. `identity_key` and
 * `supabase_user_id` are intentionally absent from the wire response.
 */
export const ABSOLUTION_RECORD_SELECT =
  'id,completion_key,ticket_number,burden_key,display_name,schema_version,issued_at,identity_source,language,design_version';

export type AbsolutionRecordRow = {
  id: string;
  completion_key: string;
  ticket_number: string;
  burden_key: string;
  display_name: string;
  schema_version: number;
  issued_at: string;
  identity_source: 'supabase' | 'telegram';
  language: string;
  design_version: string;
};

export type AbsolutionRecord = {
  id: string;
  completionKey: string;
  ticketNumber: string;
  burdenKey: AbsolutionBurdenKey;
  displayName: string;
  schemaVersion: number;
  issuedAt: string;
  identitySource: 'supabase' | 'telegram';
  language: TempleLanguage;
  designVersion: string;
};

const BURDEN_KEY_SET = new Set<string>(ABSOLUTION_BURDEN_KEYS);

export function isAbsolutionBurdenKey(value: unknown): value is AbsolutionBurdenKey {
  return typeof value === 'string' && BURDEN_KEY_SET.has(value);
}

export function isTempleLanguage(value: unknown): value is TempleLanguage {
  return (
    typeof value === 'string' &&
    (TEMPLE_LANGUAGES as readonly string[]).includes(value)
  );
}

function languageFromValue(value: unknown): TempleLanguage {
  return isTempleLanguage(value) ? value : 'en';
}

function designVersionFromValue(value: unknown, schemaVersion: number): string {
  return typeof value === 'string' && value
    ? value
    : `absolution-v${schemaVersion}`;
}

export function normalizeAbsolutionCompletionKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  return ABSOLUTION_COMPLETION_KEY_PATTERN.test(trimmed) ? trimmed : null;
}

export function normalizeAbsolutionDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  // Collapse control characters and repeated whitespace, then bound the
  // display snapshot. This is a certificate label, not an identity proof.
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized || normalized.length > ABSOLUTION_MAX_DISPLAY_NAME_LENGTH) {
    return null;
  }

  return normalized;
}

export function absolutionRecordFromRow(
  row: AbsolutionRecordRow | Record<string, unknown> | null | undefined
): AbsolutionRecord | null {
  if (!row || typeof row !== 'object') return null;

  const value = row as Record<string, unknown>;

  if (
    typeof value.id !== 'string' ||
    typeof value.completion_key !== 'string' ||
    typeof value.ticket_number !== 'string' ||
    typeof value.display_name !== 'string' ||
    typeof value.issued_at !== 'string'
  ) {
    return null;
  }

  if (!isAbsolutionBurdenKey(value.burden_key)) return null;

  const identitySource =
    value.identity_source === 'telegram'
      ? 'telegram'
      : value.identity_source === 'supabase'
        ? 'supabase'
        : null;

  if (!identitySource) return null;

  const schemaVersion =
    typeof value.schema_version === 'number'
      ? value.schema_version
      : ABSOLUTION_SCHEMA_VERSION;

  return {
    id: value.id,
    completionKey: value.completion_key,
    ticketNumber: value.ticket_number,
    burdenKey: value.burden_key,
    displayName: value.display_name,
    schemaVersion,
    issuedAt: value.issued_at,
    identitySource,
    language: languageFromValue(value.language),
    designVersion: designVersionFromValue(
      value.design_version,
      schemaVersion
    ),
  };
}

/** The private API wire shape uses camelCase. */
export function absolutionRecordFromWire(
  row: Record<string, unknown> | null | undefined
): AbsolutionRecord | null {
  if (!row) return null;

  if (
    typeof row.id !== 'string' ||
    typeof row.completionKey !== 'string' ||
    typeof row.ticketNumber !== 'string' ||
    typeof row.displayName !== 'string' ||
    typeof row.issuedAt !== 'string'
  ) {
    return null;
  }

  if (!isAbsolutionBurdenKey(row.burdenKey)) return null;

  const identitySource =
    row.identitySource === 'telegram'
      ? 'telegram'
      : row.identitySource === 'supabase'
        ? 'supabase'
        : null;

  if (!identitySource) return null;

  const schemaVersion =
    typeof row.schemaVersion === 'number'
      ? row.schemaVersion
      : ABSOLUTION_SCHEMA_VERSION;

  return {
    id: row.id,
    completionKey: row.completionKey,
    ticketNumber: row.ticketNumber,
    burdenKey: row.burdenKey,
    displayName: row.displayName,
    schemaVersion,
    issuedAt: row.issuedAt,
    identitySource,
    language: languageFromValue(row.language),
    designVersion: designVersionFromValue(row.designVersion, schemaVersion),
  };
}
