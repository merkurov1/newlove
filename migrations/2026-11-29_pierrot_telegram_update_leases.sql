-- ============================================================================
-- Pierrot Telegram update lease (minimal idempotency migration)
--
-- STATUS: additive, review before applying. Do not apply automatically.
-- Date: 2026-11-29
--
-- Production txvkqcitalfbjytmnawq does not have public.telegram_update_leases,
-- so the lease path in lib/pierrot/telegram/lifecycle.ts falls back to the
-- ingest_log claim. This migration creates ONLY the lease table required by
-- the existing code. It deliberately does not include the profile/message/
-- memory tables from 2026-12-17_pierrot_telegram_multiuser.sql: those are a
-- separate, larger feature and are not needed for webhook idempotency.
--
-- Access model: RLS enabled, deny-by-default for anon/authenticated, and all
-- privileges granted only to service_role. No policy is created, so no
-- browser role can read or write the table even if it obtains a URL and key.
--
-- Rollback (only after the application is rolled back):
--   drop table if exists public.telegram_update_leases;
-- ============================================================================

begin;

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

alter table public.telegram_update_leases enable row level security;

-- Deny by default. No anon/authenticated policy exists.
revoke all on table public.telegram_update_leases from public, anon, authenticated;

grant all on table public.telegram_update_leases to service_role;

-- Make the relation visible to PostgREST immediately. Without this, the
-- PostgREST schema cache can keep answering PGRST205 until its next refresh,
-- even though the table already exists. The NOTIFY is transactional and only
-- reaches the cache after commit.
notify pgrst, 'reload schema';

commit;
