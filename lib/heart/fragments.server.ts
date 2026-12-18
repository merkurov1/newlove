import { createHash, createHmac } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import type { TempleIdentity } from '@/lib/temple/identity';
import { findActiveIdentityLink, type TempleIdentityLink } from '@/lib/temple/identityLinks';
import { HEART_FRAGMENT_TOTAL } from './constants';
import {
  buildFragmentCandidateOrder,
  normalizeHeartAwardSource,
  normalizeHeartOwnerType,
  type HeartAwardSource,
  type HeartOwner,
  type HeartOwnerType,
} from './awards';
import { generateHeartLayout } from './layout';
import { buildHeartSummary, type HeartSummary, type HeartSummaryResult } from './state';

assertServerOnly('lib/heart/fragments.server');

export const HEART_TABLES = {
  hearts: 'hearts',
  fragments: 'heart_fragments',
  slots: 'heart_fragment_slots',
  publicSummaries: 'heart_public_summaries',
  /** Compatibility views over the real existing profile tables. */
  telegramProfiles: 'telegram_profiles',
  telegramUsers: 'temple_users',
  profileSections: 'profile_sections',
  users: 'users',
  legacyProfiles: 'profiles',
  identityLinks: 'temple_identity_links',
} as const;

export const HEART_AWARD_RPC = 'award_heart_fragments';

const MAX_EVENT_ID_LENGTH = 200;
const MAX_OWNER_ID_LENGTH = 128;
const ADJACENCY_CACHE_LIMIT = 32;

const adjacencyCache = new Map<string, readonly (readonly number[])[]>();

export type HeartOwnerInput =
  | HeartOwner
  | (Record<string, unknown> & {
      type?: unknown;
      ownerType?: unknown;
      owner_type?: unknown;
      id?: unknown;
      ownerId?: unknown;
      owner_id?: unknown;
      supabaseUserId?: unknown;
      supabase_user_id?: unknown;
    })
  | string
  | null
  | undefined;

export type AwardFragmentsOptions = {
  now?: Date;
  secret?: string;
  seed?: string;
  supabaseUserId?: string | null;
  /** Test/advanced override; the server derives it from the seeded layout. */
  adjacency?: readonly (readonly number[])[];
};

export type AwardFragmentsReason =
  | 'awarded'
  | 'duplicate'
  | 'daily_limit'
  | 'cast_cooldown'
  | 'complete'
  | 'no_capacity'
  | 'anonymous'
  | 'invalid_source'
  | 'invalid_event'
  | 'invalid_seed'
  | 'unavailable'
  | 'error';

export type AwardFragmentsResult = {
  ok: boolean;
  awarded: boolean;
  duplicate: boolean;
  fragmentsAwarded: number;
  fragments: number;
  total: typeof HEART_FRAGMENT_TOTAL;
  state: HeartSummary['state'];
  heartId: string | null;
  eventId: string;
  reason: AwardFragmentsReason;
  completedAt: string | null;
  dailyFragments: number;
  fragmentIndices: number[];
};

function emptyAwardResult(reason: AwardFragmentsReason, eventId = ''): AwardFragmentsResult {
  return {
    ok: reason !== 'error' && reason !== 'unavailable',
    awarded: false,
    duplicate: false,
    fragmentsAwarded: 0,
    fragments: 0,
    total: HEART_FRAGMENT_TOTAL,
    state: 'empty',
    heartId: null,
    eventId,
    reason,
    completedAt: null,
    dailyFragments: 0,
    fragmentIndices: [],
  };
}

function normalizeOwnerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const normalized = value.trim();

  if (normalized.length === 0 || normalized.length > MAX_OWNER_ID_LENGTH) {
    return null;
  }

  return normalized;
}

function readObjectValue(source: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined) return source[key];
  }

  return undefined;
}

/**
 * Accepts the canonical owner object plus a few compatibility aliases. It never
 * accepts a display name, email or username as an owner id.
 */
export function normalizeHeartOwner(input: HeartOwnerInput): HeartOwner | null {
  if (typeof input === 'string') {
    const id = normalizeOwnerId(input);

    return id ? { type: 'supabase', id, supabaseUserId: id } : null;
  }

  if (!input || typeof input !== 'object') return null;

  const record = input as Record<string, unknown>;
  const type = normalizeHeartOwnerType(
    readObjectValue(record, ['type', 'ownerType', 'owner_type'])
  );
  const id = normalizeOwnerId(readObjectValue(record, ['id', 'ownerId', 'owner_id']));
  const rawSupabaseId = readObjectValue(record, ['supabaseUserId', 'supabase_user_id']);
  const supabaseUserId =
    typeof rawSupabaseId === 'string' && rawSupabaseId.trim()
      ? rawSupabaseId.trim()
      : type === 'supabase'
        ? id
        : null;

  if (!type || !id) return null;

  return { type, id, supabaseUserId };
}

/**
 * Maps a credential-verified Temple identity to a heart owner.
 *
 * An active explicit link uses the link id as the canonical owner (matching the
 * existing `lnk:` cooldown namespace). No history is transferred: the owner is
 * a stable key for future awards, not a merge of old rows.
 */
export async function resolveHeartOwner(
  supabaseAdmin: SupabaseClient,
  identity: TempleIdentity
): Promise<HeartOwner> {
  return (await resolveHeartOwnerDetails(supabaseAdmin, identity)).owner;
}

export type ResolvedHeartOwner = {
  owner: HeartOwner;
  link: TempleIdentityLink | null;
};

/**
 * Resolves the canonical award owner and exposes the verified link used for
 * profile ownership checks. Keeping both results together prevents a profile
 * page from implementing a second, subtly different linking rule.
 */
export async function resolveHeartOwnerDetails(
  supabaseAdmin: SupabaseClient,
  identity: TempleIdentity
): Promise<ResolvedHeartOwner> {
  const link = await findActiveIdentityLink(supabaseAdmin, identity);

  if (link) {
    return {
      link,
      owner: {
        type: 'link',
        id: link.id,
        supabaseUserId: link.supabaseUserId,
      },
    };
  }

  return {
    link: null,
    owner:
      identity.source === 'supabase'
        ? { type: 'supabase', id: identity.userId, supabaseUserId: identity.userId }
        : { type: 'telegram', id: identity.userId, supabaseUserId: null },
  };
}

function heartSeedSecret(explicit?: string): string {
  const configured =
    explicit ||
    process.env.HEART_SEED_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.NEXT_JWT_SECRET;

  if (configured && configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('HEART_SEED_SECRET is not configured.');
  }

  return 'heart-profile-development-seed';
}

/**
 * First 8 bytes of HMAC-SHA256(secret, `${owner_type}:${owner_id}`), encoded as
 * 16 lowercase hex characters. The raw secret and raw owner id never leave the
 * server in a public DTO.
 */
export function deriveHeartSeed(
  ownerType: HeartOwnerType | string,
  ownerId: string,
  secret?: string
): string {
  const type = normalizeHeartOwnerType(ownerType);
  const id = normalizeOwnerId(ownerId);

  if (!type || !id) {
    throw new Error('A valid owner_type and owner_id are required for a heart seed.');
  }

  return createHmac('sha256', heartSeedSecret(secret))
    .update(`${type}:${id}`)
    .digest()
    .subarray(0, 8)
    .toString('hex');
}

function layoutAdjacency(seed: string): readonly (readonly number[])[] {
  const cached = adjacencyCache.get(seed);

  if (cached) return cached;

  const adjacency = generateHeartLayout(seed).adjacency.map((neighbors) => [...neighbors]);

  if (adjacencyCache.size >= ADJACENCY_CACHE_LIMIT) {
    const oldest = adjacencyCache.keys().next().value;

    if (typeof oldest === 'string') adjacencyCache.delete(oldest);
  }

  adjacencyCache.set(seed, adjacency);

  return adjacency;
}

function toFiniteInteger(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;
}

function normalizeAwardReason(value: unknown): AwardFragmentsReason {
  switch (value) {
    case 'awarded':
    case 'duplicate':
    case 'daily_limit':
    case 'cast_cooldown':
    case 'complete':
    case 'no_capacity':
    case 'anonymous':
    case 'invalid_source':
    case 'invalid_event':
    case 'invalid_seed':
    case 'unavailable':
      return value;
    default:
      return 'error';
  }
}

function normalizeAwardResult(payload: unknown, eventId: string): AwardFragmentsResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return emptyAwardResult('error', eventId);
  }

  const record = payload as Record<string, unknown>;
  const fragments = Math.min(HEART_FRAGMENT_TOTAL, toFiniteInteger(record.fragments));
  const summary = buildHeartSummary(fragments);
  const reason = normalizeAwardReason(record.reason);

  return {
    ok: record.ok === true,
    awarded: record.awarded === true,
    duplicate: record.duplicate === true,
    fragmentsAwarded: Math.min(3, toFiniteInteger(record.fragmentsAwarded)),
    fragments: summary.fragments,
    total: HEART_FRAGMENT_TOTAL,
    state: summary.state,
    heartId: typeof record.heartId === 'string' && record.heartId ? record.heartId : null,
    eventId: typeof record.eventId === 'string' && record.eventId ? record.eventId : eventId,
    reason,
    completedAt:
      typeof record.completedAt === 'string' && record.completedAt ? record.completedAt : null,
    dailyFragments: Math.min(3, toFiniteInteger(record.dailyFragments)),
    fragmentIndices: Array.isArray(record.fragmentIndices)
      ? record.fragmentIndices
          .map((value) => toFiniteInteger(value))
          .filter((value) => value >= 0 && value < HEART_FRAGMENT_TOTAL)
      : [],
  };
}

function unavailableReason(message: string): AwardFragmentsReason {
  const normalized = message.toLowerCase();

  return normalized.includes('does not exist') ||
    normalized.includes('schema cache') ||
    normalized.includes('could not find the function') ||
    normalized.includes('pgrst202')
    ? 'unavailable'
    : 'error';
}

/**
 * Opaque log reference for a server event id. Event ids include the verified
 * identity namespace (for example `vigil:tg:<id>:<timestamp>`), so logs must
 * never contain a prefix of the raw value.
 */
function eventLogReference(eventId: string): string {
  return createHash('sha256').update(eventId).digest('hex').slice(0, 12);
}

/**
 * Transactional, idempotent fragment award.
 *
 * The database RPC owns the row lock, unique event id, 24h fragment budget,
 * Cast cooldown, 100 cap, cell selection and journal insert. This helper only
 * validates server-derived inputs, derives the HMAC seed and maps failures to a
 * best-effort result so an award problem never breaks the already committed
 * ritual.
 */
export async function awardFragments(
  supabaseAdmin: SupabaseClient,
  ownerInput: HeartOwnerInput,
  sourceInput: HeartAwardSource | string | null | undefined,
  eventIdInput: string | null | undefined,
  options: AwardFragmentsOptions = {}
): Promise<AwardFragmentsResult> {
  const owner = normalizeHeartOwner(ownerInput);

  if (!owner) return emptyAwardResult('anonymous');

  const source = normalizeHeartAwardSource(sourceInput);

  if (!source) return emptyAwardResult('invalid_source');

  const eventId = typeof eventIdInput === 'string' ? eventIdInput.trim() : '';

  if (!eventId || eventId.length > MAX_EVENT_ID_LENGTH) {
    return emptyAwardResult('invalid_event', eventId);
  }

  let seed: string;

  try {
    seed =
      typeof options.seed === 'string' && /^[0-9a-f]{16}$/.test(options.seed)
        ? options.seed
        : deriveHeartSeed(owner.type, owner.id, options.secret);
  } catch {
    return emptyAwardResult('invalid_seed', eventId);
  }

  const now = options.now instanceof Date ? options.now : new Date();
  const candidateOrder = buildFragmentCandidateOrder(seed, source, eventId);
  let adjacency: readonly (readonly number[])[] = [];

  if (source === 'CAST') {
    try {
      adjacency = options.adjacency ?? layoutAdjacency(seed);
    } catch {
      adjacency = [];
    }
  }

  const supabaseUserId =
    options.supabaseUserId !== undefined ? options.supabaseUserId : (owner.supabaseUserId ?? null);

  try {
    const { data, error } = await supabaseAdmin.rpc(HEART_AWARD_RPC, {
      p_owner_type: owner.type,
      p_owner_id: owner.id,
      p_supabase_user_id: supabaseUserId,
      p_source: source,
      p_source_event_id: eventId,
      p_seed: seed,
      p_candidate_order: candidateOrder,
      p_adjacency: adjacency,
      p_now: now.toISOString(),
    });

    if (error) {
      const reason = unavailableReason(error.message || '');

      console.warn('[heart] fragment award skipped:', {
        reason,
        source,
        eventKeyHash: eventLogReference(eventId),
      });

      return emptyAwardResult(reason, eventId);
    }

    return normalizeAwardResult(data, eventId);
  } catch (error) {
    console.warn('[heart] fragment award failed:', {
      source,
      eventKeyHash: eventLogReference(eventId),
      error: error instanceof Error ? error.message : 'unknown error',
    });

    return emptyAwardResult('unavailable', eventId);
  }
}

/**
 * Lazily creates the heart row with an atomic upsert. Awards use the same lazy
 * insert inside the RPC; this helper is for read/bootstrap paths.
 */
export async function ensureHeart(
  supabaseAdmin: SupabaseClient,
  ownerInput: HeartOwnerInput,
  options: AwardFragmentsOptions = {}
): Promise<{ heartId: string | null; seed: string | null; summary: HeartSummaryResult }> {
  const owner = normalizeHeartOwner(ownerInput);

  if (!owner) {
    return {
      heartId: null,
      seed: null,
      summary: { available: false, error: 'unavailable' },
    };
  }

  let seed: string;

  try {
    seed =
      typeof options.seed === 'string' && /^[0-9a-f]{16}$/.test(options.seed)
        ? options.seed
        : deriveHeartSeed(owner.type, owner.id, options.secret);
  } catch {
    return {
      heartId: null,
      seed: null,
      summary: { available: false, error: 'unavailable' },
    };
  }

  const now = options.now instanceof Date ? options.now : new Date();
  const supabaseUserId =
    options.supabaseUserId !== undefined ? options.supabaseUserId : (owner.supabaseUserId ?? null);

  try {
    const { data, error } = await supabaseAdmin
      .from(HEART_TABLES.hearts)
      .upsert(
        {
          owner_type: owner.type,
          owner_id: owner.id,
          supabase_user_id: supabaseUserId,
          seed,
          updated_at: now.toISOString(),
        },
        {
          onConflict: 'owner_type,owner_id',
          ignoreDuplicates: true,
        }
      )
      .select('id,fragments_count,completed_at')
      .maybeSingle();

    if (error) {
      return {
        heartId: null,
        seed,
        summary: { available: false, error: 'unavailable' },
      };
    }

    let row = data as { id?: unknown; fragments_count?: unknown } | null;

    // `ON CONFLICT DO NOTHING RETURNING ...` returns no row when the atomic
    // insert lost the race. Read the existing row instead of reporting failure.
    if (typeof row?.id !== 'string') {
      const existing = await supabaseAdmin
        .from(HEART_TABLES.hearts)
        .select('id,fragments_count,completed_at')
        .eq('owner_type', owner.type)
        .eq('owner_id', owner.id)
        .maybeSingle();

      if (existing.error) {
        return {
          heartId: null,
          seed,
          summary: { available: false, error: 'unavailable' },
        };
      }

      row = existing.data as {
        id?: unknown;
        fragments_count?: unknown;
      } | null;
    }

    return {
      heartId: typeof row?.id === 'string' ? row.id : null,
      seed,
      summary: {
        available: true,
        summary: buildHeartSummary(row?.fragments_count ?? 0),
      },
    };
  } catch {
    return {
      heartId: null,
      seed,
      summary: { available: false, error: 'unavailable' },
    };
  }
}

async function readHeartSummary(
  supabaseAdmin: SupabaseClient,
  owner: HeartOwner
): Promise<HeartSummaryResult> {
  try {
    const { data, error } = await supabaseAdmin
      .from(HEART_TABLES.hearts)
      .select('fragments_count')
      .eq('owner_type', owner.type)
      .eq('owner_id', owner.id)
      .maybeSingle();

    if (error) {
      return { available: false, error: 'unavailable' };
    }

    const row = data as { fragments_count?: unknown } | null;

    return {
      available: true,
      summary: buildHeartSummary(row?.fragments_count ?? 0),
    };
  } catch {
    return { available: false, error: 'unavailable' };
  }
}

/**
 * Service-role summary for the owner's private settings page or an explicit
 * owner lookup. A string is treated as a Supabase profile id for compatibility.
 */
export async function loadHeartSummary(
  supabaseAdmin: SupabaseClient,
  ownerInput: HeartOwnerInput
): Promise<HeartSummaryResult> {
  const owner = normalizeHeartOwner(ownerInput);

  if (!owner) return { available: false, error: 'unavailable' };

  return readHeartSummary(supabaseAdmin, owner);
}

/** Public-safe aggregate by the existing public username. */
export async function loadPublicHeartSummary(
  supabaseAdmin: SupabaseClient,
  username: string | null | undefined
): Promise<HeartSummaryResult> {
  const normalized = typeof username === 'string' ? username.trim().toLowerCase() : '';

  if (!normalized) return { available: false, error: 'unavailable' };

  try {
    const { data, error } = await supabaseAdmin
      .from(HEART_TABLES.publicSummaries)
      .select('fragments')
      .eq('username', normalized)
      .maybeSingle();

    if (error) {
      return { available: false, error: 'unavailable' };
    }

    const row = data as { fragments?: unknown } | null;

    return {
      available: true,
      summary: buildHeartSummary(row?.fragments ?? 0),
    };
  } catch {
    return { available: false, error: 'unavailable' };
  }
}

export type { HeartOwner, HeartOwnerType, HeartSummary, HeartSummaryResult };
