-- Read-only audit for the heart profile server model.
--
-- Run against staging or a read-only production connection. This file contains
-- no INSERT/UPDATE/DELETE/DDL and must never be applied as a migration.

-- 1. Applied migration history and the expected version floor.
select version, name, inserted_at
from supabase_migrations.schema_migrations
where version >= '20261221000000'
order by version;

-- 2. Heart tables, RLS state and owners.
select
  n.nspname as schema_name,
  c.relname as object_name,
  case c.relkind
    when 'r' then 'table'
    when 'v' then 'view'
    when 'm' then 'matview'
    when 'p' then 'partitioned_table'
    else c.relkind::text
  end as object_type,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'hearts',
    'heart_fragments',
    'heart_fragment_slots',
    'heart_public_summaries',
    'telegram_profiles',
    'profile_sections'
  )
order by c.relname;

-- 3. Columns, types, nullability and defaults.
select
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default,
  identity_generation
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'hearts',
    'heart_fragments',
    'heart_fragment_slots'
  )
order by table_name, ordinal_position;

-- 4. Constraints, including the unique source_event_id and 0..100 cap.
select
  conrelid::regclass as table_name,
  conname,
  contype,
  pg_get_constraintdef(oid) as definition,
  convalidated
from pg_constraint
where connamespace = 'public'::regnamespace
  and conrelid::regclass::text in (
    'public.hearts',
    'public.heart_fragments',
    'public.heart_fragment_slots'
  )
order by conrelid::regclass::text, contype, conname;

-- 5. Indexes used for the health of the per-heart journal and slots.
select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('hearts', 'heart_fragments', 'heart_fragment_slots')
order by tablename, indexname;

-- 6. RLS policies: raw heart tables must have none for anon/authenticated.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'hearts',
    'heart_fragments',
    'heart_fragment_slots',
    'heart_public_summaries'
  )
order by tablename, policyname;

-- 7. Table grants. Raw hearts must be service_role only; the aggregate view is
--    the only public heart surface.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'hearts',
    'heart_fragments',
    'heart_fragment_slots',
    'heart_public_summaries',
    'telegram_profiles',
    'profile_sections'
  )
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

-- 8. Column grants for the public aggregate and the compatibility views.
select table_name, column_name, grantee, privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and table_name in (
    'hearts',
    'heart_fragments',
    'heart_fragment_slots',
    'heart_public_summaries'
  )
  and grantee in ('anon', 'authenticated')
order by table_name, column_name, grantee;

-- 9. The award RPC definition, security mode, search_path and EXECUTE grants.
select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer,
  coalesce(array_to_string(p.proconfig, ','), '') as config,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'award_heart_fragments';

-- 10. Realtime publication membership. Raw heart data must not be broadcast.
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('hearts', 'heart_fragments', 'heart_fragment_slots');

-- 11. Heart completion invariant and daily journal shape.
select
  count(*) filter (where fragments_count = 100 and completed_at is not null) as completed_hearts,
  count(*) filter (where fragments_count > 100) as over_limit_hearts,
  count(*) filter (where completed_at is not null and fragments_count < 100) as inconsistent_completed_hearts
from public.hearts;

select
  heart_id,
  count(*) filter (where awarded_fragments > 0) as award_events,
  coalesce(sum(awarded_fragments) filter (
    where created_at > now() - interval '24 hours'
  ), 0) as fragments_last_24h
from public.heart_fragments
group by heart_id
having coalesce(sum(awarded_fragments) filter (
  where created_at > now() - interval '24 hours'
), 0) > 3
order by fragments_last_24h desc;
