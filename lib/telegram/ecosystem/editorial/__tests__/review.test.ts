/** @jest-environment node */

import {
  DRAFT_ID,
  FLOW_ONE,
  NOW,
  allSourceEvents,
  draftFor,
  normalized,
} from '../testing/fixtures';
import {
  applyEditorialReview,
  authorizeEditorialReviewer,
  buildEditorialCallbackData,
  markEventManuallyCovered,
  parseEditorialReviewCallback,
  type ReviewAction,
} from '../review';
import type { EditorialDraft } from '../types';

const OWNER = 42;

function input(overrides: Partial<Parameters<typeof applyEditorialReview>[0]> = {}) {
  return {
    draft: draftFor('daily_summary'),
    action: 'approve' as ReviewAction,
    ownerId: OWNER,
    actorUserId: OWNER,
    now: NOW,
    events: allSourceEvents().map(normalized),
    recentDrafts: [],
    manualCovered: [],
    ...overrides,
  };
}

describe('owner-only review workflow', () => {
  describe('callback parsing', () => {
    it('accepts exactly four actions and a UUID', () => {
      for (const action of ['approve', 'edit', 'skip', 'delay'] as const) {
        expect(parseEditorialReviewCallback(`ed:${action}:${DRAFT_ID}`)).toEqual({
          action,
          draftId: DRAFT_ID,
        });
        expect(buildEditorialCallbackData(action, DRAFT_ID)).toBe(`ed:${action}:${DRAFT_ID}`);
      }
    });

    it('rejects callback identity tampering and malformed UUIDs', () => {
      expect(parseEditorialReviewCallback(`ed:approve:${DRAFT_ID}:user:999`)).toBeNull();
      expect(parseEditorialReviewCallback(`ed:approve:${DRAFT_ID}:chat:123`)).toBeNull();
      expect(parseEditorialReviewCallback(`ed:approve:${DRAFT_ID}?owner=999`)).toBeNull();
      expect(parseEditorialReviewCallback('ed:approve:not-a-uuid')).toBeNull();
      expect(
        parseEditorialReviewCallback('ed:publish:11111111-1111-4111-8111-111111111111')
      ).toBeNull();
      expect(parseEditorialReviewCallback(`ed:approve:${DRAFT_ID}`.repeat(3))).toBeNull();
    });

    it('authorizes only the configured owner', () => {
      expect(authorizeEditorialReviewer({ fromUserId: OWNER, ownerId: OWNER })).toBe(true);
      expect(authorizeEditorialReviewer({ fromUserId: 999, ownerId: OWNER })).toBe(false);
      expect(authorizeEditorialReviewer({ fromUserId: OWNER, ownerId: null })).toBe(false);
      expect(authorizeEditorialReviewer({ fromUserId: null, ownerId: OWNER })).toBe(false);
      expect(authorizeEditorialReviewer({ fromUserId: String(OWNER), ownerId: OWNER })).toBe(false);
    });
  });

  it('approves a valid draft but never publishes', () => {
    const result = applyEditorialReview(input());

    expect(result.ok).toBe(true);
    expect(result.published).toBe(false);
    expect(result.publicSend).toBe(false);
    if (!result.ok) throw new Error('expected approval');
    expect(result.draft.status).toBe('approved');
    expect(result.draft.approvedBy).toBe(OWNER);
    expect(result.draft.publishedAt).toBeUndefined();
    expect(result.journal).toMatchObject({ action: 'approve', status: 'approved', actor: 'owner' });
    expect(result.journal.metadata.published).toBe(false);
  });

  it('blocks approval when validation fails', () => {
    const draft = draftFor('daily_summary');
    const result = applyEditorialReview(
      input({ draft: { ...draft, body: draft.body.replace('3 искры', '999 искр') } })
    );

    expect(result.ok).toBe(false);
    expect(result.published).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('validation_failed');
    expect(result.journal).toMatchObject({ action: 'validation_blocked', status: 'blocked' });
  });

  it('re-runs validation on edit and saves a valid edit as a draft', () => {
    const draft = draftFor('daily_summary');
    const editedBody = draft.body.replace('Дорога к храму', 'Дорога к храму: новая версия');
    const result = applyEditorialReview(input({ draft, action: 'edit', editedBody }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected edit');
    expect(result.draft.status).toBe('draft');
    expect(result.draft.body).toContain('новая версия');
    expect(result.draft.approvedAt).toBeNull();
    expect(result.journal).toMatchObject({ action: 'edit_applied', status: 'draft' });
    expect(result.journal.metadata.previous_body_hash).not.toBe(
      result.journal.metadata.new_body_hash
    );
    expect(result.published).toBe(false);
  });

  it('does not save an invalid edit', () => {
    const draft = draftFor('daily_summary');
    const result = applyEditorialReview(
      input({ draft, action: 'edit', editedBody: draft.body.replace('3 искры', '999 искр') })
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected block');
    expect(result.code).toBe('validation_failed');
    expect(result.draft.body).toBe(draft.body);
    expect(result.journal).toMatchObject({ action: 'validation_blocked', status: 'blocked' });
  });

  it('rejects an empty or unchanged edit', () => {
    const draft = draftFor('daily_summary');

    expect(applyEditorialReview(input({ draft, action: 'edit', editedBody: '   ' }))).toMatchObject(
      {
        ok: false,
        code: 'empty_edit',
      }
    );
    expect(
      applyEditorialReview(input({ draft, action: 'edit', editedBody: draft.body }))
    ).toMatchObject({ ok: false, code: 'no_change' });
  });

  it('journals edit_requested without changing the body', () => {
    const draft = draftFor('daily_summary');
    const result = applyEditorialReview(input({ draft, action: 'edit_requested' }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected edit request');
    expect(result.draft.status).toBe('edit_requested');
    expect(result.draft.body).toBe(draft.body);
    expect(result.journal).toMatchObject({ action: 'edit_requested', status: 'edit_requested' });
    expect(result.nextAction).toBe('await_edit');
  });

  it('journals skip, delay and reject outcomes', () => {
    const draft = draftFor('daily_summary');
    const skipped = applyEditorialReview(input({ draft, action: 'skip', reason: 'not today' }));
    const delayed = applyEditorialReview(input({ draft, action: 'delay' }));
    const rejected = applyEditorialReview(
      input({ draft, action: 'reject', reason: 'not relevant' })
    );

    expect(skipped).toMatchObject({
      ok: true,
      journal: { action: 'skip', status: 'skipped', reason: 'not today' },
    });
    if (!delayed.ok) throw new Error('expected delay');
    expect(delayed.draft.status).toBe('delayed');
    expect(Date.parse(delayed.draft.delayedUntil ?? '')).toBeGreaterThan(Date.parse(NOW));
    expect(delayed.journal).toMatchObject({ action: 'delay', status: 'delayed' });
    expect(rejected).toMatchObject({
      ok: true,
      journal: { action: 'reject', status: 'rejected', reason: 'not relevant' },
    });
  });

  it('rejects an invalid delay time', () => {
    const draft = draftFor('daily_summary');

    expect(
      applyEditorialReview(
        input({ draft, action: 'delay', delayedUntil: '2026-11-01T00:00:00.000Z' })
      )
    ).toMatchObject({ ok: false, code: 'invalid_delay' });
  });

  it('rejects a non-owner and does not journal the attempt', () => {
    const result = applyEditorialReview(input({ actorUserId: 999 }));

    expect(result).toMatchObject({ ok: false, code: 'not_owner', journal: null, published: false });
  });

  it('refuses to approve a skipped or rejected draft', () => {
    const skipped: EditorialDraft = { ...draftFor('daily_summary'), status: 'skipped' };

    expect(applyEditorialReview(input({ draft: skipped }))).toMatchObject({
      ok: false,
      code: 'invalid_transition',
    });
  });

  it('marks an event as owner-covered and journals it', () => {
    const event = normalized(FLOW_ONE);
    const result = markEventManuallyCovered({
      event,
      ownerId: OWNER,
      actorUserId: OWNER,
      now: NOW,
      reason: 'posted manually',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected cover');
    expect(result.covered.identityKey).toBe(event.identityKey);
    expect(result.journal).toMatchObject({
      action: 'manual_covered',
      status: 'covered',
      actor: 'owner',
    });
    expect(result.published).toBe(false);
  });

  it('rejects a non-owner cover action', () => {
    expect(
      markEventManuallyCovered({
        event: normalized(FLOW_ONE),
        ownerId: OWNER,
        actorUserId: 999,
        now: NOW,
      })
    ).toMatchObject({ ok: false, code: 'not_owner' });
  });
});
