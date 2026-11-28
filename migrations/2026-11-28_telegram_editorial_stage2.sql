-- Telegram ecosystem Stage 2: review-only editorial drafts.
--
-- Additive only and NOT applied automatically. It does not alter items,
-- distributions, temple_*, vigil_* or any existing delivery table. There is
-- deliberately no publication/outbox table and no `auto` mode in this
-- migration: Stage 2 approval records an approval, never a public post.
--
-- RLS is enabled on every new table. No policy is created and no privilege is
-- granted to public/anon/authenticated. service_role is the only reader/writer.
-- The journal grant is select + insert only, so application code cannot rewrite
-- an outcome.
--
-- Rollback: migrations/rollback/2026-11-28_telegram_editorial_stage2.rollback.sql

begin;

-- 1. Normalized source events: one row per (channel_key, source, source_id).
create table if not exists public.telegram_editorial_events (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null
    references public.telegram_channels(channel_key) on delete cascade,
  source text not null
    check (source in ('flow', 'journal', 'temple', 'vigil', 'owner')),
  source_id text not null
    check (length(source_id) between 1 and 200),
  event_kind text not null
    check (event_kind ~ '^[a-z][a-z0-9_]{1,79}$'),
  occurred_at timestamptz not null,
  fingerprint text not null
    check (fingerprint ~ '^[0-9a-f]{16,64}$'),
  payload jsonb not null default '{}'::jsonb,
  verified boolean not null default false,
  topic_key text,
  created_at timestamptz not null default now(),
  unique (channel_key, source, source_id)
);

create index if not exists telegram_editorial_events_channel_time_idx
  on public.telegram_editorial_events (channel_key, occurred_at desc);

comment on table public.telegram_editorial_events is
  'Stage 2 normalized public editorial events. Stable identity is (channel_key, source, source_id). No private chats, group transcripts or pierrot_tg_* rows.';

-- 2. Review-only drafts, including skipped and invalid ones.
create table if not exists public.telegram_editorial_drafts (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null
    references public.telegram_channels(channel_key) on delete cascade,
  format text not null
    check (format in (
      'daily_summary', 'project_update', 'flow_selection',
      'temple_report', 'personal_activity', 'pierrot_note'
    )),
  status text not null default 'draft'
    check (status in (
      'draft', 'edit_requested', 'approved', 'rejected',
      'skipped', 'delayed', 'cancelled'
    )),
  body text not null,
  body_hash text not null,
  fingerprint text not null,
  source_keys text[] not null default '{}',
  source_event_ids uuid[] not null default '{}',
  topic_keys text[] not null default '{}',
  mode text not null default 'review'
    check (mode = 'review'),
  reason text,
  approved_by bigint,
  approved_at timestamptz,
  delayed_until timestamptz,
  review_chat_id bigint,
  review_message_id bigint,
  validation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists telegram_editorial_drafts_channel_status_idx
  on public.telegram_editorial_drafts (channel_key, status, created_at desc);

create index if not exists telegram_editorial_drafts_channel_fingerprint_idx
  on public.telegram_editorial_drafts (channel_key, fingerprint, created_at desc);

comment on table public.telegram_editorial_drafts is
  'Stage 2 review-only drafts. mode is constrained to review; approval is not publication.';

-- 3. Append-only journal for every outcome, including skipped, delayed,
--    rejected, blocked and owner-covered events.
create table if not exists public.telegram_editorial_journal (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid
    references public.telegram_editorial_drafts(id) on delete restrict,
  event_ids uuid[] not null default '{}',
  channel_key text not null,
  action text not null
    check (action in (
      'draft_created', 'validation_blocked', 'approve', 'edit_requested',
      'edit_applied', 'skip', 'delay', 'reject', 'manual_covered',
      'owner_already_covered', 'duplicate_event', 'format_skipped'
    )),
  status text not null
    check (status in (
      'draft', 'edit_requested', 'approved', 'rejected',
      'skipped', 'delayed', 'blocked', 'covered'
    )),
  actor text not null
    check (actor in ('owner', 'system')),
  actor_telegram_id bigint,
  reason text,
  body_hash text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists telegram_editorial_journal_draft_idx
  on public.telegram_editorial_journal (draft_id, created_at);

create index if not exists telegram_editorial_journal_channel_time_idx
  on public.telegram_editorial_journal (channel_key, created_at desc);

comment on table public.telegram_editorial_journal is
  'Append-only Stage 2 decision journal. Granted select + insert to service_role only; no update/delete grant.';

-- 4. Owner "already covered" control. The Bot API cannot see manual channel
--    posts, so the owner marks the event explicitly.
create table if not exists public.telegram_editorial_manual_covered (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null,
  source text not null
    check (source in ('flow', 'journal', 'temple', 'vigil', 'owner')),
  source_id text not null
    check (length(source_id) between 1 and 200),
  covered_by bigint,
  reason text not null default 'owner_already_covered',
  covered_at timestamptz not null default now(),
  unique (channel_key, source, source_id)
);

comment on table public.telegram_editorial_manual_covered is
  'Owner-marked events that are already covered by a manual post. Selection excludes them; no channel history is read.';

-- 5. Operational flags. Both default off. Stage 3 adds publication settings;
--    Stage 2 never reads an autopublish flag because it has no publish path.
create table if not exists public.telegram_editorial_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.telegram_editorial_settings (key, value)
values
  ('editorial_enabled', 'false'::jsonb),
  ('manual_day', 'false'::jsonb)
on conflict (key) do nothing;

comment on table public.telegram_editorial_settings is
  'Stage 2 operational flags. editorial_enabled is off by default; manual_day suppresses automation.';

alter table public.telegram_editorial_events enable row level security;
alter table public.telegram_editorial_drafts enable row level security;
alter table public.telegram_editorial_journal enable row level security;
alter table public.telegram_editorial_manual_covered enable row level security;
alter table public.telegram_editorial_settings enable row level security;

revoke all on table public.telegram_editorial_events from public, anon, authenticated;
revoke all on table public.telegram_editorial_drafts from public, anon, authenticated;
revoke all on table public.telegram_editorial_journal from public, anon, authenticated;
revoke all on table public.telegram_editorial_manual_covered from public, anon, authenticated;
revoke all on table public.telegram_editorial_settings from public, anon, authenticated;

grant all on table public.telegram_editorial_events to service_role;
grant all on table public.telegram_editorial_drafts to service_role;
grant select, insert on table public.telegram_editorial_journal to service_role;
grant all on table public.telegram_editorial_manual_covered to service_role;
grant all on table public.telegram_editorial_settings to service_role;

commit;
