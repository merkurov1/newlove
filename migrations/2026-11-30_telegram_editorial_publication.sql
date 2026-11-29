-- Telegram Editorial Stage 3: explicit, owner-confirmed publication.
--
-- Additive only. It does not alter items, distributions, temple_*, vigil_*,
-- telegram_channels or any existing delivery table. It adds preview metadata
-- to editorial drafts and a single publication row per draft.
--
-- Security:
--   * there is no scheduled/automatic publish path;
--   * a publication row is required before any channel send;
--   * `sent` is impossible without a positive Telegram message id;
--   * only service_role may read or write the new table;
--   * callback data carries a draft UUID, never a channel, owner or recipient.
--
-- Rollback: migrations/rollback/2026-11-30_telegram_editorial_publication.rollback.sql

begin;

alter table public.telegram_editorial_drafts
  add column if not exists media jsonb not null default '[]'::jsonb,
  add column if not exists preview_hash text,
  add column if not exists preview_parts jsonb not null default '[]'::jsonb,
  add column if not exists previewed_at timestamptz,
  add column if not exists published_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'telegram_editorial_drafts_media_array'
      and conrelid = 'public.telegram_editorial_drafts'::regclass
  ) then
    alter table public.telegram_editorial_drafts
      add constraint telegram_editorial_drafts_media_array
      check (jsonb_typeof(media) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'telegram_editorial_drafts_preview_parts_array'
      and conrelid = 'public.telegram_editorial_drafts'::regclass
  ) then
    alter table public.telegram_editorial_drafts
      add constraint telegram_editorial_drafts_preview_parts_array
      check (jsonb_typeof(preview_parts) = 'array');
  end if;
end;
$$;

create table if not exists public.telegram_editorial_publications (
  draft_id uuid primary key
    references public.telegram_editorial_drafts(id) on delete restrict,
  channel_key text not null
    references public.telegram_channels(channel_key) on delete restrict,
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'failed')),
  content_hash text not null
    check (content_hash ~ '^[0-9a-f]{16,64}$'),
  preview_hash text not null
    check (preview_hash ~ '^[0-9a-f]{16,64}$'),
  channel_target text not null
    check (length(channel_target) between 1 and 200),
  telegram_chat_id bigint,
  telegram_message_id bigint,
  telegram_message_ids bigint[] not null default '{}',
  attempts integer not null default 1
    check (attempts > 0),
  requested_by bigint,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint telegram_editorial_publications_sent_requires_message
    check (
      status <> 'sent'
      or (
        telegram_message_id is not null
        and telegram_message_id > 0
        and sent_at is not null
      )
    )
);

create index if not exists telegram_editorial_publications_status_idx
  on public.telegram_editorial_publications (status, updated_at desc);

create index if not exists telegram_editorial_publications_channel_time_idx
  on public.telegram_editorial_publications (channel_key, created_at desc);

comment on table public.telegram_editorial_publications is
  'One explicit publication attempt per editorial draft. A sent row requires a positive Telegram message id; the unique draft_id is the idempotency guard.';

comment on column public.telegram_editorial_drafts.preview_hash is
  'Hash of the exact body + media shown in the last confirmed owner preview. Publishing is rejected if the current content hash differs.';

comment on column public.telegram_editorial_drafts.preview_parts is
  'Server-rendered Telegram HTML parts of the last confirmed preview. The channel send reuses these exact parts.';

alter table public.telegram_editorial_publications enable row level security;

revoke all on table public.telegram_editorial_publications from public, anon, authenticated;
grant all on table public.telegram_editorial_publications to service_role;

commit;
