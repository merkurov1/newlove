-- Heart profile server model: private fragment ledger + public-safe aggregate.
--
-- Version: 20261224000001
-- Date: 2026-12-24 (release renumber above production floor 20261223000000)
-- Status: additive / idempotent / not applied to production by this change.
--
-- The product specification proposes `hearts`, `heart_fragments`,
-- `telegram_profiles` and `profile_sections`. This migration adapts those names
-- to the real repository schema:
--
--   * `hearts` and `heart_fragments` are new, isolated profile-heart tables.
--     They are not `vigil_hearts`, `temple_log` or `casts`, and they never store
--     Cast answers, analysis, scores or archetype.
--   * `telegram_profiles` is a compatibility read model over the existing
--     private `public.temple_users` table (`telegram_id` stays text, matching
--     `/api/temple/auth`). It is created only when that name is absent.
--   * `profile_sections` is a compatibility read model over the canonical
--     `public.users` profile (`id` is text, `role` keeps its existing casing).
--     It is created only when that name is absent.
--
-- Security:
--   * raw hearts/fragments are service-role only; RLS is enabled with no
--     anon/authenticated policies;
--   * only the aggregate view `heart_public_summaries` is public, and it exposes
--     username + fragment count + state, never owner ids or seeds;
--   * the only writer RPC is executable by `service_role`;
--   * no event rows are backfilled from `temple_log`, `casts` or anonymous
--     activity.
--
-- Award policy implemented by `public.award_heart_fragments`:
--   * idempotent per unique `source_event_id`;
--   * one row-level transaction lock per heart (`SELECT ... FOR UPDATE`);
--   * at most MAX_FRAGMENTS_PER_24H = 3 fragments in a rolling 24h window;
--   * a Cast award is available once per rolling 7 days;
--   * the heart is capped at 100 and `completed_at` is set at 100;
--   * Cast awards 2 requested fragments, so the remaining daily allowance can
--     make the actual award 0, 1 or 2;
--   * fragment cells are chosen from a server-generated candidate order, and
--     Cast cells are non-adjacent to other Cast cells (the adjacency graph is
--     supplied by the deterministic server layout, never by a client).

begin;

-- ---------------------------------------------------------------------------
-- 1. Hearts: one lazily created row per canonical owner.
-- ---------------------------------------------------------------------------
create table if not exists public.hearts (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null,
  owner_id text not null,
  supabase_user_id text,
  seed text not null,
  layout_version text not null default 'heart-layout-v1',
  adjacency jsonb not null default '[]'::jsonb,
  fragments_count smallint not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hearts_owner_type_check
    check (owner_type in ('supabase', 'telegram', 'link')),
  constraint hearts_owner_id_check
    check (char_length(owner_id) between 1 and 128),
  constraint hearts_seed_check
    check (seed ~ '^[0-9a-f]{16}$'),
  constraint hearts_fragments_count_check
    check (fragments_count between 0 and 100),
  constraint hearts_completion_check
    check (
      (fragments_count < 100 and completed_at is null)
      or (fragments_count = 100 and completed_at is not null)
    ),
  constraint hearts_owner_unique
    unique (owner_type, owner_id)
);

comment on table public.hearts is
  'Private profile-heart row. Server-only writes; never stores Cast answers, analysis or archetype.';
comment on column public.hearts.seed is
  'First 8 bytes (16 lowercase hex chars) of HMAC-SHA256(secret, owner_type:owner_id).';
comment on column public.hearts.supabase_user_id is
  'Verified Supabase profile id when known. Null for Telegram-only ownership.';
comment on column public.hearts.adjacency is
  'Deterministic 100-cell adjacency graph supplied by the server layout for Cast non-adjacency.';

create index if not exists hearts_supabase_user_idx
  on public.hearts (supabase_user_id)
  where supabase_user_id is not null;

create index if not exists hearts_completed_idx
  on public.hearts (completed_at)
  where completed_at is not null;

-- ---------------------------------------------------------------------------
-- 2. Heart fragments: append-only award journal (one row per server event).
-- ---------------------------------------------------------------------------
create table if not exists public.heart_fragments (
  id bigint generated always as identity primary key,
  heart_id uuid not null references public.hearts (id) on delete cascade,
  owner_type text not null,
  owner_id text not null,
  supabase_user_id text,
  source text not null,
  source_event_id text not null,
  requested_fragments smallint not null,
  awarded_fragments smallint not null default 0,
  fragment_indices smallint[] not null default '{}',
  daily_fragments_before smallint not null default 0,
  daily_fragments_after smallint not null default 0,
  status text not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint heart_fragments_source_check
    check (source in ('VIGIL_SPARK', 'CAST')),
  constraint heart_fragments_event_id_check
    check (char_length(source_event_id) between 1 and 200),
  constraint heart_fragments_requested_check
    check (requested_fragments between 1 and 3),
  constraint heart_fragments_awarded_check
    check (awarded_fragments between 0 and 3),
  constraint heart_fragments_daily_before_check
    check (daily_fragments_before between 0 and 3),
  constraint heart_fragments_daily_after_check
    check (daily_fragments_after between 0 and 3),
  constraint heart_fragments_indices_check
    check (
      (awarded_fragments = 0 and cardinality(fragment_indices) = 0)
      or (
        awarded_fragments > 0
        and cardinality(fragment_indices) = awarded_fragments
      )
    ),
  constraint heart_fragments_status_check
    check (
      status in (
        'awarded',
        'daily_limit',
        'cast_cooldown',
        'complete',
        'no_capacity'
      )
    ),
  constraint heart_fragments_source_event_unique
    unique (source_event_id)
);

comment on table public.heart_fragments is
  'Append-only, service-role ledger and audit journal of heart fragment awards. Unique source_event_id makes retries idempotent.';

create index if not exists heart_fragments_heart_created_idx
  on public.heart_fragments (heart_id, created_at desc);

create index if not exists heart_fragments_heart_source_created_idx
  on public.heart_fragments (heart_id, source, created_at desc);

create index if not exists heart_fragments_heart_daily_idx
  on public.heart_fragments (heart_id, created_at desc)
  where awarded_fragments > 0;

-- ---------------------------------------------------------------------------
-- 3. Occupied cells: one row per filled fragment cell.
-- ---------------------------------------------------------------------------
create table if not exists public.heart_fragment_slots (
  id bigint generated always as identity primary key,
  heart_id uuid not null references public.hearts (id) on delete cascade,
  award_id bigint not null references public.heart_fragments (id) on delete cascade,
  fragment_index smallint not null,
  source text not null,
  source_event_id text not null,
  awarded_at timestamptz not null default now(),
  constraint heart_fragment_slots_index_check
    check (fragment_index between 0 and 99),
  constraint heart_fragment_slots_source_check
    check (source in ('VIGIL_SPARK', 'CAST')),
  constraint heart_fragment_slots_heart_index_unique
    unique (heart_id, fragment_index),
  constraint heart_fragment_slots_award_index_unique
    unique (award_id, fragment_index)
);

comment on table public.heart_fragment_slots is
  'Private occupancy of the 100 heart cells. Selected by the server from a deterministic seed; adjacency is used for Cast non-adjacency.';

create index if not exists heart_fragment_slots_heart_source_idx
  on public.heart_fragment_slots (heart_id, source);

-- ---------------------------------------------------------------------------
-- 4. RLS / grants: raw heart data is service-role only.
-- ---------------------------------------------------------------------------
alter table public.hearts enable row level security;
alter table public.heart_fragments enable row level security;
alter table public.heart_fragment_slots enable row level security;

revoke all on table public.hearts from public, anon, authenticated;
revoke all on table public.heart_fragments from public, anon, authenticated;
revoke all on table public.heart_fragment_slots from public, anon, authenticated;

grant all on table public.hearts to service_role;
grant all on table public.heart_fragments to service_role;
grant all on table public.heart_fragment_slots to service_role;

-- The aggregate is the only public heart surface. It exposes no owner id,
-- seed, event id, source split, reward history or Cast field.
do $$
begin
  if to_regclass('public.users') is not null then
    execute $view$
      create or replace view public.heart_public_summaries as
      select
        u.username::text as username,
        least(coalesce(sum(h.fragments_count), 0), 100)::int as fragments,
        100::int as total,
        case
          when least(coalesce(sum(h.fragments_count), 0), 100) = 0 then 'empty'
          when least(coalesce(sum(h.fragments_count), 0), 100) >= 100 then 'complete'
          else 'partial'
        end::text as state,
        max(h.completed_at) as completed_at
      from public.hearts h
      join public.users u on u.id = h.supabase_user_id
      where h.supabase_user_id is not null
        and u.username is not null
      group by u.username
    $view$;
  else
    execute $view$
      create or replace view public.heart_public_summaries as
      select
        null::text as username,
        0::int as fragments,
        100::int as total,
        'empty'::text as state,
        null::timestamptz as completed_at
      where false
    $view$;
  end if;
end
$$;

comment on view public.heart_public_summaries is
  'Public-safe heart aggregate by username: fragments (0..100), total 100 and state only. No owner ids, seed, sources or reward history.';

revoke all on public.heart_public_summaries from public, anon, authenticated;
grant select on public.heart_public_summaries to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Compatibility read models for the proposed table names.
--    These are created only when absent; existing objects are left untouched.
-- ---------------------------------------------------------------------------
do $$
declare
  v_created boolean := false;
begin
  if to_regclass('public.telegram_profiles') is null then
    if to_regclass('public.temple_users') is not null then
      execute $view$
        create view public.telegram_profiles as
        select
          telegram_id::text as telegram_id,
          username::text as username,
          first_name::text as first_name,
          last_seen_at::timestamptz as last_seen_at
        from public.temple_users
      $view$;
    else
      execute $view$
        create view public.telegram_profiles as
        select
          null::text as telegram_id,
          null::text as username,
          null::text as first_name,
          null::timestamptz as last_seen_at
        where false
      $view$;
    end if;
    v_created := true;
  end if;

  if v_created then
    execute 'revoke all on public.telegram_profiles from public, anon, authenticated';
    execute 'grant select on public.telegram_profiles to service_role';
  end if;
end
$$;

do $$
declare
  v_created boolean := false;
begin
  if to_regclass('public.profile_sections') is null then
    if to_regclass('public.users') is not null then
      execute $view$
        create view public.profile_sections as
        select
          id::text as user_id,
          username::text as username,
          name::text as name,
          bio::text as bio,
          website::text as website,
          upper(coalesce(role, ''))::text as role
        from public.users
      $view$;
    else
      execute $view$
        create view public.profile_sections as
        select
          null::text as user_id,
          null::text as username,
          null::text as name,
          null::text as bio,
          null::text as website,
          null::text as role
        where false
      $view$;
    end if;
    v_created := true;
  end if;

  if v_created then
    execute 'revoke all on public.profile_sections from public, anon, authenticated';
    execute 'grant select on public.profile_sections to service_role';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 6. Atomic award RPC.
--
-- The caller (server-only helper) supplies:
--   * the canonical owner (never anonymous);
--   * a 16-hex seed derived from HMAC-SHA256(secret, owner_type:owner_id);
--   * a deterministic 100-cell candidate order derived from the seed;
--   * the layout adjacency for Cast non-adjacency.
--
-- The function performs its own row lock, idempotency check, daily limit,
-- Cast cooldown, 100 cap, cell selection, journal insert and heart update in
-- one transaction. It never reads or writes temple_log, casts, vigil_hearts,
-- answers, analysis, archetype or scores.
-- ---------------------------------------------------------------------------
create or replace function public.award_heart_fragments(
  p_owner_type text,
  p_owner_id text,
  p_supabase_user_id text,
  p_source text,
  p_source_event_id text,
  p_seed text,
  p_candidate_order smallint[] default null,
  p_adjacency jsonb default '[]'::jsonb,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_source text := upper(coalesce(p_source, ''));
  v_event_id text := btrim(coalesce(p_source_event_id, ''));
  v_order smallint[];
  v_adjacency jsonb := case
    when jsonb_typeof(coalesce(p_adjacency, '[]'::jsonb)) = 'array'
      then coalesce(p_adjacency, '[]'::jsonb)
    else '[]'::jsonb
  end;
  v_heart public.hearts%rowtype;
  v_existing public.heart_fragments%rowtype;
  v_award_id bigint;
  v_daily integer := 0;
  v_last_cast timestamptz;
  v_requested integer;
  v_remaining_daily integer;
  v_remaining_total integer;
  v_award integer := 0;
  v_status text := 'awarded';
  v_available smallint[] := '{}'::smallint[];
  v_existing_cast smallint[] := '{}'::smallint[];
  v_selected smallint[] := '{}'::smallint[];
  v_candidate smallint;
  v_blocked smallint;
  v_neighbors jsonb;
  v_is_adjacent boolean;
  v_new_total integer;
  v_completed_at timestamptz;
begin
  if p_owner_type is null
     or p_owner_type not in ('supabase', 'telegram', 'link')
     or p_owner_id is null
     or char_length(btrim(p_owner_id)) = 0
     or char_length(p_owner_id) > 128 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'anonymous',
      'eventId', v_event_id
    );
  end if;

  if v_source not in ('VIGIL_SPARK', 'CAST') then
    return jsonb_build_object(
      'ok', false,
      'reason', 'invalid_source',
      'eventId', v_event_id
    );
  end if;

  if char_length(v_event_id) = 0 or char_length(v_event_id) > 200 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'invalid_event',
      'eventId', v_event_id
    );
  end if;

  if p_seed is null or p_seed !~ '^[0-9a-f]{16}$' then
    return jsonb_build_object(
      'ok', false,
      'reason', 'invalid_seed',
      'eventId', v_event_id
    );
  end if;

  -- A missing/malformed candidate order falls back to the natural cell order.
  -- The server always supplies a seeded order; the fallback keeps the function
  -- safe for read-only verification and older callers.
  if p_candidate_order is null
     or coalesce(array_length(p_candidate_order, 1), 0) <> 100
     or exists (
       select 1
       from unnest(p_candidate_order) as candidate
       where candidate < 0 or candidate > 99
     )
     or (
       select count(distinct candidate)
       from unnest(p_candidate_order) as candidate
     ) <> 100 then
    v_order := array(select generate_series(0, 99)::smallint);
  else
    v_order := p_candidate_order;
  end if;

  -- Lazy, atomic creation. The select below is the per-heart transaction lock.
  insert into public.hearts (
    owner_type,
    owner_id,
    supabase_user_id,
    seed,
    created_at,
    updated_at
  )
  values (
    p_owner_type,
    p_owner_id,
    p_supabase_user_id,
    p_seed,
    v_now,
    v_now
  )
  on conflict (owner_type, owner_id) do nothing;

  select *
  into v_heart
  from public.hearts
  where owner_type = p_owner_type
    and owner_id = p_owner_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'reason', 'unavailable',
      'eventId', v_event_id
    );
  end if;

  if p_supabase_user_id is not null and v_heart.supabase_user_id is null then
    update public.hearts
    set supabase_user_id = p_supabase_user_id,
        updated_at = v_now
    where id = v_heart.id;

    v_heart.supabase_user_id := p_supabase_user_id;
  end if;

  if (v_heart.adjacency is null or v_heart.adjacency = '[]'::jsonb)
     and v_adjacency <> '[]'::jsonb then
    update public.hearts
    set adjacency = v_adjacency,
        updated_at = v_now
    where id = v_heart.id;

    v_heart.adjacency := v_adjacency;
  end if;

  -- Idempotency: an event may be retried, but it can never award twice.
  select *
  into v_existing
  from public.heart_fragments
  where source_event_id = v_event_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'awarded', false,
      'fragmentsAwarded', 0,
      'fragments', v_heart.fragments_count,
      'total', 100,
      'heartId', v_heart.id,
      'eventId', v_event_id,
      'reason', 'duplicate',
      'completedAt', v_heart.completed_at
    );
  end if;

  select coalesce(sum(awarded_fragments), 0)::integer
  into v_daily
  from public.heart_fragments
  where heart_id = v_heart.id
    and awarded_fragments > 0
    and created_at > v_now - interval '24 hours';

  if v_source = 'CAST' then
    select max(created_at)
    into v_last_cast
    from public.heart_fragments
    where heart_id = v_heart.id
      and source = 'CAST'
      and awarded_fragments > 0;
  end if;

  v_requested := case when v_source = 'CAST' then 2 else 1 end;
  v_remaining_daily := greatest(0, 3 - v_daily);
  v_remaining_total := greatest(0, 100 - v_heart.fragments_count);

  if v_heart.fragments_count >= 100 then
    v_award := 0;
    v_status := 'complete';
  elsif v_source = 'CAST'
        and v_last_cast is not null
        and v_last_cast > v_now - interval '7 days' then
    v_award := 0;
    v_status := 'cast_cooldown';
  elsif v_remaining_daily <= 0 then
    v_award := 0;
    v_status := 'daily_limit';
  else
    v_award := least(v_requested, v_remaining_daily, v_remaining_total);
    v_status := 'awarded';
  end if;

  if v_award > 0 then
    select coalesce(array_agg(candidate order by ordinal), '{}'::smallint[])
    into v_available
    from unnest(v_order) with ordinality as ordered(candidate, ordinal)
    where not exists (
      select 1
      from public.heart_fragment_slots slot
      where slot.heart_id = v_heart.id
        and slot.fragment_index = ordered.candidate
    );

    if v_source = 'CAST' then
      select coalesce(array_agg(slot.fragment_index), '{}'::smallint[])
      into v_existing_cast
      from public.heart_fragment_slots slot
      where slot.heart_id = v_heart.id
        and slot.source = 'CAST';
    end if;

    foreach v_candidate in array v_available loop
      exit when cardinality(v_selected) >= v_award;

      if v_source = 'CAST' then
        v_is_adjacent := false;

        foreach v_blocked in array (v_existing_cast || v_selected) loop
          if v_blocked = v_candidate then
            v_is_adjacent := true;
            exit;
          end if;

          v_neighbors := v_heart.adjacency -> (v_candidate::integer);

          if jsonb_typeof(v_neighbors) = 'array'
             and v_neighbors @> to_jsonb(v_blocked::integer) then
            v_is_adjacent := true;
            exit;
          end if;
        end loop;

        if v_is_adjacent then
          continue;
        end if;
      end if;

      v_selected := array_append(v_selected, v_candidate);
    end loop;

    v_award := cardinality(v_selected);

    if v_award = 0 then
      v_status := 'no_capacity';
    end if;
  end if;

  insert into public.heart_fragments (
    heart_id,
    owner_type,
    owner_id,
    supabase_user_id,
    source,
    source_event_id,
    requested_fragments,
    awarded_fragments,
    fragment_indices,
    daily_fragments_before,
    daily_fragments_after,
    status,
    completed_at,
    created_at
  )
  values (
    v_heart.id,
    p_owner_type,
    p_owner_id,
    v_heart.supabase_user_id,
    v_source,
    v_event_id,
    v_requested,
    v_award,
    v_selected,
    v_daily,
    v_daily + v_award,
    v_status,
    v_heart.completed_at,
    v_now
  )
  on conflict (source_event_id) do nothing
  returning id into v_award_id;

  -- A concurrent writer on a different heart may have used the same event id.
  if v_award_id is null then
    select *
    into v_existing
    from public.heart_fragments
    where source_event_id = v_event_id;

    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'awarded', false,
      'fragmentsAwarded', 0,
      'fragments', v_heart.fragments_count,
      'total', 100,
      'heartId', v_heart.id,
      'eventId', v_event_id,
      'reason', 'duplicate',
      'completedAt', v_heart.completed_at
    );
  end if;

  if v_award > 0 then
    insert into public.heart_fragment_slots (
      heart_id,
      award_id,
      fragment_index,
      source,
      source_event_id,
      awarded_at
    )
    select
      v_heart.id,
      v_award_id,
      selected.fragment_index,
      v_source,
      v_event_id,
      v_now
    from unnest(v_selected) as selected(fragment_index);

    v_new_total := least(100, v_heart.fragments_count + v_award);
    v_completed_at := case
      when v_new_total >= 100 then coalesce(v_heart.completed_at, v_now)
      else v_heart.completed_at
    end;

    update public.hearts
    set fragments_count = v_new_total,
        completed_at = v_completed_at,
        updated_at = v_now
    where id = v_heart.id;

    update public.heart_fragments
    set completed_at = v_completed_at
    where id = v_award_id;
  else
    v_new_total := v_heart.fragments_count;
    v_completed_at := v_heart.completed_at;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'awarded', v_award > 0,
    'fragmentsAwarded', v_award,
    'fragments', v_new_total,
    'total', 100,
    'heartId', v_heart.id,
    'eventId', v_event_id,
    'reason', v_status,
    'completedAt', v_completed_at,
    'dailyFragments', v_daily + v_award,
    'fragmentIndices', to_jsonb(v_selected)
  );
end;
$$;

comment on function public.award_heart_fragments(
  text,
  text,
  text,
  text,
  text,
  text,
  smallint[],
  jsonb,
  timestamptz
) is
  'Transactional, idempotent heart fragment award. Service-role only. Enforces 3/24h, Cast 7-day cooldown, 100 cap and Cast non-adjacency without reading Cast answers or archetype.';

revoke all on function public.award_heart_fragments(
  text,
  text,
  text,
  text,
  text,
  text,
  smallint[],
  jsonb,
  timestamptz
) from public, anon, authenticated;

grant execute on function public.award_heart_fragments(
  text,
  text,
  text,
  text,
  text,
  text,
  smallint[],
  jsonb,
  timestamptz
) to service_role;

commit;
