-- Pierrot's Bar: TV wall + news/notice board.
-- Run manually in the Supabase SQL editor. Idempotent: safe to re-run.
-- The /talks code tolerates these tables being absent (TV/board stay empty),
-- so code and migration can land in any order; nothing existing is altered.
--
-- Access model matches the other bar_* tables: RLS on, no public policies,
-- privileges revoked from anon/authenticated. Only the Next.js API with the
-- service-role key reads/writes, enforcing admin/seated/ban rules there.

begin;

create extension if not exists pgcrypto;

-- Exactly one row (id = 1): what is on the TV wall right now.
create table if not exists public.bar_tv_state (
  id smallint primary key check (id = 1),
  kind text check (kind is null or kind in ('video', 'live', 'playlist')),
  video_id text check (video_id is null or char_length(video_id) <= 20),
  playlist_id text check (playlist_id is null or char_length(playlist_id) <= 64),
  source_url text check (source_url is null or char_length(source_url) <= 500),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

insert into public.bar_tv_state (id)
values (1)
on conflict (id) do nothing;

-- News (owner) and notices (seated guests). A notice hangs for three days
-- by default; expiry is enforced on read, rows are kept for moderation.
create table if not exists public.bar_board_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  display_name text check (display_name is null or char_length(display_name) <= 60),
  kind text not null check (kind in ('news', 'notice')),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '3 days')
);

create index if not exists bar_board_posts_expires_idx
  on public.bar_board_posts (expires_at desc);
create index if not exists bar_board_posts_user_created_idx
  on public.bar_board_posts (user_id, created_at desc);

alter table public.bar_tv_state enable row level security;
alter table public.bar_board_posts enable row level security;

revoke all on public.bar_tv_state, public.bar_board_posts
  from public, anon, authenticated;
grant all on public.bar_tv_state, public.bar_board_posts
  to service_role;

commit;
