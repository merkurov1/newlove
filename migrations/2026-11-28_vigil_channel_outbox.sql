-- Vigil channel announcement outbox.
--
-- Additive only. The spark itself commits in `vigil_spark_claims` /
-- `vigil_hearts` before this table is touched. A Telegram failure or a missing
-- bot token leaves a retryable row and never rolls the spark back.
--
-- One accepted spark produces one deterministic `event_key`. The conditional
-- `status = 'pending'` update is the delivery lock, so concurrent workers and
-- retries cannot send a second channel message for the same event. The table is
-- private and service-role only.
--
-- No existing table, row or historical announcement is changed or deleted.

begin;

create table if not exists public.vigil_channel_outbox (
  event_key text primary key,
  identity_key text not null,
  spark_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent')),
  attempts integer not null default 0,
  message_id bigint,
  chat_id bigint,
  last_error text,
  next_attempt_at timestamptz,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.vigil_channel_outbox is
  'Private durable outbox for anonymous @heartandangel Vigil announcements. One event_key per accepted spark; service-role only.';

create index if not exists vigil_channel_outbox_pending_idx
  on public.vigil_channel_outbox (status, next_attempt_at, created_at);

alter table public.vigil_channel_outbox enable row level security;

revoke all on table public.vigil_channel_outbox from public, anon, authenticated;
grant all on table public.vigil_channel_outbox to service_role;

commit;
