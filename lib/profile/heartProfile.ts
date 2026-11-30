import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  PROFILE_USERNAME_MAX_LENGTH,
  emailLocalPart,
  profileUsernameCandidate,
} from '@/lib/profile/username';

assertServerOnly('lib/profile/heartProfile');

export const HEART_PROFILE_TABLE = 'users' as const;
const MAX_USERNAME_ATTEMPTS = 24;

export type SupabaseHeartProfileInput = {
  id: string;
  email: string | null;
  displayName: string;
};

export type HeartProfileResult = {
  id: string;
  username: string;
  created: boolean;
};

type ProfileRow = {
  id?: unknown;
  username?: unknown;
};

type DatabaseError = {
  code?: unknown;
};

function initialUsernameSource(input: SupabaseHeartProfileInput): string {
  return emailLocalPart(input.email) || `user_${input.id.replace(/[^a-z0-9]/gi, '').slice(0, 8)}`;
}

function syntheticEmail(input: SupabaseHeartProfileInput): string {
  if (input.email?.trim()) return input.email.trim();

  return `sb-${input.id}@supabase.invalid`;
}

function profileName(input: SupabaseHeartProfileInput): string {
  return (input.displayName?.trim() || initialUsernameSource(input) || 'Pilgrim').slice(0, 120);
}

function isUniqueViolation(error: DatabaseError | null): boolean {
  return error?.code === '23505';
}

function normalizeRow(row: ProfileRow | null): ProfileRow | null {
  return row && typeof row.id === 'string' ? row : null;
}

function rowUsername(row: ProfileRow | null): string {
  return row && typeof row.username === 'string' ? row.username.trim() : '';
}

async function readProfile(
  supabaseAdmin: SupabaseClient,
  profileId: string
): Promise<ProfileRow | null> {
  const { data, error } = await supabaseAdmin
    .from(HEART_PROFILE_TABLE)
    .select('id,username')
    .eq('id', profileId)
    .maybeSingle();

  if (error) {
    throw new Error('Could not read the public profile.');
  }

  return normalizeRow(data as ProfileRow | null);
}

function resultFor(row: ProfileRow | null, created: boolean): HeartProfileResult | null {
  if (!row || typeof row.id !== 'string') return null;

  const username = rowUsername(row);

  if (!username) return null;

  return { id: row.id, username, created };
}

async function assignUsername(
  supabaseAdmin: SupabaseClient,
  input: SupabaseHeartProfileInput,
  profileId: string,
  base: string
): Promise<HeartProfileResult | null> {
  const identityKey = `sb:${input.id}`;

  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt += 1) {
    const username = profileUsernameCandidate(base, identityKey, attempt);

    const { data, error } = await supabaseAdmin
      .from(HEART_PROFILE_TABLE)
      .update({ username })
      .eq('id', profileId)
      .or('username.is.null,username.eq.')
      .select('id,username')
      .maybeSingle();

    if (!error) {
      const updated = resultFor(data as ProfileRow, false);

      if (updated) return updated;

      // Another request assigned the username between the read and this
      // conditional update. Return the value it committed.
      const current = await readProfile(supabaseAdmin, profileId);
      const existing = resultFor(current, false);

      if (existing) return existing;

      continue;
    }

    if (!isUniqueViolation(error)) {
      throw new Error('Could not assign a public username.');
    }

    // A concurrent creation may have produced this identity first.
    const raced = await readProfile(supabaseAdmin, profileId);
    const existing = resultFor(raced, false);

    if (existing) return existing;

    // Otherwise the candidate belongs to another profile. Move to the next
    // deterministic suffix.
  }

  return null;
}

async function createProfile(
  supabaseAdmin: SupabaseClient,
  input: SupabaseHeartProfileInput,
  profileId: string,
  base: string
): Promise<HeartProfileResult> {
  const identityKey = `sb:${input.id}`;
  const email = syntheticEmail(input);
  const name = profileName(input);

  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt += 1) {
    const username = profileUsernameCandidate(base, identityKey, attempt);

    const { data, error } = await supabaseAdmin
      .from(HEART_PROFILE_TABLE)
      .insert({
        id: profileId,
        email,
        username,
        name,
      })
      .select('id,username')
      .maybeSingle();

    if (!error) {
      const created = resultFor(data as ProfileRow, true);

      if (created) return created;

      throw new Error('Could not create the public profile.');
    }

    if (!isUniqueViolation(error)) {
      throw new Error('Could not create the public profile.');
    }

    // `id` is the stable identity key. If this is a concurrent first click,
    // the other request already created the one allowed profile.
    const raced = await readProfile(supabaseAdmin, profileId);

    if (raced) {
      const existing = resultFor(raced, false);

      if (existing) return existing;

      const repaired = await assignUsername(supabaseAdmin, input, profileId, base);

      if (repaired) return repaired;
    }

    // A unique collision with another profile advances to the next
    // deterministic username. An email collision can never succeed, so the
    // bounded loop reports a generic failure after exhausting candidates.
  }

  throw new Error('Could not reserve a unique public username.');
}

/**
 * Finds or creates the public `users` profile for a verified Supabase account.
 *
 * Telegram browser profiles are not written here: they already live in the
 * private `temple_users` table and `/you/tg-<id>` is their reserved route.
 *
 * Existing usernames and all other profile fields are preserved; only a
 * missing username is filled in. `public.users.id` is the primary key, so
 * concurrent first clicks cannot create duplicate profiles.
 */
export async function ensureSupabaseHeartProfile(
  supabaseAdmin: SupabaseClient,
  input: SupabaseHeartProfileInput
): Promise<HeartProfileResult> {
  const profileId = input.id;
  const base = initialUsernameSource(input).slice(0, PROFILE_USERNAME_MAX_LENGTH);

  const existing = await readProfile(supabaseAdmin, profileId);

  if (existing) {
    const current = resultFor(existing, false);

    if (current) return current;

    const assigned = await assignUsername(supabaseAdmin, input, profileId, base);

    if (assigned) return assigned;

    throw new Error('Could not assign a public username.');
  }

  return createProfile(supabaseAdmin, input, profileId, base);
}

export default ensureSupabaseHeartProfile;
