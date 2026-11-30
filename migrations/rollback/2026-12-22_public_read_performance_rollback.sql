-- Roll back 2026-12-22_public_read_performance.sql.
--
-- Restores the previous multi-scan view and removes the indexes added by the
-- forward migration. Safe to run after the forward migration.
--
-- DROP INDEX CONCURRENTLY cannot run inside a transaction. Apply each
-- statement separately in autocommit mode.

create or replace view public.vigil_spark_metrics as
select
  (select lifetime_total from public.vigil_spark_stats where id = 1)
    as lifetime_total,
  (select count(*)::bigint from public.vigil_spark_claims where spark_count > 0)
    as unique_participants,
  (select count(*)::bigint from public.vigil_spark_claims where spark_count > 1)
    as returning_participants,
  (
    select count(*)::bigint
    from public.vigil_spark_claims
    where spark_count > 0
      and identity_key like 'tg:%'
  ) as telegram_participants,
  (
    select count(*)::bigint
    from public.vigil_spark_claims
    where spark_count > 0
      and identity_key like 'sb:%'
  ) as supabase_participants,
  (select min(created_at) from public.vigil_spark_claims where spark_count > 0)
    as reliable_since;

comment on view public.vigil_spark_metrics is
  'Aggregate-only Vigil metrics for /api/vigil/state. Never returns identity keys, names or per-person rows.';

revoke all on public.vigil_spark_metrics from public, anon, authenticated;
grant select on public.vigil_spark_metrics to service_role;

drop index concurrently if exists public.vigil_spark_claims_last_spark_idx;
drop index concurrently if exists public.media_archive_records_created_idx;
