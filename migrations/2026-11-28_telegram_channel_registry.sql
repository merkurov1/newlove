-- Telegram ecosystem Stage 1: additive channel registry.
--
-- This migration is additive only and is NOT applied automatically. It does
-- not alter items, distributions, temple_*, vigil_* or any existing table.
--
-- The registry stores identity, not secrets:
--   * telegram_chat_id is a numeric id only when it is independently proven;
--   * username is a public @handle when that is all the evidence supports;
--   * bot_token_env is the NAME of an environment variable, never its value.
--
-- Rows for UNFRAMED and Heart & Angel are intentionally NOT seeded here: the
-- repository cannot prove their numeric ids. The owner must add them after a
-- read-only production check. Until then the application reports those
-- mappings as unresolved and refuses to relabel generic Telegram delivery.
--
-- Rollback: migrations/rollback/2026-11-28_telegram_channel_registry.rollback.sql

begin;

create table if not exists public.telegram_channels (
  channel_key text primary key
    check (channel_key ~ '^[a-z][a-z0-9_]{1,40}$'),
  telegram_chat_id bigint,
  username text,
  role text not null
    check (role in ('main', 'unframed', 'heart_and_angel', 'group')),
  bot_token_env text not null default 'PIERROT_BOT_TOKEN',
  enabled boolean not null default true,
  evidence text not null default 'unresolved'
    check (evidence in (
      'registry_table',
      'env_config',
      'code_default',
      'public_preview',
      'unresolved'
    )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint telegram_channels_identity_present
    check (telegram_chat_id is not null or username is not null),
  constraint telegram_channels_chat_id_unique unique (telegram_chat_id)
);

comment on table public.telegram_channels is
  'Additive Telegram channel registry. Stores numeric chat ids and token environment-variable NAMES only; never token values. Service-role only.';

comment on column public.telegram_channels.bot_token_env is
  'Environment variable name only, for example PIERROT_BOT_TOKEN. Never a token value.';

-- The main channel identity is public-preview evidence. Its numeric chat id is
-- not needed for Stage 1 and is deliberately left NULL.
insert into public.telegram_channels
  (channel_key, telegram_chat_id, username, role, bot_token_env, enabled, evidence)
values
  ('main', null, 'merkurov_am', 'main', 'PIERROT_BOT_TOKEN', true, 'public_preview')
on conflict (channel_key) do nothing;

alter table public.telegram_channels enable row level security;

revoke all on table public.telegram_channels from public, anon, authenticated;
grant all on table public.telegram_channels to service_role;

commit;
