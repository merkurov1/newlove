import {
  ABSOLUTION_PENDING_MAX_AGE_MS,
  ABSOLUTION_PENDING_STORAGE_KEY,
  clearPendingAbsolution,
  createAbsolutionCompletionKey,
  createLocalTicketNumber,
  readPendingAbsolution,
  updatePendingAbsolution,
  writePendingAbsolution,
  type PendingAbsolution,
} from '@/lib/absolution/pending';
import {
  ABSOLUTION_COMPLETION_KEY_PATTERN,
  ABSOLUTION_TICKET_PATTERN,
} from '@/lib/absolution/records';

function pending(overrides: Partial<PendingAbsolution> = {}): PendingAbsolution {
  return {
    version: 1,
    completionKey: 'completion-key-1234567890',
    ticketNumber: 'A1B2C3D4E5',
    burdenKey: 'envy',
    displayName: 'Alice',
    language: 'en',
    startedAt: new Date().toISOString(),
    publicStatus: 'pending',
    record: null,
    ...overrides,
  };
}

describe('Absolution local pending recovery', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('creates keys that satisfy the server contract', () => {
    expect(createAbsolutionCompletionKey()).toMatch(
      ABSOLUTION_COMPLETION_KEY_PATTERN
    );
    expect(createLocalTicketNumber()).toMatch(ABSOLUTION_TICKET_PATTERN);
  });

  it('round-trips a pending completion without confession text or identity', () => {
    const original = pending();

    writePendingAbsolution(original);

    expect(readPendingAbsolution()).toEqual(original);

    const stored = window.localStorage.getItem(ABSOLUTION_PENDING_STORAGE_KEY);
    expect(stored).not.toMatch(/confession|initData|access_token|identityKey/i);
  });

  it('updates the stored record after the server confirms persistence', () => {
    const original = pending();
    writePendingAbsolution(original);

    const record = {
      id: '22222222-2222-4222-8222-222222222222',
      completionKey: original.completionKey,
      ticketNumber: 'SERVER1234',
      burdenKey: 'envy' as const,
      displayName: 'Alice',
      schemaVersion: 1,
      issuedAt: '2026-11-30T10:00:00.000Z',
      identitySource: 'supabase' as const,
      language: 'en' as const,
      designVersion: 'absolution-v1',
    };

    const next = updatePendingAbsolution(original, {
      record,
      publicStatus: 'saved',
    });

    expect(next.record?.id).toBe(record.id);
    expect(readPendingAbsolution()).toMatchObject({
      record,
      publicStatus: 'saved',
    });
  });

  it('clears a pending completion when a new ritual starts', () => {
    writePendingAbsolution(pending());

    clearPendingAbsolution();

    expect(readPendingAbsolution()).toBeNull();
    expect(window.localStorage.getItem(ABSOLUTION_PENDING_STORAGE_KEY)).toBeNull();
  });

  it('does not recover an expired or tampered local copy', () => {
    writePendingAbsolution(
      pending({
        startedAt: new Date(
          Date.now() - ABSOLUTION_PENDING_MAX_AGE_MS - 1000
        ).toISOString(),
      })
    );

    expect(readPendingAbsolution()).toBeNull();

    window.localStorage.setItem(
      ABSOLUTION_PENDING_STORAGE_KEY,
      JSON.stringify({ ...pending(), burdenKey: 'free-form' })
    );

    expect(readPendingAbsolution()).toBeNull();
  });
});
