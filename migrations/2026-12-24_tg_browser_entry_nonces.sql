-- Telegram browser-entry nonces.
--
-- Version: 20261224000002
-- Date: 2026-12-24 (release renumber above production floor 20261223000000)
-- Status: additive / idempotent / not applied to production by this change.
--
-- A Telegram `/heart` command allocates one random nonce and signs a token with
-- format `tg_<telegram_id>.<issued_at>.<nonce>.<signature>`. The browser posts
-- that token to `/api/tg/session`, which consumes the nonce with one conditional
-- UPDATE. The nonce row is the single-use source of truth, independent of the
-- HMAC signature.
--
-- Privacy:
--   * the owner key is the numeric `telegram_id` (bigint); no username, display
--     name, email or Supabase id is stored here;
--   * RLS is enabled and anon/authenticated have no access;
--   * only the service role may read, insert or consume rows.

begin;

create table if not exists public.tg_browser_entry_nonces (
  nonce text primary key
    check (nonce ~ '^[A-Za-z0-9_-]{16,80}$'),
  telegram_id bigint not null
    check (telegram_id > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  constraint tg_browser_entry_nonces_expiry_check
    check (expires_at > created_at)
);

create index if not exists tg_browser_entry_nonces_expires_idx
  on public.tg_browser_entry_nonces (expires_at);

create index if not exists tg_browser_entry_nonces_telegram_idx
  on public.tg_browser_entry_nonces (telegram_id, created_at desc);

alter table public.tg_browser_entry_nonces enable row level security;

revoke all on table public.tg_browser_entry_nonces
  from public, anon, authenticated;
grant select, insert, update, delete on table public.tg_browser_entry_nonces
  to service_role;

comment on table public.tg_browser_entry_nonces is
  'Single-use Telegram browser-entry nonces. Owner key is telegram_id bigint; service-role only.';

comment on column public.tg_browser_entry_nonces.used_at is
  'Set exactly once by the atomic consume in /api/tg/session.';

commit;
