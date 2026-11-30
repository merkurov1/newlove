-- Private Absolution certificates and idempotent public completion signals.
--
-- Version: 20261224000000
-- Date: 2026-12-24
-- Status: additive / idempotent / not applied to production by this change.
--
-- 1. temple_absolution_records is the private source of truth for a verified
--    identity's Absolution certificates. It stores the minimum needed to
--    recreate the certificate: an opaque id, the client completion key, a
--    server-issued timestamp and ticket number, the burden enum key, the
--    display-name snapshot and the server-derived identity namespace.
--
--    It never stores free-form confession text, identity proof, a rendered PNG
--    or a public URL. Service-role writes only; RLS is enabled with no
--    anon/authenticated policy, so a client cannot read another identity's
--    rows even if it guesses a record id.
--
-- 2. temple_log.signal_key makes the anonymous public completion signal
--    idempotent without changing its meaning. The column is not selected by the
--    public feed, carries no identity, and is set only by the server route from
--    a validated client completion key. Existing rows stay null and unchanged.
--
-- No production migration is executed by this change.

begin;

-- ---------------------------------------------------------------------------
-- 1. Private Absolution certificate records.
-- ---------------------------------------------------------------------------
create table if not exists public.temple_absolution_records (
  id uuid primary key default gen_random_uuid(),
  identity_key text not null
    check (identity_key ~ '^(tg|sb):[A-Za-z0-9_-]{1,128}$'),
  identity_source text not null
    check (identity_source in ('telegram', 'supabase')),
  supabase_user_id uuid,
  completion_key text not null
    check (completion_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  ticket_number text not null
    check (ticket_number ~ '^[A-Z0-9]{6,16}$'),
  burden_key text not null
    check (burden_key in (
      'doomscroll',
      'envy',
      'crypto',
      'ai',
      'vanity',
      'wrath',
      'lust'
    )),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 120),
  schema_version smallint not null default 1
    check (schema_version = 1),
  issued_at timestamptz not null default now(),
  constraint temple_absolution_records_owner_check
    check (
      (
        identity_source = 'supabase'
        and identity_key like 'sb:%'
        and supabase_user_id is not null
      )
      or (
        identity_source = 'telegram'
        and identity_key like 'tg:%'
        and supabase_user_id is null
      )
    ),
  constraint temple_absolution_records_identity_completion_unique
    unique (identity_key, completion_key),
  constraint temple_absolution_records_ticket_unique
    unique (ticket_number)
);

comment on table public.temple_absolution_records is
  'Private Absolution certificates. Service-role only. No confession text, PNG, public URL or raw identity proof is stored.';

comment on column public.temple_absolution_records.identity_key is
  'Server-derived ADR-001 namespace key: tg:<telegram id> or sb:<supabase uuid>. Never accepted from a request body.';

comment on column public.temple_absolution_records.completion_key is
  'Client-generated idempotency key. Unique per identity, so retries and repeated taps return the same certificate.';

comment on column public.temple_absolution_records.ticket_number is
  'Server-generated opaque certificate number. Rendered with a leading # by the client.';

comment on column public.temple_absolution_records.burden_key is
  'Allowlisted burden enum key only. The localized label is rendered from the client dictionary.';

create index if not exists temple_absolution_records_identity_issued_idx
  on public.temple_absolution_records (identity_key, issued_at desc);

create index if not exists temple_absolution_records_supabase_user_idx
  on public.temple_absolution_records (supabase_user_id)
  where supabase_user_id is not null;

alter table public.temple_absolution_records enable row level security;

revoke all on table public.temple_absolution_records
  from public, anon, authenticated;
grant select, insert on table public.temple_absolution_records
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. Idempotent public completion signal.
-- ---------------------------------------------------------------------------
alter table public.temple_log
  add column if not exists signal_key text;

create unique index if not exists temple_log_signal_key_unique
  on public.temple_log (signal_key)
  where signal_key is not null;

comment on column public.temple_log.signal_key is
  'Optional server-validated idempotency key for a public completion signal. Not exposed by the public feed; no identity or private record id.';

commit;
