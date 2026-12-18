-- Pierrot's Bar — production-aligned schema backfill and hardening.
--
-- Version: 20261226000001
-- Date: 2026-12-26 (logical version above the confirmed production maximum
--       20261226000000; the production bar schema itself was applied earlier
--       as version 20261218130136 / "2026_12_18_pierrot_bar").
-- Status: additive / idempotent.
--
-- Production already has the bar tables and atomic seat RPCs. This migration
-- preserves them and only adds:
--   * report snapshot + resolution columns used by the admin workflow;
--   * optional AI operational columns on bar_piero_state;
--   * DB-level backstops for message/poke rate limits;
--   * a stale-heartbeat guard in bar_touch_seat;
--   * idempotent base-schema creation for fresh environments.

begin;

create extension if not exists pgcrypto;

create table if not exists public.bar_seats (
  id smallint primary key check (id between 1 and 15),
  user_id uuid unique,
  display_name text check (display_name is null or char_length(display_name) <= 60),
  taken_at timestamptz,
  last_seen_at timestamptz
);

create table if not exists public.bar_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  seat_id smallint references public.bar_seats (id) on delete set null,
  kind text not null check (kind in ('guest', 'piero', 'system')),
  display_name text check (display_name is null or char_length(display_name) <= 60),
  body text not null check (
    char_length(body) between 1 and 280
    and (kind <> 'guest' or char_length(body) <= 240)
  ),
  created_at timestamptz not null default now()
);

create index if not exists bar_messages_created_at_idx
  on public.bar_messages (created_at desc);
create index if not exists bar_messages_user_created_idx
  on public.bar_messages (user_id, created_at desc);
create index if not exists bar_messages_seat_created_idx
  on public.bar_messages (seat_id, created_at desc)
  where seat_id is not null;

create table if not exists public.bar_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid,
  target_user_id uuid,
  target_seat_id smallint check (target_seat_id is null or target_seat_id between 1 and 15),
  message_id uuid references public.bar_messages (id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  message_body text,
  message_display_name text,
  message_created_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  resolution text
);

alter table public.bar_reports add column if not exists message_body text;
alter table public.bar_reports add column if not exists message_display_name text;
alter table public.bar_reports add column if not exists message_created_at timestamptz;
alter table public.bar_reports add column if not exists resolved_at timestamptz;
alter table public.bar_reports add column if not exists resolved_by uuid;
alter table public.bar_reports add column if not exists resolution text;

create index if not exists bar_reports_created_at_idx
  on public.bar_reports (created_at desc);
create index if not exists bar_reports_unresolved_idx
  on public.bar_reports (created_at desc)
  where resolved_at is null;

create table if not exists public.bar_bans (
  user_id uuid primary key,
  until timestamptz,
  reason text check (reason is null or char_length(reason) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bar_pokes (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null,
  to_user_id uuid not null,
  from_name text check (from_name is null or char_length(from_name) <= 60),
  to_seat_id smallint check (to_seat_id is null or to_seat_id between 1 and 15),
  created_at timestamptz not null default now()
);

create index if not exists bar_pokes_pair_created_idx
  on public.bar_pokes (from_user_id, to_user_id, created_at desc);
create index if not exists bar_pokes_to_created_idx
  on public.bar_pokes (to_user_id, created_at desc);

create table if not exists public.bar_piero_state (
  id smallint primary key check (id = 1),
  awake boolean not null default false,
  thinking boolean not null default false,
  thinking_since timestamptz,
  last_spoke_at timestamptz,
  last_silence_at timestamptz,
  last_cleanup_at timestamptz,
  calls_this_hour integer not null default 0 check (calls_this_hour >= 0),
  hour_started_at timestamptz,
  spent_today_usd numeric(12, 6) not null default 0 check (spent_today_usd >= 0),
  day date,
  updated_at timestamptz not null default now(),
  last_call_at timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error_code text check (last_error_code is null or char_length(last_error_code) <= 120)
);

alter table public.bar_piero_state add column if not exists last_call_at timestamptz;
alter table public.bar_piero_state add column if not exists last_success_at timestamptz;
alter table public.bar_piero_state add column if not exists last_error_at timestamptz;
alter table public.bar_piero_state add column if not exists last_error_code text;
alter table public.bar_piero_state add column if not exists awake boolean not null default false;
alter table public.bar_piero_state add column if not exists last_spoke_at timestamptz;
alter table public.bar_piero_state add column if not exists last_cleanup_at timestamptz;
alter table public.bar_piero_state add column if not exists updated_at timestamptz not null default now();

insert into public.bar_seats (id)
select seat_id
from generate_series(1, 15) as seat_id
where not exists (
  select 1 from public.bar_seats existing where existing.id = seat_id
);

insert into public.bar_piero_state (id)
select 1
where not exists (
  select 1 from public.bar_piero_state existing where existing.id = 1
);

alter table public.bar_seats enable row level security;
alter table public.bar_messages enable row level security;
alter table public.bar_reports enable row level security;
alter table public.bar_bans enable row level security;
alter table public.bar_pokes enable row level security;
alter table public.bar_piero_state enable row level security;

revoke all on public.bar_seats, public.bar_messages, public.bar_reports,
  public.bar_bans, public.bar_pokes, public.bar_piero_state
  from public, anon, authenticated;
grant all on public.bar_seats, public.bar_messages, public.bar_reports,
  public.bar_bans, public.bar_pokes, public.bar_piero_state
  to service_role;

-- ---------------------------------------------------------------------------
-- Atomic seat RPCs (same signatures as the already-applied production schema)
-- ---------------------------------------------------------------------------

create or replace function public.bar_cleanup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released integer := 0;
  v_messages integer := 0;
  v_pokes integer := 0;
  v_occupied integer := 0;
  v_emptied boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('pierrot_bar_hall'));
  update public.bar_seats
     set user_id = null, display_name = null, taken_at = null, last_seen_at = null
   where user_id is not null
     and (last_seen_at is null or last_seen_at < now() - interval '3 minutes');
  get diagnostics v_released = row_count;

  select count(*) into v_occupied
    from public.bar_seats
   where user_id is not null;

  if v_occupied = 0 then
    delete from public.bar_messages;
    get diagnostics v_messages = row_count;
    delete from public.bar_pokes;
    get diagnostics v_pokes = row_count;
    update public.bar_piero_state
       set awake = false, thinking = false, thinking_since = null,
           last_silence_at = null, updated_at = now()
     where id = 1;
    v_emptied := true;
  else
    delete from public.bar_messages
     where created_at < now() - interval '3 hours';
    get diagnostics v_messages = row_count;
    delete from public.bar_pokes
     where created_at < now() - interval '5 minutes';
    get diagnostics v_pokes = row_count;
    update public.bar_piero_state
       set awake = true,
           thinking = case
             when thinking_since is not null
              and thinking_since < now() - interval '2 minutes'
             then false else thinking end,
           thinking_since = case
             when thinking_since is not null
              and thinking_since < now() - interval '2 minutes'
             then null else thinking_since end,
           updated_at = now()
     where id = 1;
  end if;

  update public.bar_piero_state
     set last_cleanup_at = now()
   where id = 1;

  return jsonb_build_object(
    'releasedSeats', v_released,
    'deletedMessages', v_messages,
    'deletedPokes', v_pokes,
    'occupiedSeats', v_occupied,
    'emptied', v_emptied
  );
end;
$$;

create or replace function public.bar_claim_seat(
  p_seat integer,
  p_user uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing smallint;
  v_before integer;
  v_claimed smallint;
begin
  perform pg_advisory_xact_lock(hashtext('pierrot_bar_hall'));
  if p_seat is null or p_seat < 1 or p_seat > 15 or p_user is null then
    return jsonb_build_object('status', 'invalid_seat');
  end if;

  perform public.bar_cleanup();

  if exists (
    select 1 from public.bar_bans
     where user_id = p_user
       and (until is null or until > now())
  ) then
    return jsonb_build_object('status', 'banned');
  end if;

  select id into v_existing
    from public.bar_seats
   where user_id = p_user;
  if v_existing is not null then
    return jsonb_build_object('status', 'already_seated', 'seat_id', v_existing);
  end if;

  select count(*) into v_before
    from public.bar_seats
   where user_id is not null;

  begin
    update public.bar_seats
       set user_id = p_user,
           display_name = left(coalesce(nullif(btrim(p_name), ''), 'Гость'), 60),
           taken_at = now(),
           last_seen_at = now()
     where id = p_seat
       and user_id is null
    returning id into v_claimed;
  exception
    when unique_violation then
      select id into v_existing
        from public.bar_seats
       where user_id = p_user;
      return jsonb_build_object('status', 'already_seated', 'seat_id', v_existing);
  end;

  if v_claimed is not null then
    update public.bar_piero_state
       set awake = true, updated_at = now()
     where id = 1;
    return jsonb_build_object(
      'status', 'ok',
      'seat_id', v_claimed,
      'first_guest', v_before = 0
    );
  end if;

  if not exists (select 1 from public.bar_seats where user_id is null) then
    return jsonb_build_object('status', 'full');
  end if;

  return jsonb_build_object('status', 'seat_taken');
end;
$$;

create or replace function public.bar_release_seat(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released integer := 0;
  v_remaining integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('pierrot_bar_hall'));
  if p_user is null then
    return jsonb_build_object('released', false, 'remaining', 0);
  end if;

  update public.bar_seats
     set user_id = null, display_name = null, taken_at = null, last_seen_at = null
   where user_id = p_user;
  get diagnostics v_released = row_count;

  select count(*) into v_remaining
    from public.bar_seats
   where user_id is not null;

  if v_remaining = 0 then
    delete from public.bar_messages;
    delete from public.bar_pokes;
    update public.bar_piero_state
       set awake = false, thinking = false, thinking_since = null,
           last_silence_at = null, updated_at = now()
     where id = 1;
  end if;

  return jsonb_build_object('released', v_released > 0, 'remaining', v_remaining);
end;
$$;

create or replace function public.bar_touch_seat(p_user uuid)
returns smallint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_seat smallint;
begin
  if p_user is null then
    return null;
  end if;

  if exists (
    select 1 from public.bar_bans
     where user_id = p_user
       and (until is null or until > now())
  ) then
    perform public.bar_release_seat(p_user);
    return null;
  end if;

  -- A late heartbeat must not resurrect a seat that already expired.
  update public.bar_seats
     set user_id = null, display_name = null, taken_at = null, last_seen_at = null
   where user_id = p_user
     and (last_seen_at is null or last_seen_at < v_now - interval '3 minutes');

  update public.bar_seats
     set last_seen_at = v_now
   where user_id = p_user
  returning id into v_seat;

  return v_seat;
end;
$$;

create or replace function public.bar_piero_reserve(
  p_max_calls integer,
  p_budget_usd numeric,
  p_est_cost_usd numeric
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state public.bar_piero_state%rowtype;
  v_today date := (now() at time zone 'utc')::date;
begin
  if not exists (select 1 from public.bar_seats where user_id is not null) then
    return 'asleep';
  end if;

  select * into v_state
    from public.bar_piero_state
   where id = 1
     for update;

  if not found then
    insert into public.bar_piero_state (id) values (1)
    on conflict (id) do nothing;
    select * into v_state from public.bar_piero_state where id = 1 for update;
  end if;

  if v_state.hour_started_at is null
     or v_state.hour_started_at < now() - interval '1 hour' then
    v_state.calls_this_hour := 0;
    v_state.hour_started_at := now();
  end if;
  if v_state.day is distinct from v_today then
    v_state.spent_today_usd := 0;
    v_state.day := v_today;
  end if;

  if v_state.calls_this_hour >= greatest(coalesce(p_max_calls, 0), 0)
     or v_state.spent_today_usd + greatest(coalesce(p_est_cost_usd, 0), 0)
        > coalesce(p_budget_usd, 0) then
    update public.bar_piero_state
       set calls_this_hour = v_state.calls_this_hour,
           hour_started_at = v_state.hour_started_at,
           spent_today_usd = v_state.spent_today_usd,
           day = v_state.day,
           awake = true,
           thinking = true,
           thinking_since = now(),
           updated_at = now()
     where id = 1;
    return 'limit';
  end if;

  update public.bar_piero_state
     set calls_this_hour = v_state.calls_this_hour + 1,
         hour_started_at = v_state.hour_started_at,
         spent_today_usd = v_state.spent_today_usd
           + greatest(coalesce(p_est_cost_usd, 0), 0),
         day = v_state.day,
         awake = true,
         thinking = true,
         thinking_since = now(),
         updated_at = now()
   where id = 1;

  return 'ok';
end;
$$;

create or replace function public.bar_piero_complete(
  p_est_cost_usd numeric,
  p_actual_cost_usd numeric,
  p_spoke boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.bar_piero_state
     set spent_today_usd = greatest(
           0,
           spent_today_usd
             - greatest(coalesce(p_est_cost_usd, 0), 0)
             + greatest(coalesce(p_actual_cost_usd, 0), 0)
         ),
         thinking = false,
         thinking_since = null,
         last_spoke_at = case when p_spoke then now() else last_spoke_at end,
         updated_at = now()
   where id = 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- Database backstops for rate limits and stale seat writes
-- ---------------------------------------------------------------------------

create or replace function public.bar_enforce_message_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_last timestamptz;
begin
  if new.kind <> 'guest' then
    return new;
  end if;

  if new.user_id is null then
    raise exception 'not_seated';
  end if;

  if char_length(btrim(coalesce(new.body, ''))) = 0 then
    raise exception 'empty_message';
  end if;

  if char_length(new.body) > 240 then
    raise exception 'message_too_long';
  end if;

  if exists (
    select 1 from public.bar_bans
    where user_id = new.user_id and (until is null or until > now())
  ) then
    raise exception 'banned';
  end if;

  if not exists (
    select 1 from public.bar_seats
    where id = new.seat_id
      and user_id = new.user_id
      and last_seen_at is not null
      and last_seen_at >= now() - interval '3 minutes'
  ) then
    raise exception 'not_seated';
  end if;

  perform pg_advisory_xact_lock(hashtext('bar_msg:' || new.user_id::text));

  select count(*), max(created_at)
    into v_count, v_last
  from public.bar_messages
  where user_id = new.user_id
    and kind = 'guest'
    and created_at > now() - interval '60 seconds';

  if v_count >= 5 and v_last is not null and now() - v_last < interval '1500 milliseconds' then
    raise exception 'rate_limited';
  end if;

  return new;
end;
$$;

drop trigger if exists bar_messages_enforce_limits on public.bar_messages;
create trigger bar_messages_enforce_limits
  before insert on public.bar_messages
  for each row
  execute function public.bar_enforce_message_limits();

create or replace function public.bar_enforce_poke_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtext('bar_poke:' || new.from_user_id::text || ':' || new.to_user_id::text)
  );

  if exists (
    select 1 from public.bar_pokes
    where from_user_id = new.from_user_id
      and to_user_id = new.to_user_id
      and created_at > now() - interval '30 seconds'
  ) then
    raise exception 'rate_limited';
  end if;

  return new;
end;
$$;

drop trigger if exists bar_pokes_enforce_limits on public.bar_pokes;
create trigger bar_pokes_enforce_limits
  before insert on public.bar_pokes
  for each row
  execute function public.bar_enforce_poke_limits();

revoke all on function public.bar_claim_seat(integer, uuid, text) from public, anon, authenticated;
revoke all on function public.bar_release_seat(uuid) from public, anon, authenticated;
revoke all on function public.bar_touch_seat(uuid) from public, anon, authenticated;
revoke all on function public.bar_cleanup() from public, anon, authenticated;
revoke all on function public.bar_piero_reserve(integer, numeric, numeric) from public, anon, authenticated;
revoke all on function public.bar_piero_complete(numeric, numeric, boolean) from public, anon, authenticated;
revoke all on function public.bar_enforce_message_limits() from public, anon, authenticated;
revoke all on function public.bar_enforce_poke_limits() from public, anon, authenticated;

grant execute on function public.bar_claim_seat(integer, uuid, text) to service_role;
grant execute on function public.bar_release_seat(uuid) to service_role;
grant execute on function public.bar_touch_seat(uuid) to service_role;
grant execute on function public.bar_cleanup() to service_role;
grant execute on function public.bar_piero_reserve(integer, numeric, numeric) to service_role;
grant execute on function public.bar_piero_complete(numeric, numeric, boolean) to service_role;
grant execute on function public.bar_enforce_message_limits() to service_role;
grant execute on function public.bar_enforce_poke_limits() to service_role;

commit;
