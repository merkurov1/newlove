/**
 * Stage 2 editorial domain types.
 *
 * Stage 2 is review-only: a draft can be approved, edited, skipped or delayed
 * by the owner, but nothing here can publish to a public channel. There is
 * deliberately no `auto` mode and no publication record in this domain.
 */

export const EDITORIAL_FORMATS = [
  'daily_summary',
  'project_update',
  'flow_selection',
  'temple_report',
  'personal_activity',
  'pierrot_note',
] as const;

export type EditorialFormat = (typeof EDITORIAL_FORMATS)[number];

export const EDITORIAL_SOURCES = ['flow', 'journal', 'temple', 'vigil', 'owner'] as const;

export type EditorialSource = (typeof EDITORIAL_SOURCES)[number];

/** The only channel Stage 2 composes for. It is a registry key, not a chat id. */
export const EDITORIAL_CHANNEL_KEY = 'main';

export const EDITORIAL_DRAFT_STATUSES = [
  'draft',
  'edit_requested',
  'approved',
  'rejected',
  'skipped',
  'delayed',
  'cancelled',
] as const;

export type EditorialDraftStatus = (typeof EDITORIAL_DRAFT_STATUSES)[number];

/**
 * Statuses that still reserve their source events for the duplicate window.
 *
 * A skipped, rejected or cancelled draft is a terminal owner decision that the
 * material was not used; it must not burn the source for future runs. Pending,
 * edited, approved and delayed drafts remain part of the editorial plan and
 * keep their sources deduplicated.
 */
export const EDITORIAL_SOURCE_CONSUMING_STATUSES = [
  'draft',
  'edit_requested',
  'approved',
  'delayed',
] as const;

export type EditorialSourceConsumingStatus = (typeof EDITORIAL_SOURCE_CONSUMING_STATUSES)[number];

const SOURCE_CONSUMING_STATUS_SET = new Set<string>(EDITORIAL_SOURCE_CONSUMING_STATUSES);

export function draftConsumesSource(draft: { status: EditorialDraftStatus }): boolean {
  return SOURCE_CONSUMING_STATUS_SET.has(draft.status);
}

export const EDITORIAL_REVIEW_ACTIONS = ['approve', 'edit', 'skip', 'delay'] as const;

export type EditorialReviewAction = (typeof EDITORIAL_REVIEW_ACTIONS)[number];

/**
 * Test-send is a read-only preview to the owner DM. It is allowed for drafts
 * that can still become a decision; terminal drafts have nothing to preview.
 */
export const EDITORIAL_TEST_SEND_STATUSES = [
  'draft',
  'edit_requested',
  'delayed',
  'approved',
] as const;

export type EditorialTestSendStatus = (typeof EDITORIAL_TEST_SEND_STATUSES)[number];

/**
 * Internal actions. `reject` and `validation_blocked` are journal actions, not
 * additional Telegram buttons: the owner control surface stays at four buttons.
 */
export const EDITORIAL_JOURNAL_ACTIONS = [
  'draft_created',
  'validation_blocked',
  'approve',
  'edit_requested',
  'edit_applied',
  'skip',
  'delay',
  'reject',
  'manual_covered',
  'owner_already_covered',
  'duplicate_event',
  'format_skipped',
] as const;

export type EditorialJournalAction = (typeof EDITORIAL_JOURNAL_ACTIONS)[number];

export const EDITORIAL_JOURNAL_STATUSES = [
  'draft',
  'edit_requested',
  'approved',
  'rejected',
  'skipped',
  'delayed',
  'blocked',
  'covered',
] as const;

export type EditorialJournalStatus = (typeof EDITORIAL_JOURNAL_STATUSES)[number];

export type EditorialEventPayload = Record<string, unknown>;

/**
 * A normalized source event. Identity is the tuple
 * `(channel_key, source, source_id)`; `identityKey` is its stable display form.
 * Only approved public sources may appear here.
 */
export type EditorialEvent = {
  id?: string;
  channelKey: string;
  source: EditorialSource;
  sourceId: string;
  eventKind: string;
  occurredAt: string;
  fingerprint: string;
  payload: EditorialEventPayload;
  verified: boolean;
  topicKey: string | null;
  identityKey: string;
};

export type EditorialEventInput = {
  id?: unknown;
  channelKey?: unknown;
  source: unknown;
  sourceId: unknown;
  eventKind: unknown;
  occurredAt: unknown;
  fingerprint?: unknown;
  payload?: unknown;
  verified?: unknown;
  topicKey?: unknown;
};

export type EditorialEventNormalization =
  | { ok: true; event: EditorialEvent }
  | { ok: false; code: string; message: string };

export type EditorialValidationViolation = {
  code: string;
  message: string;
  detail?: string;
};

export type EditorialValidationSummary = {
  ok: boolean;
  checkedAt: string;
  fingerprint: string;
  bodyHash: string;
  violations: EditorialValidationViolation[];
  /**
   * Non-blocking editorial notes (for example a missing format label). Owner
   * approval is authoritative for these preferences.
   */
  warnings?: EditorialValidationViolation[];
};

export type EditorialDraft = {
  id: string;
  channelKey: string;
  format: EditorialFormat;
  status: EditorialDraftStatus;
  body: string;
  bodyHash: string;
  fingerprint: string;
  sourceKeys: string[];
  sourceEventIds: string[];
  topicKeys: string[];
  mode: 'review';
  reason: string | null;
  approvedBy: number | null;
  approvedAt: string | null;
  delayedUntil: string | null;
  reviewChatId: number | null;
  reviewMessageId: number | null;
  validation: EditorialValidationSummary;
  createdAt: string;
  updatedAt: string;
};

export function isEditorialTestSendEligible(
  draft: Pick<EditorialDraft, 'status' | 'body'> | null | undefined
): boolean {
  if (!draft) return false;
  if (!draft.body || !draft.body.trim()) return false;

  return (EDITORIAL_TEST_SEND_STATUSES as readonly string[]).includes(draft.status);
}

export type EditorialJournalEntry = {
  draftId: string | null;
  eventIds: string[];
  channelKey: string;
  action: EditorialJournalAction;
  status: EditorialJournalStatus;
  actor: 'owner' | 'system';
  actorTelegramId: number | null;
  reason: string | null;
  bodyHash: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ManualCoveredEvent = {
  channelKey: string;
  source: EditorialSource;
  sourceId: string;
  identityKey: string;
  coveredBy: number | null;
  reason: string;
  coveredAt: string;
};

export type EditorialSettings = {
  editorialEnabled: boolean;
  manualDay: boolean;
};

export const DEFAULT_EDITORIAL_SETTINGS: EditorialSettings = {
  editorialEnabled: false,
  manualDay: false,
};

export const EDITORIAL_INGEST_SOURCES = ['flow', 'journal', 'temple'] as const;

export type EditorialSourceKey = (typeof EDITORIAL_INGEST_SOURCES)[number];

/** A run that crashes must not block the owner forever. */
export const EDITORIAL_RUN_LOCK_TTL_SECONDS = 300;

export type EditorialRunSources = Record<EditorialSourceKey, boolean>;

/**
 * Durable summary of one owner-triggered generation run. It is stored in the
 * existing settings table under `last_run`, so the UI can show what happened
 * without inventing a second source of truth. It never records secrets.
 */
export type EditorialRunRecord = {
  id: string;
  status: 'completed' | 'failed';
  startedAt: string;
  finishedAt: string;
  actorTelegramId: number | null;
  sources: EditorialRunSources;
  draftCount: number;
  blockedCount: number;
  skippedCount: number;
  delivered: number;
  failures: number;
  error: string | null;
  mode: 'review';
  publicSend: false;
  published: false;
};

export type EditorialRunLock = {
  token: string;
  startedAt: string;
};

export type EditorialSourceState = {
  key: EditorialSourceKey;
  eventCount: number;
  lastEventAt: string | null;
  lastRunFoundEvents: boolean | null;
};

export type EditorialFormatState = {
  format: EditorialFormat;
  state: 'ready' | 'skipped' | 'blocked';
  reason: string | null;
  violations: EditorialValidationViolation[];
};

/**
 * Read-only snapshot rendered by the owner workspace. It is assembled on the
 * server and contains no tokens or private source payloads.
 */
export type EditorialDashboardSnapshot = {
  generatedAt: string;
  storage: 'available' | 'unavailable';
  settings: EditorialSettings;
  lastRun: EditorialRunRecord | null;
  activeRun: EditorialRunLock | null;
  drafts: EditorialDraft[];
  journal: EditorialJournalEntry[];
  sources: EditorialSourceState[];
  formats: EditorialFormatState[];
};

export type RecentDraft = {
  id: string;
  format: EditorialFormat;
  status: EditorialDraftStatus;
  body: string;
  fingerprint: string;
  sourceKeys: string[];
  topicKeys: string[];
  createdAt: string;
  delayedUntil?: string | null;
};

export type EditorialSelectionSkip = {
  format: EditorialFormat | null;
  action: EditorialJournalAction;
  reason: string;
  eventKeys: string[];
};

export type EditorialBlockedDraft = {
  format: EditorialFormat;
  reason: 'validation_failed' | 'compose_failed';
  eventKeys: string[];
  body: string | null;
  violations: EditorialValidationViolation[];
};

export type EditorialPipelineResult = {
  drafts: EditorialDraft[];
  blocked: EditorialBlockedDraft[];
  skipped: EditorialSelectionSkip[];
  duplicateEvents: Array<{ identityKey: string; source: string; sourceId: string }>;
  rejectedEvents: Array<{ code: string; message: string }>;
  publicSend: false;
  published: false;
};

export function isEditorialFormat(value: unknown): value is EditorialFormat {
  return typeof value === 'string' && (EDITORIAL_FORMATS as readonly string[]).includes(value);
}

export function isEditorialSource(value: unknown): value is EditorialSource {
  return typeof value === 'string' && (EDITORIAL_SOURCES as readonly string[]).includes(value);
}

export function isEditorialDraftStatus(value: unknown): value is EditorialDraftStatus {
  return (
    typeof value === 'string' && (EDITORIAL_DRAFT_STATUSES as readonly string[]).includes(value)
  );
}

export function eventIdentityKey(input: {
  channelKey: string;
  source: EditorialSource;
  sourceId: string;
}): string {
  return `${input.channelKey}:${input.source}:${input.sourceId}`;
}
