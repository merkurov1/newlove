/**
 * Deterministic draft validation.
 *
 * A generated draft is blocked unless every rule passes:
 *   - format label and signature;
 *   - length limits;
 *   - every number exists in the source payload;
 *   - every URL uses an allowlisted public host;
 *   - forbidden private/group/security content is absent;
 *   - source events exist in the supplied payload and match the channel;
 *   - no source event is manually covered;
 *   - the text fingerprint was not used in the last 14 days.
 *
 * The owner review gate (approval and owner edit) is deliberately narrower
 * than generation-time validation. Format labels, signatures, minimum body
 * length and link-count caps are editorial preferences, not technical
 * requirements, so explicit owner action reports them as non-blocking
 * warnings. Hard blockers stay hard: empty body, wrong target channel, stale
 * version/hash, oversized payload, unverified provenance, disallowed links,
 * security/policy patterns, manual covering and recent duplicates.
 *
 * There is no model in this path and no network call. The same draft and the
 * same context always produce the same verdict.
 */

import {
  DUPLICATE_WINDOW_DAYS,
  DEFAULT_SIMILARITY_THRESHOLD,
  findRecentDuplicate,
  hashFingerprint,
} from './fingerprint';
import { FORMAT_LABELS, PIERROT_SIGNATURE } from './compose';
import { FLOW_SELECTION_MAX_LENGTH, LEGACY_FORMAT_LABELS } from './constants';
import { EDITORIAL_CHANNEL_KEY, draftConsumesSource } from './types';
import type {
  EditorialEvent,
  EditorialFormat,
  EditorialValidationSummary,
  EditorialValidationViolation,
  ManualCoveredEvent,
  RecentDraft,
} from './types';

export type FormatLimit = {
  min: number;
  max: number;
  maxLinks: number;
};

export const FORMAT_LIMITS: Record<EditorialFormat, FormatLimit> = {
  // «Вечерний Перо» is a compact digest: title, subtitle, commentary, a short
  // Flow list and one Temple line. It can legitimately be shorter than the old
  // long-form 550 floor while still being a complete issue.
  daily_summary: { min: 300, max: 1500, maxLinks: 4 },
  project_update: { min: 400, max: 1200, maxLinks: 3 },
  flow_selection: { min: 300, max: FLOW_SELECTION_MAX_LENGTH, maxLinks: 4 },
  temple_report: { min: 600, max: 1400, maxLinks: 3 },
  personal_activity: { min: 300, max: 1000, maxLinks: 3 },
  pierrot_note: { min: 500, max: 1500, maxLinks: 2 },
};

/** Public hosts only. No shorteners and no external news hosts. */
export const DEFAULT_ALLOWED_HOSTS = ['merkurov.love', 't.me', 'telegram.me'] as const;

export const ALLOWED_TELEGRAM_PATHS = [
  'merkurov_am',
  'merkurov_art',
  'unframed_am',
  'heartandangel',
] as const;

export const FORBIDDEN_PATTERNS: ReadonlyArray<{ code: string; pattern: RegExp; message: string }> =
  [
    {
      code: 'forbidden_anton_signature',
      pattern: /^\s*[—–-]\s*антон(?![а-яёa-z])/im,
      message: 'Draft is signed as Anton. Pierrot must never sign as Anton.',
    },
    {
      code: 'forbidden_first_person_anton',
      pattern:
        /(?:^|[^а-яёa-z])я\s*[,—–-]?\s*антон(?![а-яёa-z])|(?:^|[^а-яёa-z])от\s+имени\s+антона(?![а-яёa-z])/i,
      message: 'Draft writes in Anton first person or on his behalf.',
    },
    {
      code: 'forbidden_private_store',
      pattern: /pierrot_tg_|lib\/pierrot\/telegram\/store/iu,
      message: 'Draft references a private Pierrot transcript store.',
    },
    {
      code: 'forbidden_secret',
      pattern: /bot\d{6,}:[A-Za-z0-9_-]{20,}|service_role|supabase\.co\//iu,
      message: 'Draft contains security-sensitive values.',
    },
    {
      code: 'forbidden_email',
      pattern: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/u,
      message: 'Draft contains an email address.',
    },
    {
      code: 'forbidden_internal_path',
      pattern: /\/api\/|\/lib\/|\/app\//u,
      message: 'Draft contains an internal application path.',
    },
    {
      code: 'forbidden_metric_claim',
      pattern:
        /\b(?:views|reach|impressions|audience)\b|(?:просмотры|охват|аудитория)\s+(?:поста|канала|подписчик)/iu,
      message: 'Draft presents publication counts as views, reach or audience.',
    },
    {
      code: 'forbidden_private_content',
      pattern:
        /из\s+переписки|текст\s+(?:из\s+)?(?:группы|чата)|group\s+transcript|private\s+(?:chat|message)|личн(?:ая|ой)\s+переписк|ответ(?:ы)?\s+cast|cast\s+answer|whisper\s+text|absolution\s+identity/iu,
      message: 'Draft contains private, group-origin or ritual content.',
    },
    {
      code: 'forbidden_webhook',
      pattern: /webhook|hooks\.slack|discord\.com\/api/iu,
      message: 'Draft references a webhook or integration endpoint.',
    },
  ];

export type DraftValidationMode = 'strict' | 'approval';

type DraftValidationRules = {
  enforceFormatLabel: boolean;
  enforceSignature: boolean;
  enforceMinimumLength: boolean;
  enforceLinkCount: boolean;
};

const STRICT_RULES: DraftValidationRules = {
  enforceFormatLabel: true,
  enforceSignature: true,
  enforceMinimumLength: true,
  enforceLinkCount: true,
};

/** Only editorial-style rules are relaxed. Technical and safety rules remain. */
const APPROVAL_RULES: DraftValidationRules = {
  enforceFormatLabel: false,
  enforceSignature: false,
  enforceMinimumLength: false,
  enforceLinkCount: false,
};

export type DraftValidationInput = {
  id?: string;
  channelKey: string;
  format: EditorialFormat;
  body: string;
  sourceKeys: readonly string[];
  events: readonly EditorialEvent[];
  recentDrafts: readonly RecentDraft[];
  manualCovered?: readonly ManualCoveredEvent[];
  now: string;
  allowedHosts?: readonly string[];
  duplicateWindowDays?: number;
  similarityThreshold?: number;
  /**
   * Optional version guard. When supplied (for example by the workspace after
   * rendering a specific version), approval is rejected unless it matches the
   * canonical hash of the stored body.
   */
  expectedBodyHash?: string;
};

export function normalizeNumberToken(value: string): string | null {
  const trimmed = value.trim().replace(/\s+/g, '').replace(',', '.');

  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;

  const parsed = Number(trimmed);

  if (!Number.isFinite(parsed)) return null;

  return String(parsed);
}

export function extractNumbers(text: string): string[] {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').replace(/\bt\.me\/\S+/gi, ' ');
  const matches = withoutUrls.match(/\d+(?:[.,]\d+)?/g) ?? [];

  return matches.map(normalizeNumberToken).filter((value): value is string => value !== null);
}

function collectPayloadNumbers(value: unknown, into: Set<string>): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    into.add(normalizeNumberToken(String(value)) ?? String(value));
    return;
  }

  if (typeof value === 'string') {
    for (const token of value.match(/\d+(?:[.,]\d+)?/g) ?? []) {
      const normalized = normalizeNumberToken(token);
      if (normalized !== null) into.add(normalized);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const entry of value) collectPayloadNumbers(entry, into);
    return;
  }

  if (value && typeof value === 'object') {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      collectPayloadNumbers(entry, into);
    }
  }
}

export function payloadNumbers(events: readonly EditorialEvent[]): Set<string> {
  const numbers = new Set<string>();

  for (const event of events) {
    collectPayloadNumbers(event.payload, numbers);
    // `occurredAt` is part of the normalized source event and is printed by
    // composers as a date; it is a source fact, not a new number.
    collectPayloadNumbers(event.occurredAt, numbers);
  }

  return numbers;
}

export type ExtractedUrl = {
  raw: string;
  url: URL;
};

export function extractUrls(text: string): ExtractedUrl[] {
  const matches = text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? [];
  const urls: ExtractedUrl[] = [];

  for (const match of matches) {
    const raw = match.replace(/[.,;:!?]+$/g, '');

    try {
      urls.push({ raw, url: new URL(raw) });
    } catch {
      // An unparseable URL is still reported by the caller as a violation.
    }
  }

  return urls;
}

function hostAllowed(host: string, allowedHosts: readonly string[]): boolean {
  const normalized = host.toLowerCase();

  for (const allowed of allowedHosts) {
    const candidate = allowed.toLowerCase();

    if (normalized === candidate) return true;
    if (candidate.includes('.') && normalized.endsWith(`.${candidate}`)) return true;
  }

  return false;
}

function telegramPathAllowed(url: URL, allowedHosts: readonly string[]): boolean {
  const host = url.hostname.toLowerCase();

  if (!allowedHosts.some((allowed) => allowed.toLowerCase() === host)) return true;
  if (!['t.me', 'telegram.me'].includes(host)) return true;

  const path = url.pathname.replace(/^\/+/, '').split('/')[0]?.toLowerCase() ?? '';

  return (ALLOWED_TELEGRAM_PATHS as readonly string[]).includes(path);
}

function isUrlAllowed(raw: string, allowedHosts: readonly string[]): boolean {
  try {
    const url = new URL(raw);

    if (url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    if (!hostAllowed(url.hostname, allowedHosts)) return false;

    return telegramPathAllowed(url, allowedHosts);
  } catch {
    return false;
  }
}

function findFormatLabelViolation(
  body: string,
  format: EditorialFormat
): EditorialValidationViolation | null {
  const firstLine = body.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const legacyLabel = LEGACY_FORMAT_LABELS[format];

  if (firstLine !== FORMAT_LABELS[format] && firstLine !== legacyLabel) {
    return {
      code: 'format_label_missing',
      message: `First line must be the ${format} label.`,
      detail: FORMAT_LABELS[format],
    };
  }

  return null;
}

function findSignatureViolation(body: string): EditorialValidationViolation | null {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1] ?? '';

  if (last !== PIERROT_SIGNATURE && last !== '— Pierrot') {
    return {
      code: 'signature_missing',
      message: 'Draft must end with the Pierrot signature.',
      detail: PIERROT_SIGNATURE,
    };
  }

  return null;
}

function findMinimumLengthViolation(
  body: string,
  format: EditorialFormat
): EditorialValidationViolation | null {
  const limit = FORMAT_LIMITS[format];

  if (body.length < limit.min) {
    return {
      code: 'too_short',
      message: `Draft is shorter than the ${format} minimum.`,
      detail: `${body.length} < ${limit.min}`,
    };
  }

  return null;
}

function findMaximumLengthViolation(
  body: string,
  format: EditorialFormat
): EditorialValidationViolation | null {
  const limit = FORMAT_LIMITS[format];

  if (body.length > limit.max) {
    return {
      code: 'too_long',
      message: `Draft is longer than the ${format} maximum.`,
      detail: `${body.length} > ${limit.max}`,
    };
  }

  return null;
}

function findEmptyBodyViolation(body: string): EditorialValidationViolation | null {
  if (body.trim()) return null;

  return {
    code: 'empty_body',
    message: 'Draft body is empty and cannot be approved.',
  };
}

function findChannelViolation(channelKey: string): EditorialValidationViolation | null {
  if (channelKey === EDITORIAL_CHANNEL_KEY) return null;

  return {
    code: 'invalid_channel',
    message: 'Draft targets a channel that is not configured for editorial review.',
    detail: channelKey,
  };
}

function findStaleVersionViolation(
  bodyHash: string,
  expectedBodyHash: string | undefined
): EditorialValidationViolation | null {
  if (typeof expectedBodyHash !== 'string' || !expectedBodyHash.trim()) return null;

  if (expectedBodyHash.trim().toLowerCase() === bodyHash.toLowerCase()) return null;

  return {
    code: 'stale_version',
    message: 'The stored draft changed after the version that was reviewed.',
    detail: `expected=${expectedBodyHash.trim()} current=${bodyHash}`,
  };
}

function findNumberViolations(
  body: string,
  events: readonly EditorialEvent[]
): EditorialValidationViolation[] {
  const available = payloadNumbers(events);
  const missing = [...new Set(extractNumbers(body))].filter((number) => !available.has(number));

  if (missing.length === 0) return [];

  return [
    {
      code: 'number_not_in_source',
      message: 'Draft contains a number that is absent from the source payload.',
      detail: missing.join(', '),
    },
  ];
}

function findUrlViolations(
  body: string,
  allowedHosts: readonly string[]
): EditorialValidationViolation[] {
  const urls = extractUrls(body);
  const violations: EditorialValidationViolation[] = [];
  const blocked = urls.filter((entry) => !isUrlAllowed(entry.raw, allowedHosts));
  const candidates = body.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? [];

  if (blocked.length > 0) {
    violations.push({
      code: 'url_not_allowed',
      message: 'Draft contains a URL outside the allowlist.',
      detail: blocked.map((entry) => entry.raw).join(', '),
    });
  }

  if (candidates.length !== urls.length) {
    violations.push({
      code: 'url_not_allowed',
      message: 'Draft contains a malformed URL.',
    });
  }

  return violations;
}

function findLinkCountViolation(
  body: string,
  maxLinks: number
): EditorialValidationViolation | null {
  const count = extractUrls(body).length;

  if (count <= maxLinks) return null;

  return {
    code: 'too_many_links',
    message: 'Draft contains more links than the format permits.',
    detail: `${count} > ${maxLinks}`,
  };
}

function findForbiddenViolations(body: string): EditorialValidationViolation[] {
  return FORBIDDEN_PATTERNS.filter((entry) => entry.pattern.test(body)).map((entry) => ({
    code: entry.code,
    message: entry.message,
  }));
}

function findProvenanceViolations(input: DraftValidationInput): EditorialValidationViolation[] {
  const violations: EditorialValidationViolation[] = [];
  const known = new Map(input.events.map((event) => [event.identityKey, event]));
  const missing = input.sourceKeys.filter((key) => !known.has(key));

  if (input.sourceKeys.length === 0) {
    violations.push({
      code: 'source_missing',
      message: 'Draft has no source events and cannot be reviewed.',
    });
  } else if (missing.length > 0) {
    violations.push({
      code: 'source_event_missing',
      message: 'Draft references an event that is absent from the source payload.',
      detail: missing.join(', '),
    });
  }

  const knownSources = input.sourceKeys
    .map((key) => known.get(key))
    .filter((event): event is EditorialEvent => Boolean(event));
  const wrongChannel = knownSources
    .filter((event) => event.channelKey !== input.channelKey)
    .map((event) => event.identityKey);

  if (wrongChannel.length > 0) {
    violations.push({
      code: 'source_channel_mismatch',
      message: 'Draft references an event from another channel.',
      detail: wrongChannel.join(', '),
    });
  }

  const unverified = knownSources
    .filter((event) => !event.verified)
    .map((event) => event.identityKey);

  if (unverified.length > 0) {
    violations.push({
      code: 'unverified_source',
      message: 'Draft references an event whose source is not verified.',
      detail: unverified.join(', '),
    });
  }

  return violations;
}

function findManualCoveredViolations(input: DraftValidationInput): EditorialValidationViolation[] {
  const covered = input.manualCovered ?? [];
  const coveredKeys = new Set(covered.map((entry) => entry.identityKey));
  const affected = input.sourceKeys.filter((key) => coveredKeys.has(key));

  if (affected.length === 0) return [];

  return [
    {
      code: 'manual_covered',
      message: 'Draft uses an event the owner marked as already covered.',
      detail: affected.join(', '),
    },
  ];
}

function findDuplicateViolation(
  input: DraftValidationInput,
  fingerprint: string
): EditorialValidationViolation | null {
  const match = findRecentDuplicate({
    body: input.body,
    fingerprint,
    recent: input.recentDrafts
      .filter((draft) => draft.id !== input.id)
      // A skipped/rejected/cancelled draft did not consume the material, so its
      // body must not block a fresh attempt either. Approved, delayed and
      // pending drafts still protect against duplicates.
      .filter((draft) => draftConsumesSource(draft))
      .map((draft) => ({
        id: draft.id,
        fingerprint: draft.fingerprint,
        body: draft.body,
        createdAt: draft.createdAt,
      })),
    now: input.now,
    windowDays: input.duplicateWindowDays ?? DUPLICATE_WINDOW_DAYS,
    threshold: input.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD,
  });

  if (!match) return null;

  return {
    code: 'duplicate_recent',
    message: 'A similar draft was already created in the duplicate window.',
    detail: `${match.kind}; similarity=${match.similarity.toFixed(2)}; id=${match.id ?? 'unknown'}`,
  };
}

/**
 * Pure validator. The violation order is fixed so two runs produce byte-equal
 * evidence.
 */
function runValidation(
  input: DraftValidationInput,
  rules: DraftValidationRules
): EditorialValidationSummary {
  const body = typeof input.body === 'string' ? input.body : '';
  const fingerprint = hashFingerprint(body);
  const bodyHash = fingerprint;
  const violations: EditorialValidationViolation[] = [];
  const warnings: EditorialValidationViolation[] = [];

  const emptyViolation = findEmptyBodyViolation(body);
  const channelViolation = findChannelViolation(input.channelKey);
  const staleViolation = findStaleVersionViolation(bodyHash, input.expectedBodyHash);

  if (channelViolation) violations.push(channelViolation);
  if (staleViolation) violations.push(staleViolation);

  // An empty body is the only blocker worth reporting. Adding style warnings
  // for missing labels or length would obscure the actual technical failure.
  if (emptyViolation) {
    violations.unshift(emptyViolation);

    return {
      ok: false,
      checkedAt: input.now,
      fingerprint,
      bodyHash,
      violations,
      warnings,
    };
  }

  const formatViolation = findFormatLabelViolation(body, input.format);
  const signatureViolation = findSignatureViolation(body);
  const minimumViolation = findMinimumLengthViolation(body, input.format);
  const maximumViolation = findMaximumLengthViolation(body, input.format);

  if (rules.enforceFormatLabel && formatViolation) {
    violations.push(formatViolation);
  } else if (formatViolation) {
    warnings.push(formatViolation);
  }

  if (rules.enforceSignature && signatureViolation) {
    violations.push(signatureViolation);
  } else if (signatureViolation) {
    warnings.push(signatureViolation);
  }

  if (rules.enforceMinimumLength && minimumViolation) {
    violations.push(minimumViolation);
  } else if (minimumViolation) {
    warnings.push(minimumViolation);
  }

  if (maximumViolation) violations.push(maximumViolation);

  const sourceKeySet = new Set(input.sourceKeys);
  const sourceEvents = input.events.filter((event) => sourceKeySet.has(event.identityKey));

  violations.push(...findNumberViolations(body, sourceEvents));
  violations.push(...findUrlViolations(body, input.allowedHosts ?? DEFAULT_ALLOWED_HOSTS));

  const linkCountViolation = findLinkCountViolation(body, FORMAT_LIMITS[input.format].maxLinks);

  if (rules.enforceLinkCount && linkCountViolation) {
    violations.push(linkCountViolation);
  } else if (linkCountViolation) {
    warnings.push(linkCountViolation);
  }

  violations.push(...findForbiddenViolations(body));
  violations.push(...findProvenanceViolations(input));
  violations.push(...findManualCoveredViolations(input));

  const duplicateViolation = findDuplicateViolation(input, fingerprint);

  if (duplicateViolation) violations.push(duplicateViolation);

  return {
    ok: violations.length === 0,
    checkedAt: input.now,
    fingerprint,
    bodyHash,
    violations,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/**
 * Generation-time validation. Keeps the full editorial bar so newly composed
 * drafts stay consistent with their templates.
 */
export function validateDraft(input: DraftValidationInput): EditorialValidationSummary {
  return runValidation(input, STRICT_RULES);
}

/**
 * Owner approval gate. Editorial labels and short bodies do not block an
 * explicit owner decision; they are returned as warnings. Every technical,
 * provenance, delivery and security check remains active.
 */
export function validateDraftForApproval(input: DraftValidationInput): EditorialValidationSummary {
  return runValidation(input, APPROVAL_RULES);
}
