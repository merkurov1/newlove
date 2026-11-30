import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import { HEART_TABLES, normalizeHeartOwner, type HeartOwnerInput } from './fragments.server';
import { buildHeartLimits, type HeartLimits } from './limits';
import { buildHeartSummary, type HeartSummaryResult } from './state';

assertServerOnly('lib/heart/limits.server');

export type HeartLimitsResult =
  | { available: true; limits: HeartLimits }
  | { available: false; error: 'unavailable' | 'anonymous' };

export type HeartArtwork = {
  summary: HeartSummaryResult;
  filledIndices: number[];
  latestFragmentIndex: number | null;
  completedAt: string | null;
};

type HeartRow = {
  id?: unknown;
  fragments_count?: unknown;
  completed_at?: unknown;
};

type AwardRow = {
  awarded_fragments?: unknown;
  created_at?: unknown;
  source?: unknown;
};

type SlotRow = {
  fragment_index?: unknown;
  awarded_at?: unknown;
};

function readHeartRow(row: unknown): {
  id: string | null;
  fragments: number;
  completedAt: string | null;
} {
  const record = (row ?? {}) as HeartRow;

  return {
    id: typeof record.id === 'string' ? record.id : null,
    fragments:
      typeof record.fragments_count === 'number'
        ? record.fragments_count
        : Number(record.fragments_count) || 0,
    completedAt: typeof record.completed_at === 'string' ? record.completed_at : null,
  };
}

/**
 * Reads the public-safe artwork (count, occupied cell indices and latest cell)
 * for one canonical owner. Only aggregate positions leave this module; no event
 * ids, sources or Cast fields are returned.
 */
export async function loadHeartArtwork(
  supabaseAdmin: SupabaseClient,
  ownerInput: HeartOwnerInput
): Promise<HeartArtwork> {
  const owner = normalizeHeartOwner(ownerInput);

  if (!owner) {
    return {
      summary: { available: false, error: 'unavailable' },
      filledIndices: [],
      latestFragmentIndex: null,
      completedAt: null,
    };
  }

  try {
    const { data: heartData, error: heartError } = await supabaseAdmin
      .from(HEART_TABLES.hearts)
      .select('id,fragments_count,completed_at')
      .eq('owner_type', owner.type)
      .eq('owner_id', owner.id)
      .maybeSingle();

    if (heartError) {
      return {
        summary: { available: false, error: 'unavailable' },
        filledIndices: [],
        latestFragmentIndex: null,
        completedAt: null,
      };
    }

    const heart = readHeartRow(heartData);

    if (!heart.id) {
      return {
        summary: { available: true, summary: buildHeartSummary(0) },
        filledIndices: [],
        latestFragmentIndex: null,
        completedAt: null,
      };
    }

    const { data: slotData, error: slotError } = await supabaseAdmin
      .from(HEART_TABLES.slots)
      .select('fragment_index,awarded_at')
      .eq('heart_id', heart.id)
      .order('awarded_at', { ascending: true });

    const slots = slotError ? [] : ((slotData ?? []) as SlotRow[]);
    const filledIndices = Array.from(
      new Set(
        slots
          .map((slot) => Number(slot.fragment_index))
          .filter((index) => Number.isInteger(index) && index >= 0 && index < 100)
      )
    );
    const latestSlot = slots[slots.length - 1];
    const latestFragmentIndex =
      latestSlot && Number.isInteger(Number(latestSlot.fragment_index))
        ? Number(latestSlot.fragment_index)
        : null;

    // The journal count is authoritative. If a legacy/partial repair leaves the
    // slot table short, the renderer falls back to the deterministic fill order
    // so the visual count can never disagree with the stored aggregate.
    const summary = buildHeartSummary(heart.fragments);
    const completeSlots = filledIndices.length >= summary.fragments ? filledIndices : [];

    return {
      summary: { available: true, summary },
      filledIndices: completeSlots.slice(0, summary.fragments),
      latestFragmentIndex:
        latestFragmentIndex !== null && completeSlots.includes(latestFragmentIndex)
          ? latestFragmentIndex
          : (completeSlots[completeSlots.length - 1] ?? null),
      completedAt: heart.completedAt,
    };
  } catch {
    return {
      summary: { available: false, error: 'unavailable' },
      filledIndices: [],
      latestFragmentIndex: null,
      completedAt: null,
    };
  }
}

/** Owner-only limits; anonymous callers never reach this helper. */
export async function loadHeartLimits(
  supabaseAdmin: SupabaseClient,
  ownerInput: HeartOwnerInput,
  now: Date = new Date()
): Promise<HeartLimitsResult> {
  const owner = normalizeHeartOwner(ownerInput);

  if (!owner) return { available: false, error: 'anonymous' };

  try {
    const { data: heartData, error: heartError } = await supabaseAdmin
      .from(HEART_TABLES.hearts)
      .select('id,fragments_count,completed_at')
      .eq('owner_type', owner.type)
      .eq('owner_id', owner.id)
      .maybeSingle();

    if (heartError) return { available: false, error: 'unavailable' };

    const heart = readHeartRow(heartData);

    if (!heart.id) {
      return {
        available: true,
        limits: buildHeartLimits({
          fragments: 0,
          dailyFragments: 0,
          completedAt: null,
          now,
        }),
      };
    }

    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const [{ data: recentData }, { data: castData }] = await Promise.all([
      supabaseAdmin
        .from(HEART_TABLES.fragments)
        .select('awarded_fragments,created_at,source')
        .eq('heart_id', heart.id)
        .gt('awarded_fragments', 0)
        .gt('created_at', since)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from(HEART_TABLES.fragments)
        .select('awarded_fragments,created_at,source')
        .eq('heart_id', heart.id)
        .eq('source', 'CAST')
        .gt('awarded_fragments', 0)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const recent = ((recentData ?? []) as AwardRow[]).filter(
      (row) => Number(row.awarded_fragments) > 0
    );
    const dailyFragments = recent.reduce(
      (sum, row) => sum + Math.max(0, Number(row.awarded_fragments) || 0),
      0
    );
    const lastCastRow = castData as AwardRow | null;
    const lastCastAt =
      lastCastRow && typeof lastCastRow.created_at === 'string' ? lastCastRow.created_at : null;
    const lastVigilRow = recent.find((row) => row.source === 'VIGIL_SPARK');
    const lastVigilAt =
      typeof lastVigilRow?.created_at === 'string' ? lastVigilRow.created_at : null;

    return {
      available: true,
      limits: buildHeartLimits({
        fragments: heart.fragments,
        dailyFragments,
        lastCastAt,
        lastVigilAt,
        completedAt: heart.completedAt,
        now,
      }),
    };
  } catch {
    return { available: false, error: 'unavailable' };
  }
}
