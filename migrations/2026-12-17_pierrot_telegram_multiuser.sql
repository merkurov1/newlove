-- ============================================================================
-- Pierrot multi-user Telegram assistant (profiles, memory, update lifecycle)
--
-- STATUS: prepared for manual review. Additive only. Do not apply automatically.
--
-- This migration also creates telegram_update_leases, but that table is NOT
-- required to apply this whole feature. For webhook idempotency alone, use the
-- smaller reviewed migration 2026-11-29_pierrot_telegram_update_leases.sql.
--
-- Every Telegram sender gets one profile per context scope:
--   private, private:t<topic>, group:<chat>, group:<chat>:t<topic>,
--   inline:<sender>, guest:<chat>.
-- Messages and memories are filtered by the opaque profile UUID. There is no
-- join to owner conversations, Brain, projects, analytics or the isolated
-- personal-assistant tables. Access is deny-by-default; only the service role
-- may read or write.
-- ============================================================================

begin;

create table if not exists public.pierrot_tg_profiles (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id bigint not null,
  scope_key text not null,
  display_name text,
  memory_enabled boolean not null default true,
  history_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pierrot_tg_profiles_telegram_user_id_check
    check (telegram_user_id > 0),
  constraint pierrot_tg_profiles_scope_key_check
    check (char_length(scope_key) between 3 and 160),
  constraint pierrot_tg_profiles_display_name_check
    check (display_name is null or char_length(display_name) between 1 and 120),
  constraint pierrot_tg_profiles_user_scope_uidx
    unique (telegram_user_id, scope_key)
);

comment on table public.pierrot_tg_profiles is
  'Per-Telegram-user, per-context profile for the multi-user assistant. Telegram ids are routing keys, never authentication factors.';

create table if not exists public.pierrot_tg_messages (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null
    references public.pierrot_tg_profiles (id) on delete cascade,
  message_id text not null,
  role text not null,
  content text not null,
  language text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint pierrot_tg_messages_message_id_check
    check (message_id ~ '^[A-Za-z0-9_.:-]{1,160}$'),
  constraint pierrot_tg_messages_role_check
    check (role in ('user', 'assistant')),
  constraint pierrot_tg_messages_content_check
    check (char_length(content) between 1 and 12000),
  constraint pierrot_tg_messages_profile_message_uidx
    unique (profile_id, message_id)
);

comment on table public.pierrot_tg_messages is
  'Profile-scoped transcript for the multi-user assistant. Never mixed across users, groups or topics.';

create index if not exists pierrot_tg_messages_profile_created_idx
  on public.pierrot_tg_messages (profile_id, created_at desc);

create table if not exists public.pierrot_tg_memories (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null
    references public.pierrot_tg_profiles (id) on delete cascade,
  content text not null,
  status text not null default 'active',
  source_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pierrot_tg_memories_content_check
    check (char_length(content) between 1 and 4000),
  constraint pierrot_tg_memories_status_check
    check (status in ('active', 'forgotten')),
  constraint pierrot_tg_memories_source_message_id_check
    check (
      source_message_id is null or
      source_message_id ~ '^[A-Za-z0-9_.:-]{1,160}$'
    )
);

comment on table public.pierrot_tg_memories is
  'Memory explicitly saved by a user in one exact Telegram context. Group context is never written to private memory automatically.';

create index if not exists pierrot_tg_memories_profile_status_created_idx
  on public.pierrot_tg_memories (profile_id, status, created_at desc);

-- Durable update lifecycle: received -> processing -> completed/failed.
create table if not exists public.telegram_update_leases (
  update_id text primary key,
  state text not null default 'processing',
  attempts integer not null default 1,
  lease_owner text,
  lease_expires_at timestamptz,
  error_code text,
  received_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint telegram_update_leases_update_id_check
    check (update_id ~ '^[0-9]{1,32}$'),
  constraint telegram_update_leases_state_check
    check (state in ('processing', 'completed', 'failed')),
  constraint telegram_update_leases_attempts_check
    check (attempts between 1 and 100),
  constraint telegram_update_leases_error_code_check
    check (error_code is null or error_code ~ '^[A-Za-z0-9_.:-]{1,80}$')
);

comment on table public.telegram_update_leases is
  'Lease-based idempotency for Telegram updates. A live processing lease blocks parallel workers; an expired lease is reclaimed by a later delivery.';

create index if not exists telegram_update_leases_state_expiry_idx
  on public.telegram_update_leases (state, lease_expires_at);

alter table public.pierrot_tg_profiles enable row level security;
alter table public.pierrot_tg_messages enable row level security;
alter table public.pierrot_tg_memories enable row level security;
alter table public.telegram_update_leases enable row level security;

-- Deny by default. No anon/authenticated policy exists.
revoke all on table public.pierrot_tg_profiles from public, anon, authenticated;
revoke all on table public.pierrot_tg_messages from public, anon, authenticated;
revoke all on table public.pierrot_tg_memories from public, anon, authenticated;
revoke all on table public.telegram_update_leases from public, anon, authenticated;

grant all on table public.pierrot_tg_profiles to service_role;
grant all on table public.pierrot_tg_messages to service_role;
grant all on table public.pierrot_tg_memories to service_role;
grant all on table public.telegram_update_leases to service_role;

commit;
