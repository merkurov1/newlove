import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';

import { assertServerOnly } from '@/lib/serverOnly';
import { getCurrentUser } from '@/lib/serverAuth';
import {
  findActiveIdentityLink,
  type TempleIdentityLink,
} from '@/lib/temple/identityLinks';
import {
  resolveTempleIdentity,
  type TempleIdentity,
} from '@/lib/temple/identity';
import {
  ABSOLUTION_MAX_HISTORY_ITEMS,
  ABSOLUTION_TABLE,
  absolutionRecordFromRow,
  type AbsolutionRecord,
  type AbsolutionRecordRow,
} from '@/lib/absolution/records';

assertServerOnly('lib/absolution/profile');

export type AbsolutionViewer = {
  supabaseUserId: string | null;
  telegramUserId: string | null;
  identityKeys: string[];
  profileIds: string[];
};

type OwnedAbsolutionRow = AbsolutionRecordRow & {
  identity_key: string;
  supabase_user_id: string | null;
};

function viewerFromIds(
  supabaseUserId: string | null,
  telegramUserId: string | null
): AbsolutionViewer {
  const identityKeys: string[] = [];
  const profileIds: string[] = [];

  if (supabaseUserId) {
    identityKeys.push(`sb:${supabaseUserId}`);
    profileIds.push(supabaseUserId);
  }

  if (telegramUserId) {
    identityKeys.push(`tg:${telegramUserId}`);
    profileIds.push(`tg:${telegramUserId}`);
  }

  return { supabaseUserId, telegramUserId, identityKeys, profileIds };
}

async function withLink(
  supabaseAdmin: SupabaseClient,
  identity: TempleIdentity
): Promise<AbsolutionViewer> {
  let link: TempleIdentityLink | null = null;

  try {
    link = await findActiveIdentityLink(supabaseAdmin, identity);
  } catch {
    link = null;
  }

  if (identity.source === 'supabase') {
    return viewerFromIds(
      identity.userId,
      link ? link.telegramUserId : null
    );
  }

  return viewerFromIds(
    link ? link.supabaseUserId : null,
    identity.userId
  );
}

export async function resolveAbsolutionViewerFromRequest(
  request: Request,
  supabaseAdmin: SupabaseClient
): Promise<AbsolutionViewer | null> {
  let current: Awaited<ReturnType<typeof getCurrentUser>> = null;

  try {
    current = await getCurrentUser();
  } catch {
    current = null;
  }

  if (current?.id) {
    const displayName =
      (typeof current.profile?.name === 'string' && current.profile.name.trim()) ||
      (typeof current.user?.user_metadata?.name === 'string' &&
        current.user.user_metadata.name.trim()) ||
      current.email?.split('@')[0]?.trim() ||
      'Pilgrim';

    return withLink(supabaseAdmin, {
      key: `sb:${current.id}`,
      userId: current.id,
      displayName: displayName.slice(0, 120),
      source: 'supabase',
      email: current.email ?? null,
    });
  }

  let telegram: TempleIdentity | null = null;

  try {
    telegram = await resolveTempleIdentity(request, supabaseAdmin);
  } catch {
    telegram = null;
  }

  return telegram ? withLink(supabaseAdmin, telegram) : null;
}

export async function resolveAbsolutionViewerFromCookies(
  supabaseAdmin: SupabaseClient
): Promise<AbsolutionViewer | null> {
  const cookieStore = await cookies();
  const headerStore = await headers();

  const cookie = cookieStore
    .getAll()
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ');

  const request = new Request('https://absolution.internal/', {
    headers: {
      cookie,
      authorization: headerStore.get('authorization') || '',
    },
  });

  return resolveAbsolutionViewerFromRequest(request, supabaseAdmin);
}

export function viewerOwnsProfile(
  viewer: AbsolutionViewer | null,
  profileId: string
): boolean {
  return Boolean(viewer && viewer.profileIds.includes(profileId));
}

export async function listAbsolutionRecordsForViewer(
  supabaseAdmin: SupabaseClient,
  viewer: AbsolutionViewer,
  limit = ABSOLUTION_MAX_HISTORY_ITEMS
): Promise<AbsolutionRecord[]> {
  if (viewer.identityKeys.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from(ABSOLUTION_TABLE)
    .select('*')
    .in('identity_key', viewer.identityKeys)
    .order('issued_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, ABSOLUTION_MAX_HISTORY_ITEMS)));

  if (error) throw new Error('Could not load indulgences.');

  return ((data ?? []) as AbsolutionRecordRow[])
    .map((row) => absolutionRecordFromRow(row))
    .filter((record): record is AbsolutionRecord => record !== null);
}

export async function getAbsolutionRecordForViewer(
  supabaseAdmin: SupabaseClient,
  viewer: AbsolutionViewer,
  id: string
): Promise<AbsolutionRecord | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }

  const { data, error } = await supabaseAdmin
    .from(ABSOLUTION_TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error('Could not load the indulgence.');

  const row = data as OwnedAbsolutionRow | null;
  const record = absolutionRecordFromRow(row);

  if (!record || !row) return null;

  if (
    !viewer.identityKeys.includes(row.identity_key) &&
    !(
      viewer.supabaseUserId &&
      row.supabase_user_id === viewer.supabaseUserId
    )
  ) {
    return null;
  }

  return record;
}

export async function absolutionProfileUrlForViewer(
  supabaseAdmin: SupabaseClient,
  viewer: AbsolutionViewer
): Promise<string | null> {
  for (const id of viewer.profileIds) {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('username')
      .eq('id', id)
      .maybeSingle();

    if (error) continue;

    const username =
      typeof data?.username === 'string' ? data.username.trim() : '';

    if (username) return `/you/${encodeURIComponent(username)}`;
  }

  return null;
}
