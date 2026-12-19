import { createClient as createSupabaseClient } from '@/lib/supabase/server';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { initialsForName, parseAdminUserIds } from './logic';
export { displayNameForUser } from './logic';
import type { SupabaseClient } from '@supabase/supabase-js';

export type BarSeatRow = {
  id: number;
  user_id: string | null;
  display_name: string | null;
  taken_at: string | null;
  last_seen_at: string | null;
};

export type BarMessageRow = {
  id: string;
  user_id: string | null;
  seat_id: number | null;
  kind: 'guest' | 'piero' | 'system';
  display_name: string | null;
  body: string;
  created_at: string;
};

export type BarPieroStateRow = {
  id: number;
  thinking: boolean;
  thinking_since: string | null;
  last_silence_at: string | null;
  calls_this_hour: number;
  hour_started_at: string | null;
  spent_today_usd: number;
  day: string | null;
  last_call_at?: string | null;
  last_success_at?: string | null;
  last_error_at?: string | null;
  last_error_code?: string | null;
};

export type BarTvRow = {
  id: number;
  kind: 'video' | 'live' | 'playlist' | null;
  video_id: string | null;
  playlist_id: string | null;
  source_url: string | null;
  updated_at: string | null;
};

export type BarBoardRow = {
  id: string;
  user_id: string | null;
  display_name: string | null;
  kind: 'news' | 'notice';
  body: string;
  created_at: string;
  expires_at: string;
};

export function formatTv(row: BarTvRow | null) {
  if (!row || !row.kind || (!row.video_id && !row.playlist_id)) return null;
  return {
    kind: row.kind,
    videoId: row.video_id,
    playlistId: row.playlist_id,
    updatedAt: row.updated_at,
  };
}

export function formatBoardPost(row: BarBoardRow, myUserId: string | null) {
  return {
    id: row.id,
    kind: row.kind,
    body: row.body,
    name: row.display_name,
    mine: row.user_id !== null && row.user_id === myUserId,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export type BarUser = {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
};

export function barServiceClient(): SupabaseClient {
  return getServerSupabaseClient({ useServiceRole: true, retry: false });
}

export function barJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function logBarError(operation: string, error: unknown): void {
  console.error(`[bar] ${operation}`, error instanceof Error ? error.message : error);
}

export async function getBarUser(_request?: Request): Promise<BarUser | null> {
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return {
    id: data.user.id,
    email: data.user.email,
    user_metadata: data.user.user_metadata,
  };
}

export async function getActiveBan(
  supabase: SupabaseClient,
  userId: string
): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase
    .from('bar_bans')
    .select('user_id, until, reason')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (data.until && Date.parse(String(data.until)) <= Date.now()) return null;
  return data as Record<string, unknown>;
}

export async function getMySeat(
  supabase: SupabaseClient,
  userId: string
): Promise<BarSeatRow | null> {
  const { data, error } = await supabase
    .from('bar_seats')
    .select('id, user_id, display_name, taken_at, last_seen_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as BarSeatRow | null) ?? null;
}

export function formatMessage(row: BarMessageRow) {
  return {
    id: row.id,
    seatId: row.seat_id,
    kind: row.kind,
    body: row.body,
    name: row.display_name,
    createdAt: row.created_at,
  };
}

export function formatSeat(row: BarSeatRow, myUserId: string | null, revealNames: boolean) {
  const occupied = row.user_id !== null;
  return {
    id: row.id,
    occupied,
    name: revealNames && occupied ? row.display_name : null,
    initials: occupied ? initialsForName(row.display_name) : null,
    mine: occupied && row.user_id === myUserId,
  };
}

export function safePublicName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 80) : null;
}

export async function isAdminUser(supabase: SupabaseClient, user: BarUser): Promise<boolean> {
  if (parseAdminUserIds(process.env.ADMIN_USER_IDS).includes(user.id)) {
    return true;
  }
  const { data } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
  return (
    String(data?.role ?? '')
      .trim()
      .toUpperCase() === 'ADMIN'
  );
}

export async function requireBarAdmin(
  request: Request
): Promise<{ ok: true; user: BarUser | null } | { ok: false }> {
  const user = await getBarUser(request);
  if (!user) return { ok: false };
  if (!(await isAdminUser(barServiceClient(), user))) return { ok: false };
  return { ok: true, user };
}

export async function opportunisticCleanup(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc('bar_cleanup');
  if (error) logBarError('cleanup', error);
}
