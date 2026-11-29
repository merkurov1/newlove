-- ============================================================================
-- Pierrot Telegram update lifecycle leases (focused, additive hotfix)
--
-- STATUS: prepared for manual review. Additive only. Do not apply automatically.
--
-- Production reported PGRST205 for public.telegram_update_leases while
-- lib/pierrot/telegram/lifecycle.ts queried it. The broad multi-user migration
-- 2026-12-17_pierrot_telegram_multiuser.sql also creates this table, but it is
-- explicitly review-only and must not be applied wholesale for this hotfix.
-- This file contains ONLY the minimum schema the existing lifecycle code uses.
--
-- The runtime degrades gracefully while the table is absent: it falls back to
-- the legacy ingest-log idempotency path and stops retrying the failing insert.
-- Apply this migration to enable durable lease-based deduplication.
--
-- Version note: allocate/confirm a 14-digit version greater than the current
-- production maximum and greater than every repository version before applying
-- (see migrations/README.md). This filename is a source label, not a production
-- history row.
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

-- Deny by default. Only the server-side service role reads or writes leases.
revoke all on table public.telegram_update_leases from public, anon, authenticated;
grant all on table public.telegram_update_leases to service_role;

commit;
