/**
 * Owner-only review workflow, as pure functions.
 *
 * Callback data is used only to choose an action and a draft UUID. It never
 * carries or selects an owner, user or chat. Authorization compares the
 * server-derived Telegram sender with the server-configured owner id.
 *
 * Approve records approval. It does not publish, enqueue or call Telegram.
 * Editorial preferences (format label, signature, minimum length, link count)
 * are non-blocking warnings on this path; the owner's explicit decision is
 * authoritative. Technical, provenance and security blockers stay hard.
 */

import { hashFingerprint } from './fingerprint';
import { validateDraftForApproval } from './verify';
import type {
  EditorialDraft,
  EditorialEvent,
  EditorialJournalAction,
  EditorialJournalEntry,
  EditorialJournalStatus,
  EditorialReviewAction,
  EditorialValidationViolation,
  ManualCoveredEvent,
  RecentDraft,
} from './types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALLBACK_PATTERN =
  /^ed:(approve|edit|skip|delay):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export type ParsedEditorialReviewCallback = {
  action: EditorialReviewAction;
  draftId: string;
};

/**
 * Returns null for any callback that is not exactly
 * `ed:(approve|edit|skip|delay):<uuid>`. Extra fields such as `user:123` or a
 * body-supplied chat/owner id can never be smuggled through.
 */
export function parseEditorialReviewCallback(data: unknown): ParsedEditorialReviewCallback | null {
  if (typeof data !== 'string') return null;
  if (data.length > 64) return null;

  const match = CALLBACK_PATTERN.exec(data);

  if (!match) return null;

  return {
    action: match[1].toLowerCase() as EditorialReviewAction,
    draftId: match[2].toLowerCase(),
  };
}

export function buildEditorialCallbackData(
  action: EditorialReviewAction,
  draftId: string
): string | null {
  if (!UUID_PATTERN.test(draftId)) return null;
  if (!['approve', 'edit', 'skip', 'delay'].includes(action)) return null;

  return `ed:${action}:${draftId.toLowerCase()}`;
}

/**
 * Only the configured owner may act. Both values are server-derived:
 * `ownerId` from environment/config and `fromUserId` from the Telegram update.
 */
export function authorizeEditorialReviewer(input: {
  fromUserId: unknown;
  ownerId: unknown;
}): boolean {
  const ownerId =
    typeof input.ownerId === 'number' && Number.isSafeInteger(input.ownerId) && input.ownerId > 0
      ? input.ownerId
      : null;
  const fromUserId =
    typeof input.fromUserId === 'number' &&
    Number.isSafeInteger(input.fromUserId) &&
    input.fromUserId > 0
      ? input.fromUserId
      : null;

  return ownerId !== null && fromUserId !== null && ownerId === fromUserId;
}

export type ReviewAction = EditorialReviewAction | 'edit_requested' | 'reject';

export type EditorialReviewInput = {
  draft: EditorialDraft;
  action: ReviewAction;
  ownerId: unknown;
  actorUserId: unknown;
  now: string;
  events: readonly EditorialEvent[];
  recentDrafts: readonly RecentDraft[];
  manualCovered?: readonly ManualCoveredEvent[];
  editedBody?: string;
  reason?: string;
  delayedUntil?: string;
  /** Optional version guard supplied by a client that rendered a draft version. */
  expectedBodyHash?: string;
};

export type EditorialReviewFailure = {
  ok: false;
  code: string;
  message: string;
  draft: EditorialDraft;
  journal: EditorialJournalEntry | null;
  published: false;
  publicSend: false;
};

export type EditorialReviewSuccess = {
  ok: true;
  draft: EditorialDraft;
  journal: EditorialJournalEntry;
  nextAction?: 'await_edit';
  published: false;
  publicSend: false;
};

export type EditorialReviewResult = EditorialReviewSuccess | EditorialReviewFailure;

function journalEntry(input: {
  draft: EditorialDraft;
  action: EditorialJournalAction;
  status: EditorialJournalStatus;
  actorTelegramId: number;
  now: string;
  reason?: string | null;
  metadata?: Record<string, unknown>;
}): EditorialJournalEntry {
  return {
    draftId: input.draft.id,
    eventIds: input.draft.sourceEventIds,
    channelKey: input.draft.channelKey,
    action: input.action,
    status: input.status,
    actor: 'owner',
    actorTelegramId: input.actorTelegramId,
    reason: input.reason ?? null,
    bodyHash: input.draft.bodyHash,
    metadata: input.metadata ?? {},
    createdAt: input.now,
  };
}

function failure(input: {
  draft: EditorialDraft;
  code: string;
  message: string;
  journal?: EditorialJournalEntry | null;
}): EditorialReviewFailure {
  return {
    ok: false,
    code: input.code,
    message: input.message,
    draft: input.draft,
    journal: input.journal ?? null,
    published: false,
    publicSend: false,
  };
}

function sameBody(left: string, right: string): boolean {
  return left.trim() === right.trim();
}

/**
 * Any decision that changes what could be published invalidates the previously
 * previewed content. A fresh approve must deliver a new preview before the
 * publish button can succeed.
 */
function withoutPreview(draft: EditorialDraft): EditorialDraft {
  return {
    ...draft,
    previewHash: null,
    previewParts: [],
    previewedAt: null,
  };
}

function validateCurrent(input: EditorialReviewInput) {
  return validateDraftForApproval({
    id: input.draft.id,
    channelKey: input.draft.channelKey,
    format: input.draft.format,
    body: input.draft.body,
    sourceKeys: input.draft.sourceKeys,
    events: input.events,
    recentDrafts: input.recentDrafts.filter((draft) => draft.id !== input.draft.id),
    manualCovered: input.manualCovered,
    now: input.now,
    expectedBodyHash: input.expectedBodyHash,
  });
}

const APPROVABLE_STATUSES = new Set(['draft', 'edit_requested', 'delayed', 'approved']);

export function applyEditorialReview(input: EditorialReviewInput): EditorialReviewResult {
  if (!authorizeEditorialReviewer({ fromUserId: input.actorUserId, ownerId: input.ownerId })) {
    return failure({
      draft: input.draft,
      code: 'not_owner',
      message: 'Only the configured owner can review this draft.',
    });
  }

  const actorTelegramId = input.actorUserId as number;

  if (input.draft.publishedAt) {
    return failure({
      draft: input.draft,
      code: 'already_published',
      message: 'A published draft is immutable and cannot be reviewed again.',
    });
  }

  if (input.action === 'edit_requested') {
    const updated: EditorialDraft = withoutPreview({
      ...input.draft,
      status: 'edit_requested',
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: updated,
      journal: journalEntry({
        draft: updated,
        action: 'edit_requested',
        status: 'edit_requested',
        actorTelegramId,
        now: input.now,
        reason: input.reason ?? null,
      }),
      nextAction: 'await_edit',
      published: false,
      publicSend: false,
    };
  }

  if (input.action === 'approve') {
    if (!APPROVABLE_STATUSES.has(input.draft.status)) {
      return failure({
        draft: input.draft,
        code: 'invalid_transition',
        message: `Draft status ${input.draft.status} cannot be approved.`,
      });
    }

    // The stored body is authoritative. A restored or manually-corrected body
    // can legitimately arrive with a stale hash recorded by the earlier
    // version. Recompute the canonical hash from the exact body before
    // validating; the body itself is never rewritten here.
    const canonicalBodyHash = hashFingerprint(input.draft.body);
    const hashReconciled = input.draft.bodyHash !== canonicalBodyHash;
    const baseDraft: EditorialDraft = hashReconciled
      ? { ...input.draft, bodyHash: canonicalBodyHash, fingerprint: canonicalBodyHash }
      : input.draft;
    const validation = validateCurrent({ ...input, draft: baseDraft });

    if (!validation.ok) {
      const blockedDraft: EditorialDraft = {
        ...baseDraft,
        status: 'draft',
        approvedBy: null,
        approvedAt: null,
        delayedUntil: null,
        validation,
        updatedAt: input.now,
      };
      const primaryCode = validation.violations[0]?.code;

      return failure({
        draft: blockedDraft,
        code:
          primaryCode && ['empty_body', 'invalid_channel', 'stale_version'].includes(primaryCode)
            ? primaryCode
            : 'validation_failed',
        message:
          primaryCode === 'empty_body'
            ? 'Draft body is empty and cannot be approved.'
            : primaryCode === 'invalid_channel'
              ? 'Draft targets a channel that is not configured for editorial review.'
              : primaryCode === 'stale_version'
                ? 'The stored draft changed after the reviewed version.'
                : 'Draft failed deterministic validation and cannot be approved.',
        journal: journalEntry({
          draft: blockedDraft,
          action: 'validation_blocked',
          status: 'blocked',
          actorTelegramId,
          now: input.now,
          reason: 'approve_validation_failed',
          metadata: {
            violations: validation.violations,
            warnings: validation.warnings ?? [],
            body_hash_reconciled: hashReconciled,
            ...(hashReconciled ? { previous_body_hash: input.draft.bodyHash } : {}),
          },
        }),
      });
    }

    const approved: EditorialDraft = withoutPreview({
      ...baseDraft,
      status: 'approved',
      approvedBy: actorTelegramId,
      approvedAt: input.draft.approvedAt ?? input.now,
      delayedUntil: null,
      validation,
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: approved,
      journal: journalEntry({
        draft: approved,
        action: 'approve',
        status: 'approved',
        actorTelegramId,
        now: input.now,
        reason: input.reason ?? null,
        metadata: {
          idempotent: input.draft.status === 'approved',
          // Approval is not publication. This flag is part of the journal so a
          // later audit can prove Stage 2 never posted.
          published: false,
          publicSend: false,
          body_hash_reconciled: hashReconciled,
          ...(hashReconciled ? { previous_body_hash: input.draft.bodyHash } : {}),
          canonical_body_hash: canonicalBodyHash,
          warnings: validation.warnings ?? [],
        },
      }),
      published: false,
      publicSend: false,
    };
  }

  if (input.action === 'edit') {
    const editedBody = typeof input.editedBody === 'string' ? input.editedBody.trim() : '';

    if (!editedBody) {
      return failure({
        draft: input.draft,
        code: 'empty_edit',
        message: 'Edited draft body is empty.',
      });
    }

    if (sameBody(editedBody, input.draft.body)) {
      return failure({
        draft: input.draft,
        code: 'no_change',
        message: 'Edited draft body is unchanged.',
      });
    }

    if (
      typeof input.expectedBodyHash === 'string' &&
      input.expectedBodyHash.trim() &&
      input.expectedBodyHash.trim().toLowerCase() !== hashFingerprint(input.draft.body)
    ) {
      return failure({
        draft: input.draft,
        code: 'stale_version',
        message: 'The stored draft changed after the version that was reviewed.',
      });
    }

    const validation = validateDraftForApproval({
      id: input.draft.id,
      channelKey: input.draft.channelKey,
      format: input.draft.format,
      body: editedBody,
      sourceKeys: input.draft.sourceKeys,
      events: input.events,
      recentDrafts: input.recentDrafts.filter((draft) => draft.id !== input.draft.id),
      manualCovered: input.manualCovered,
      now: input.now,
    });

    if (!validation.ok) {
      const blockedDraft: EditorialDraft = {
        ...input.draft,
        updatedAt: input.now,
      };

      return failure({
        draft: blockedDraft,
        code: 'validation_failed',
        message: 'Edited draft failed deterministic validation and was not saved.',
        journal: journalEntry({
          draft: blockedDraft,
          action: 'validation_blocked',
          status: 'blocked',
          actorTelegramId,
          now: input.now,
          reason: 'edit_validation_failed',
          metadata: {
            violations: validation.violations,
            attempted_body_hash: hashFingerprint(editedBody),
          },
        }),
      });
    }

    const previousHash = input.draft.bodyHash;
    const edited: EditorialDraft = withoutPreview({
      ...input.draft,
      body: editedBody,
      bodyHash: validation.bodyHash,
      fingerprint: validation.fingerprint,
      status: 'draft',
      approvedBy: null,
      approvedAt: null,
      delayedUntil: null,
      validation,
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: edited,
      journal: journalEntry({
        draft: edited,
        action: 'edit_applied',
        status: 'draft',
        actorTelegramId,
        now: input.now,
        reason: input.reason ?? null,
        metadata: { previous_body_hash: previousHash, new_body_hash: edited.bodyHash },
      }),
      published: false,
      publicSend: false,
    };
  }

  if (input.action === 'skip') {
    const skipped: EditorialDraft = withoutPreview({
      ...input.draft,
      status: 'skipped',
      reason: input.reason ?? 'owner_skipped',
      delayedUntil: null,
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: skipped,
      journal: journalEntry({
        draft: skipped,
        action: 'skip',
        status: 'skipped',
        actorTelegramId,
        now: input.now,
        reason: skipped.reason,
      }),
      published: false,
      publicSend: false,
    };
  }

  if (input.action === 'delay') {
    const delayedUntil =
      input.delayedUntil ?? new Date(Date.parse(input.now) + 24 * 60 * 60 * 1000).toISOString();
    const delayedMs = Date.parse(delayedUntil);

    if (!Number.isFinite(delayedMs) || delayedMs <= Date.parse(input.now)) {
      return failure({
        draft: input.draft,
        code: 'invalid_delay',
        message: 'Delay must point to a valid future time.',
      });
    }

    const delayed: EditorialDraft = withoutPreview({
      ...input.draft,
      status: 'delayed',
      delayedUntil: new Date(delayedMs).toISOString(),
      reason: input.reason ?? 'owner_delayed',
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: delayed,
      journal: journalEntry({
        draft: delayed,
        action: 'delay',
        status: 'delayed',
        actorTelegramId,
        now: input.now,
        reason: delayed.reason,
        metadata: { delayed_until: delayed.delayedUntil },
      }),
      published: false,
      publicSend: false,
    };
  }

  if (input.action === 'reject') {
    const rejected: EditorialDraft = withoutPreview({
      ...input.draft,
      status: 'rejected',
      reason: input.reason ?? 'owner_rejected',
      delayedUntil: null,
      updatedAt: input.now,
    });

    return {
      ok: true,
      draft: rejected,
      journal: journalEntry({
        draft: rejected,
        action: 'reject',
        status: 'rejected',
        actorTelegramId,
        now: input.now,
        reason: rejected.reason,
      }),
      published: false,
      publicSend: false,
    };
  }

  return failure({
    draft: input.draft,
    code: 'unknown_action',
    message: 'Unknown review action.',
  });
}

export type ManualCoverResult =
  | {
      ok: true;
      covered: ManualCoveredEvent;
      journal: EditorialJournalEntry;
      published: false;
      publicSend: false;
    }
  | {
      ok: false;
      code: string;
      message: string;
      published: false;
      publicSend: false;
    };

/**
 * Owner "already covered" control. It records a manual post that automation
 * cannot see through the Bot API, so the same event is never repeated.
 */
export function markEventManuallyCovered(input: {
  event: EditorialEvent;
  ownerId: unknown;
  actorUserId: unknown;
  now: string;
  reason?: string;
}): ManualCoverResult {
  if (!authorizeEditorialReviewer({ fromUserId: input.actorUserId, ownerId: input.ownerId })) {
    return {
      ok: false,
      code: 'not_owner',
      message: 'Only the configured owner can mark an event as covered.',
      published: false,
      publicSend: false,
    };
  }

  const covered: ManualCoveredEvent = {
    channelKey: input.event.channelKey,
    source: input.event.source,
    sourceId: input.event.sourceId,
    identityKey: input.event.identityKey,
    coveredBy: input.actorUserId as number,
    reason: input.reason ?? 'owner_already_covered',
    coveredAt: input.now,
  };

  return {
    ok: true,
    covered,
    journal: {
      draftId: null,
      eventIds: input.event.id ? [input.event.id] : [],
      channelKey: input.event.channelKey,
      action: 'manual_covered',
      status: 'covered',
      actor: 'owner',
      actorTelegramId: input.actorUserId as number,
      reason: covered.reason,
      bodyHash: null,
      metadata: { source: covered.source, source_id: covered.sourceId },
      createdAt: input.now,
    },
    published: false,
    publicSend: false,
  };
}

export type ReviewValidationDetail = {
  violations: EditorialValidationViolation[];
};
