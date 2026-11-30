import {
  ABSOLUTION_MAX_DISPLAY_NAME_LENGTH,
  isAbsolutionBurdenKey,
  isTempleLanguage,
  normalizeAbsolutionCompletionKey,
  type AbsolutionRecord,
} from './records';

/**
 * Local recovery copy for an Absolution ceremony.
 *
 * This is deliberately local-only and short-lived. It lets a refresh, a
 * backgrounded Mini App or a transient network failure recover the same
 * completion key (and therefore the same server record) without repeating the
 * ritual. It is never presented as cross-device persistence and it is cleared
 * when a new absolution starts.
 *
 * It stores only what the certificate itself shows: the display name, the
 * selected burden enum key, the ticket and the idempotency key. No confession
 * text, identity proof or rendered PNG is written here.
 */
export const ABSOLUTION_PENDING_STORAGE_KEY = 'temple:absolution:pending:v1';
export const ABSOLUTION_PENDING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type AbsolutionPublicTraceStatus = 'pending' | 'saved' | 'failed';

export type PendingAbsolution = {
  version: 1;
  completionKey: string;
  ticketNumber: string;
  burdenKey: string;
  displayName: string;
  language: string;
  startedAt: string;
  publicStatus: AbsolutionPublicTraceStatus;
  record: AbsolutionRecord | null;
};

function isStoredRecord(value: unknown): value is AbsolutionRecord {
  if (!value || typeof value !== 'object') return false;

  const record = value as Record<string, unknown>;

  return (
    typeof record.id === 'string' &&
    typeof record.completionKey === 'string' &&
    typeof record.ticketNumber === 'string' &&
    typeof record.displayName === 'string' &&
    typeof record.issuedAt === 'string' &&
    typeof record.schemaVersion === 'number' &&
    isTempleLanguage(record.language) &&
    typeof record.designVersion === 'string' &&
    (record.identitySource === 'supabase' || record.identitySource === 'telegram') &&
    isAbsolutionBurdenKey(record.burdenKey)
  );
}

export function createAbsolutionCompletionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(24);

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createLocalTicketNumber(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

export function writePendingAbsolution(pending: PendingAbsolution): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(
      ABSOLUTION_PENDING_STORAGE_KEY,
      JSON.stringify(pending)
    );
  } catch {
    // A blocked localStorage must not block the ceremony. The server record is
    // still created when the network and identity are available.
  }
}

export function clearPendingAbsolution(): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(ABSOLUTION_PENDING_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function readPendingAbsolution(now: number = Date.now()): PendingAbsolution | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(ABSOLUTION_PENDING_STORAGE_KEY);

    if (!raw) return null;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const completionKey = normalizeAbsolutionCompletionKey(parsed.completionKey);

    if (!completionKey || parsed.version !== 1) {
      clearPendingAbsolution();
      return null;
    }

    if (
      typeof parsed.ticketNumber !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      parsed.displayName.length === 0 ||
      parsed.displayName.length > ABSOLUTION_MAX_DISPLAY_NAME_LENGTH ||
      typeof parsed.startedAt !== 'string' ||
      !isAbsolutionBurdenKey(parsed.burdenKey)
    ) {
      clearPendingAbsolution();
      return null;
    }

    const startedAtMs = Date.parse(parsed.startedAt);

    if (!Number.isFinite(startedAtMs) || now - startedAtMs > ABSOLUTION_PENDING_MAX_AGE_MS) {
      clearPendingAbsolution();
      return null;
    }

    const publicStatus: AbsolutionPublicTraceStatus =
      parsed.publicStatus === 'saved'
        ? 'saved'
        : parsed.publicStatus === 'failed'
          ? 'failed'
          : 'pending';

    return {
      version: 1,
      completionKey,
      ticketNumber: parsed.ticketNumber,
      burdenKey: parsed.burdenKey,
      displayName: parsed.displayName,
      language: isTempleLanguage(parsed.language) ? parsed.language : 'en',
      startedAt: parsed.startedAt,
      publicStatus,
      record: isStoredRecord(parsed.record) ? parsed.record : null,
    };
  } catch {
    clearPendingAbsolution();
    return null;
  }
}

export function updatePendingAbsolution(
  pending: PendingAbsolution,
  patch: Partial<Omit<PendingAbsolution, 'version'>>
): PendingAbsolution {
  const next: PendingAbsolution = { ...pending, ...patch, version: 1 };

  writePendingAbsolution(next);

  return next;
}
