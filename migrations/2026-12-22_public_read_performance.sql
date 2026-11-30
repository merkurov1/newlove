-- Public read performance for the Temple and Vigil surfaces.
--
-- Supersedes the never-applied 2026-12-21 file. The earlier version was unsafe
-- to apply during the incident because it used plain CREATE INDEX inside a
-- transaction (a long write lock on public.vigil_spark_claims) and indexed
-- predicates the planner does not use.
--
-- Ordering: allocate the next managed version strictly above
-- max(supabase_migrations.schema_migrations.version) before applying. The
-- intended logical date is 2026-12-22 (version 20261222000000); confirm the
-- production maximum first. Never rewrite an already-applied version.
--
-- This file is additive and idempotent. It does not delete or rewrite rows.
--
-- OPERATIONAL NOTE: CREATE INDEX CONCURRENTLY cannot run inside a transaction.
-- Apply each statement below separately in autocommit mode (psql/SQL editor),
-- or use a migration runner that does not wrap the file. Do not add
-- begin/commit around this file.
--
-- Before/after the index changes, verify the plans with:
--   explain (analyze, buffers)
--   select count(*) from public.vigil_spark_claims
--    where last_spark_at > now() - interval '24 hours';
--
--   explain (analyze, buffers)
--   select * from public.vigil_spark_metrics;

-- The rolling 24h supporter count filters on last_spark_at. Without this index
-- every public state refresh scans the entire claim table.
create index concurrently if not exists vigil_spark_claims_last_spark_idx
  on public.vigil_spark_claims (last_spark_at);

-- Public media reads order by created_at desc (limit 5000/500). Without this
-- index PostgreSQL scans the whole table and sorts it on every regeneration.
create index concurrently if not exists media_archive_records_created_idx
  on public.media_archive_records (created_at desc);

-- The previous view ran five independent count/min subqueries over the same
-- table. One aggregate pass returns the same values with one scan.
-- Column names, order and types are unchanged, so CREATE OR REPLACE is safe.
create or replace view public.vigil_spark_metrics as
select
  (select lifetime_total from public.vigil_spark_stats where id = 1)
    as lifetime_total,
  count(*) filter (where spark_count > 0) as unique_participants,
  count(*) filter (where spark_count > 1) as returning_participants,
  count(*) filter (
    where spark_count > 0 and identity_key like 'tg:%'
  ) as telegram_participants,
  count(*) filter (
    where spark_count > 0 and identity_key like 'sb:%'
  ) as supabase_participants,
  min(created_at) filter (where spark_count > 0) as reliable_since
from public.vigil_spark_claims;

comment on view public.vigil_spark_metrics is
  'Aggregate-only Vigil metrics for /api/vigil/state. Never returns identity keys, names or per-person rows. One aggregate pass over vigil_spark_claims.';

revoke all on public.vigil_spark_metrics from public, anon, authenticated;
grant select on public.vigil_spark_metrics to service_role;
