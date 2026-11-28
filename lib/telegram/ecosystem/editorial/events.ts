/**
 * Source-event normalization.
 *
 * Only the five approved public editorial sources can enter this module:
 * `flow`, `journal`, `temple`, `vigil` and explicit `owner` milestone notes.
 * Private chats, group transcripts, DMs and the `pierrot_tg_*` assistant store
 * have no ingestion path here. A payload that looks like a transcript is
 * rejected instead of being silently accepted.
 */

import { hashFingerprint } from './fingerprint';
import {
  EDITORIAL_CHANNEL_KEY,
  isEditorialSource,
  type EditorialEvent,
  type EditorialEventInput,
  type EditorialEventNormalization,
  type EditorialEventPayload,
} from './types';

export const PRIVATE_PAYLOAD_KEYS = [
  'messages',
  'transcript',
  'transcripts',
  'privatechat',
  'private_chat',
  'groupmessages',
  'group_messages',
  'dm',
  'dms',
  'directmessage',
  'direct_message',
  'confession',
  'confessions',
  'castanswer',
  'cast_answer',
  'castanswers',
  'cast_answers',
  'whispertext',
  'whisper_text',
  'absolutionidentity',
  'absolution_identity',
] as const;

function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_/g, '');
}

const PRIVATE_PAYLOAD_KEY_SET = new Set<string>(PRIVATE_PAYLOAD_KEYS.map(normalizeKey));
const PRIVATE_PAYLOAD_KEY_PATTERN = /pierrot_tg_/i;
const FORBIDDEN_PAYLOAD_VALUE = /pierrot_tg_|lib\/pierrot\/telegram\/store/i;
const EVENT_KIND_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;
const CHANNEL_KEY_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;
const SOURCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/;
const FINGERPRINT_PATTERN = /^[0-9a-f]{16,64}$/;

function inspectPayload(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') {
    return FORBIDDEN_PAYLOAD_VALUE.test(value)
      ? `payload.${path} refers to a private Pierrot transcript store`
      : null;
  }

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const problem = inspectPayload(value[index], `${path}[${index}]`);
      if (problem) return problem;
    }

    return null;
  }

  if (typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (PRIVATE_PAYLOAD_KEY_PATTERN.test(key) || PRIVATE_PAYLOAD_KEY_SET.has(normalizeKey(key))) {
        return `payload.${path}.${key} is private or group-origin content`;
      }

      const problem = inspectPayload(entry, path ? `${path}.${key}` : key);
      if (problem) return problem;
    }
  }

  return null;
}

function normalizeSourceId(value: unknown): string | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value !== 0 ? String(value) : null;
  }

  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  return SOURCE_ID_PATTERN.test(trimmed) ? trimmed : null;
}

function normalizeOccurredAt(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;

  const parsed = typeof value === 'number' ? value : Date.parse(value);

  if (!Number.isFinite(parsed)) return null;

  const date = new Date(parsed);

  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function normalizePayload(value: unknown): EditorialEventPayload | null {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  return value as EditorialEventPayload;
}

function normalizeFingerprint(value: unknown, fallbackInput: unknown): string {
  if (typeof value === 'string' && FINGERPRINT_PATTERN.test(value)) {
    return value.toLowerCase();
  }

  return hashFingerprint(JSON.stringify(fallbackInput));
}

/**
 * Validates and canonicalizes one event. Identity is
 * `(channel_key, source, source_id)`; the fingerprint is a deterministic hash
 * of the event content and is never used as identity.
 */
export function normalizeEvent(input: EditorialEventInput): EditorialEventNormalization {
  const channelKey =
    typeof input.channelKey === 'string' && input.channelKey.trim()
      ? input.channelKey.trim()
      : EDITORIAL_CHANNEL_KEY;

  if (!CHANNEL_KEY_PATTERN.test(channelKey)) {
    return { ok: false, code: 'invalid_channel', message: 'channelKey is not a registry key' };
  }

  if (!isEditorialSource(input.source)) {
    return {
      ok: false,
      code: 'source_not_allowed',
      message: 'source must be one of flow, journal, temple, vigil, owner',
    };
  }

  const sourceId = normalizeSourceId(input.sourceId);

  if (!sourceId) {
    return { ok: false, code: 'invalid_source_id', message: 'sourceId is missing or malformed' };
  }

  if (typeof input.eventKind !== 'string' || !EVENT_KIND_PATTERN.test(input.eventKind.trim())) {
    return { ok: false, code: 'invalid_event_kind', message: 'eventKind is missing or malformed' };
  }

  const occurredAt = normalizeOccurredAt(input.occurredAt);

  if (!occurredAt) {
    return { ok: false, code: 'invalid_occurred_at', message: 'occurredAt is not a valid time' };
  }

  const payload = normalizePayload(input.payload);

  if (!payload) {
    return { ok: false, code: 'invalid_payload', message: 'payload must be a plain object' };
  }

  const payloadProblem = inspectPayload(payload, 'payload');

  if (payloadProblem) {
    return { ok: false, code: 'private_content_rejected', message: payloadProblem };
  }

  const eventKind = input.eventKind.trim();
  const topicKey =
    typeof input.topicKey === 'string' && input.topicKey.trim() ? input.topicKey.trim() : null;

  return {
    ok: true,
    event: {
      ...(typeof input.id === 'string' && input.id.trim() ? { id: input.id.trim() } : {}),
      channelKey,
      source: input.source,
      sourceId,
      eventKind,
      occurredAt,
      fingerprint: normalizeFingerprint(input.fingerprint, {
        source: input.source,
        sourceId,
        eventKind,
        occurredAt,
        payload,
      }),
      payload,
      verified: input.verified === true,
      topicKey,
      identityKey: `${channelKey}:${input.source}:${sourceId}`,
    },
  };
}

export type NormalizedEventBatch = {
  events: EditorialEvent[];
  duplicates: Array<{ identityKey: string; source: string; sourceId: string }>;
  rejected: Array<{ code: string; message: string }>;
};

function canonicalPayload(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Normalizes a batch and removes duplicate identities deterministically.
 * Duplicates are reported, never silently dropped, so the journal can record
 * that a repeated webhook or replay did not create a second event.
 */
export function normalizeEvents(inputs: readonly EditorialEventInput[]): NormalizedEventBatch {
  const byIdentity = new Map<string, EditorialEvent>();
  const duplicates: NormalizedEventBatch['duplicates'] = [];
  const rejected: NormalizedEventBatch['rejected'] = [];

  for (const input of inputs) {
    const result = normalizeEvent(input);

    if (!result.ok) {
      rejected.push({ code: result.code, message: result.message });
      continue;
    }

    const existing = byIdentity.get(result.event.identityKey);

    if (!existing) {
      byIdentity.set(result.event.identityKey, result.event);
      continue;
    }

    duplicates.push({
      identityKey: result.event.identityKey,
      source: result.event.source,
      sourceId: result.event.sourceId,
    });

    // Same identity, different payload: keep the earlier occurrence, then the
    // lexicographically smaller payload. The choice is stable across runs.
    const existingPayload = canonicalPayload(existing.payload);
    const candidatePayload = canonicalPayload(result.event.payload);
    const existingOccurredAt = Date.parse(existing.occurredAt);
    const candidateOccurredAt = Date.parse(result.event.occurredAt);

    if (
      candidateOccurredAt < existingOccurredAt ||
      (candidateOccurredAt === existingOccurredAt && candidatePayload < existingPayload)
    ) {
      byIdentity.set(result.event.identityKey, result.event);
    }
  }

  const events = [...byIdentity.values()].sort((left, right) => {
    const byTime = Date.parse(left.occurredAt) - Date.parse(right.occurredAt);
    return byTime !== 0 ? byTime : left.identityKey.localeCompare(right.identityKey);
  });

  return { events, duplicates, rejected };
}
