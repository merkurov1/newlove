/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { hashFingerprint } from '../fingerprint';
import { applyEditorialReview } from '../review';
import { validateDraftForApproval } from '../verify';
import { allSourceEvents, draftFor, normalized, NOW } from '../testing/fixtures';
import type { EditorialDraft } from '../types';

const OWNER = 42;

/**
 * Representative of the short daily report the owner approved. It deliberately
 * has no format label and is far below the former 700-character minimum.
 */
const SHORT_DAILY_REPORT = [
  'Короткая сводка дня: тихий день в Flow и Храме.',
  '',
  'Наблюдение: это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.',
  '',
  '— Пьеро',
].join('\n');

function shortDraft(overrides: Partial<EditorialDraft> = {}): EditorialDraft {
  const base = draftFor('daily_summary');
  const hash = hashFingerprint(SHORT_DAILY_REPORT);

  return {
    ...base,
    body: SHORT_DAILY_REPORT,
    bodyHash: hash,
    fingerprint: hash,
    validation: {
      ok: true,
      checkedAt: NOW,
      fingerprint: hash,
      bodyHash: hash,
      violations: [],
    },
    ...overrides,
  };
}

function reviewInput(
  draft: EditorialDraft,
  overrides: Partial<Parameters<typeof applyEditorialReview>[0]> = {}
): Parameters<typeof applyEditorialReview>[0] {
  return {
    draft,
    action: 'approve',
    ownerId: OWNER,
    actorUserId: OWNER,
    now: NOW,
    events: allSourceEvents().map(normalized),
    recentDrafts: [],
    manualCovered: [],
    ...overrides,
  };
}

describe('owner approval hotfix', () => {
  it('approves a short report with no format label', () => {
    const draft = shortDraft();
    const result = applyEditorialReview(reviewInput(draft));

    expect(result.ok).toBe(true);
    expect(result.published).toBe(false);
    expect(result.publicSend).toBe(false);

    if (!result.ok) throw new Error('expected approval');

    expect(result.draft.status).toBe('approved');
    expect(result.draft.body).toBe(SHORT_DAILY_REPORT);
    expect(result.draft.validation.ok).toBe(true);
    expect(result.draft.validation.violations).toEqual([]);
  });

  it('reports the former blockers as non-blocking warnings', () => {
    const validation = validateDraftForApproval({
      id: 'draft-short',
      channelKey: 'main',
      format: 'daily_summary',
      body: SHORT_DAILY_REPORT,
      sourceKeys: allSourceEvents().map((event) => normalized(event).identityKey),
      events: allSourceEvents().map(normalized),
      recentDrafts: [],
      now: NOW,
    });

    const warningCodes = (validation.warnings ?? []).map((warning) => warning.code);

    expect(validation.ok).toBe(true);
    expect(validation.violations).toEqual([]);
    expect(warningCodes).toContain('format_label_missing');
    expect(warningCodes).toContain('too_short');
    expect(SHORT_DAILY_REPORT.length).toBeLessThan(700);
  });

  it('lets the owner save a concise edit without forcing a label or filler', () => {
    const concise = 'День без больших событий. Один короткий факт из Храма.\n\n— Пьеро';
    const draft = shortDraft();
    const result = applyEditorialReview(
      reviewInput(draft, { action: 'edit', editedBody: concise })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected edit');
    expect(result.draft.body).toBe(concise);
    expect(result.draft.status).toBe('draft');
    expect(result.draft.validation.ok).toBe(true);
    expect((result.draft.validation.warnings ?? []).map((warning) => warning.code)).toContain(
      'too_short'
    );
  });

  it('treats a missing editorial signature as a warning, not a blocker', () => {
    const unsigned = SHORT_DAILY_REPORT.replace(/\n\n— Пьеро$/u, '');
    const draft = shortDraft({ body: unsigned });
    const result = applyEditorialReview(reviewInput(draft));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected approval');
    expect(result.draft.body).toBe(unsigned);
    expect((result.draft.validation.warnings ?? []).map((warning) => warning.code)).toContain(
      'signature_missing'
    );
  });

  it('preserves the exact body and canonical hash through approval and the journal', () => {
    const draft = shortDraft();
    const result = applyEditorialReview(reviewInput(draft));

    if (!result.ok) throw new Error('expected approval');

    const expectedHash = hashFingerprint(SHORT_DAILY_REPORT);

    expect(result.draft.body).toBe(SHORT_DAILY_REPORT);
    expect(result.draft.bodyHash).toBe(expectedHash);
    expect(result.draft.validation.bodyHash).toBe(expectedHash);
    expect(result.draft.validation.fingerprint).toBe(expectedHash);
    expect(result.journal.bodyHash).toBe(expectedHash);
    expect(result.journal.metadata).toMatchObject({
      published: false,
      publicSend: false,
      canonical_body_hash: expectedHash,
    });
  });

  it('recomputes a stale stored hash without altering the restored body', () => {
    const draft = shortDraft({
      bodyHash: '0000000000000000',
      fingerprint: '0000000000000000',
      validation: {
        ok: false,
        checkedAt: NOW,
        fingerprint: '0000000000000000',
        bodyHash: '0000000000000000',
        violations: [{ code: 'format_label_missing', message: 'old summary' }],
      },
    });
    const result = applyEditorialReview(reviewInput(draft));

    if (!result.ok) throw new Error('expected approval');

    const expectedHash = hashFingerprint(SHORT_DAILY_REPORT);

    expect(result.draft.body).toBe(SHORT_DAILY_REPORT);
    expect(result.draft.bodyHash).toBe(expectedHash);
    expect(result.journal.metadata).toMatchObject({
      body_hash_reconciled: true,
      previous_body_hash: '0000000000000000',
      canonical_body_hash: expectedHash,
    });
  });

  it('still rejects a stale reviewed version when a version hash is supplied', () => {
    const draft = shortDraft();
    const result = applyEditorialReview(
      reviewInput(draft, { expectedBodyHash: 'ffffffffffffffff' })
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('stale_version');
    expect(result.draft.body).toBe(SHORT_DAILY_REPORT);
    expect(result.published).toBe(false);
    expect(result.publicSend).toBe(false);
  });

  it('still rejects an empty body with a precise error', () => {
    const draft = shortDraft({ body: '   \n\n', bodyHash: 'stale', fingerprint: 'stale' });
    const result = applyEditorialReview(reviewInput(draft));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('empty_body');
    expect(result.draft.validation.violations).toEqual([
      expect.objectContaining({ code: 'empty_body' }),
    ]);
  });

  it('still rejects a draft for an invalid target channel', () => {
    const draft = shortDraft({ channelKey: 'other_channel' });
    const result = applyEditorialReview(reviewInput(draft));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('invalid_channel');
    expect(result.draft.validation.violations).toContainEqual(
      expect.objectContaining({ code: 'invalid_channel' })
    );
  });

  it('still blocks security-sensitive content', () => {
    const draft = shortDraft({
      body: `${SHORT_DAILY_REPORT}\n\nwebhook https://hooks.slack.com/services/secret`,
    });
    const result = applyEditorialReview(reviewInput(draft));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('validation_failed');
    expect(result.draft.validation.violations.map((violation) => violation.code)).toContain(
      'forbidden_webhook'
    );
  });

  it('keeps repeated approval idempotent and never publishes', () => {
    const first = applyEditorialReview(reviewInput(shortDraft()));

    if (!first.ok) throw new Error('expected approval');

    const second = applyEditorialReview(
      reviewInput({ ...first.draft, status: 'approved', approvedAt: first.draft.approvedAt })
    );

    expect(second.ok).toBe(true);
    expect(second.published).toBe(false);
    expect(second.publicSend).toBe(false);
    if (!second.ok) throw new Error('expected idempotent approval');
    expect(second.draft.status).toBe('approved');
    expect(second.draft.approvedAt).toBe(first.draft.approvedAt);
    expect(second.journal.metadata.idempotent).toBe(true);
    expect(second.journal.metadata.published).toBe(false);
  });
});
