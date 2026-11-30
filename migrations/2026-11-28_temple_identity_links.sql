-- Production version: 20261226000000 (applied 2026-11-30, after 20261225000000).
-- This migration was absent from the production history and was applied out of
-- numeric order. The replacement of record_vigil_spark_count() below matches
-- the current production function plus the cooldown-carry marker; no newer
-- definition exists in the repository.

-- Explicit Telegram <-> Supabase identity links.
--
-- Additive only. No existing identity, claim, heart or log row is merged,
-- rewritten or deleted. A link exists only after the server verifies proof of
-- control of both sessions (fresh HMAC-signed Telegram initData and a valid
-- Supabase Auth access token). Email, username and display name are never
-- lookup keys.
--
-- The canonical Vigil cooldown key is `lnk:<link id>`. On link, the canonical
-- row is seeded from the later of the two existing legacy rows, so linking can
-- never grant an extra spark. On unlink, `carry_vigil_cooldown` copies the
-- canonical timestamp back to both legacy keys, so unlinking or relinking
-- cannot bypass the 24h cooldown either.
--
-- The carry function uses a transaction-local marker so the lifetime trigger
-- does not count a cooldown carry as a new spark.

begin;

create table if not exists public.temple_identity_links (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id text not null check (telegram_user_id ~ '^[0-9]+$'),
  supabase_user_id uuid not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (telegram_user_id, supabase_user_id)
);

comment on table public.temple_identity_links is
  'Explicitly verified Telegram/Supabase identity links. Created only with proof of both sessions; never by name, username or email.';

create unique index if not exists temple_identity_links_one_active_telegram
  on public.temple_identity_links (telegram_user_id)
  where revoked_at is null;

create unique index if not exists temple_identity_links_one_active_supabase
  on public.temple_identity_links (supabase_user_id)
  where revoked_at is null;

alter table public.temple_identity_links enable row level security;
revoke all on table public.temple_identity_links from public, anon, authenticated;
grant all on table public.temple_identity_links to service_role;

-- Preserve the existing claim-increment trigger except during an explicit
-- cooldown carry. Normal claims are unchanged.
create or replace function public.record_vigil_spark_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('temple.vigil_cooldown_carry', true), '') = 'on' then
    return new;
  end if;

  if new.last_spark_at is not null
     and (old.last_spark_at is null or new.last_spark_at > old.last_spark_at)
     and (
       old.last_spark_at is null
       or old.last_spark_at <= 'epoch'::timestamptz
       or new.last_spark_at >= old.last_spark_at + interval '24 hours'
     ) then
    new.spark_count := coalesce(old.spark_count, 0) + 1;
    new.first_spark_at := coalesce(old.first_spark_at, new.last_spark_at);

    update public.vigil_spark_stats
    set lifetime_total = lifetime_total + 1,
        updated_at = now()
    where id = 1;
  end if;

  return new;
end;
$$;

revoke all on function public.record_vigil_spark_count() from public;
revoke all on function public.record_vigil_spark_count() from anon, authenticated;
grant execute on function public.record_vigil_spark_count() to service_role;

create or replace function public.carry_vigil_cooldown(
  p_source_key text,
  p_target_keys text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_spark_at timestamptz;
  v_display_name text;
  v_target text;
begin
  select last_spark_at, coalesce(display_name, '')
    into v_last_spark_at, v_display_name
  from public.vigil_spark_claims
  where identity_key = p_source_key;

  if v_last_spark_at is null then
    return;
  end if;

  perform set_config('temple.vigil_cooldown_carry', 'on', true);

  foreach v_target in array p_target_keys loop
    insert into public.vigil_spark_claims (
      identity_key,
      display_name,
      heart_id,
      last_spark_at,
      updated_at
    )
    values (v_target, v_display_name, 1, v_last_spark_at, now())
    on conflict (identity_key) do update
      set last_spark_at = greatest(
            public.vigil_spark_claims.last_spark_at,
            excluded.last_spark_at
          ),
          updated_at = now()
      where public.vigil_spark_claims.last_spark_at < excluded.last_spark_at;
  end loop;

  perform set_config('temple.vigil_cooldown_carry', 'off', true);
end;
$$;

revoke all on function public.carry_vigil_cooldown(text, text[]) from public;
revoke all on function public.carry_vigil_cooldown(text, text[]) from anon, authenticated;
grant execute on function public.carry_vigil_cooldown(text, text[]) to service_role;

commit;
