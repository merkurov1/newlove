-- Read-only migration-history and Telegram Stage 1/2 drift audit.
--
-- Run in the Supabase SQL editor or with:
--   psql "$DATABASE_URL" -f sql/audit/migration_history_and_telegram_drift.sql
--
-- Every statement is a SELECT. This file does not apply, validate, rename,
-- delete or insert a migration, and it does not change a table or policy.

-- 1. Managed history in application order and version order.
select version,
       name,
       inserted_at,
       left(version, 8)::date as version_date,
       inserted_at::date as applied_date
from supabase_migrations.schema_migrations
order by version;

-- 2. Versions whose numeric date is ahead of the audit date.
select version,
       name,
       inserted_at,
       left(version, 8)::date as version_date
from supabase_migrations.schema_migrations
where left(version, 8)::date > current_date
order by version;

-- 3. Apply-order inversions: a row applied after a higher numeric version.
select version,
       name,
       inserted_at,
       lag(version) over (order by inserted_at, version) as previous_version,
       lag(name) over (order by inserted_at, version) as previous_name,
       lag(inserted_at) over (order by inserted_at, version) as previous_inserted_at
from supabase_migrations.schema_migrations
order by inserted_at, version;

with ordered as (
  select version,
         name,
         inserted_at,
         lag(version) over (order by inserted_at, version) as previous_version
  from supabase_migrations.schema_migrations
)
select *
from ordered
where previous_version is not null
  and version < previous_version;

-- 4. Known backdated/future source exceptions. The version stays immutable.
with exceptions(version, source_file, header_date, note) as (
  values
    ('20261202000000',
     'migrations/2026-12-02_public_presence_bluesky.sql',
     '2026-12-02',
     'future-dated source version already applied'),
    ('20261212000000',
     'migrations/2026-12-12_pierrot_actions_executor.sql',
     '2026-12-12',
     'future-dated source version already applied'),
    ('20261213000000',
     'migrations/2026-12-13_pierrot_actions_routing.sql',
     '2026-12-13',
     'future-dated source version already applied'),
    ('20261120024031',
     'migrations/2026-12-14_pierrot_actions_dispatch_recovery.sql',
     '2026-12-14',
     'candidate source; confirm the production row name before recording it'),
    ('20261120024031',
     'migrations/2026-12-14_pierrot_personal_assistant.sql',
     '2026-12-14',
     'candidate source; confirm the production row name before recording it'),
    ('20261120024031',
     'migrations/2026-12-14_youtube_management.sql',
     '2026-12-14',
     'candidate source; added after the version timestamp')
)
select e.*,
       m.name as production_name,
       m.inserted_at,
       left(m.version, 8)::date as version_date
from exceptions e
left join supabase_migrations.schema_migrations m on m.version = e.version
order by e.version, e.source_file;

-- 5. Stage 1/2 tables and RLS state.
select c.relname as table_name,
       case c.relkind when 'r' then 'table' when 'p' then 'partitioned_table' else c.relkind::text end as object_type,
       c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'telegram_channels',
    'telegram_editorial_events',
    'telegram_editorial_drafts',
    'telegram_editorial_journal',
    'telegram_editorial_manual_covered',
    'telegram_editorial_settings'
  )
order by c.relname;

-- 6. Stage 1 named constraints and the Stage 2 indexes.
select con.conname as constraint_name,
       cls.relname as table_name,
       con.contype as constraint_type,
       con.convalidated
from pg_constraint con
join pg_class cls on cls.oid = con.conrelid
join pg_namespace n on n.oid = cls.relnamespace
where n.nspname = 'public'
  and con.conname in (
    'telegram_channels_identity_present',
    'telegram_channels_chat_id_unique'
  )
order by con.conname;

select indexname, tablename, indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'telegram_editorial_events_channel_time_idx',
    'telegram_editorial_drafts_channel_status_idx',
    'telegram_editorial_drafts_channel_fingerprint_idx',
    'telegram_editorial_journal_draft_idx',
    'telegram_editorial_journal_channel_time_idx'
  )
order by indexname;

-- 7. Client grants on Stage 1/2 tables. anon/authenticated should be absent.
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'telegram_channels',
    'telegram_editorial_events',
    'telegram_editorial_drafts',
    'telegram_editorial_journal',
    'telegram_editorial_manual_covered',
    'telegram_editorial_settings'
  )
  and grantee in ('anon', 'authenticated')
order by table_name, grantee, privilege_type;

-- 8. Pierrot identity constraints validated by production version 20261129104454.
select con.conname as constraint_name,
       cls.relname as table_name,
       con.convalidated,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class cls on cls.oid = con.conrelid
join pg_namespace n on n.oid = cls.relnamespace
where n.nspname = 'public'
  and con.conname in (
    'pierrot_conversations_identity_type_check',
    'pierrot_conversations_visitor_id_check',
    'pierrot_conversations_identity_source_check',
    'pierrot_conversations_identity_consistency_check'
  )
order by con.conname;

-- 9. Rows that would fail the validated identity predicates, if any slipped in.
select count(*) as identity_type_violations
from public.pierrot_conversations
where identity_type not in ('owner', 'visitor', 'unknown');

select count(*) as visitor_id_violations
from public.pierrot_conversations
where visitor_id is not null
  and visitor_id !~ '^[A-Za-z0-9_-]{8,64}$';

select count(*) as identity_source_violations
from public.pierrot_conversations
where identity_source is not null
  and identity_source not in (
    'supabase_session',
    'bearer_jwt',
    'telegram_init_data',
    'telegram_owner',
    'visitor_local_storage',
    'anonymous'
  );

select count(*) as identity_consistency_violations
from public.pierrot_conversations
where not (
  identity_type in ('owner', 'visitor', 'unknown')
  and (
    (identity_type = 'owner' and identity_verified_at is not null)
    or (identity_type = 'visitor' and visitor_id is not null and identity_verified_at is null)
    or (identity_type = 'unknown' and visitor_id is null)
  )
);
