-- Public read performance for the Temple and Vigil surfaces.
--
-- The public /temple and /api/vigil/state reads were doing several full scans
-- of public.vigil_spark_claims on every request. Under load that kept database
-- sessions open long enough to exhaust the pooler, and every retry made the
-- queue longer.
--
-- This migration is additive and safe to re-run:
--   1. index the rolling 24h supporter window;
--   2. collapse the six independent scans in vigil_spark_metrics into one
--      aggregate pass;
--   3. add covering indexes for the aggregate predicates.
--
-- Apply it during a quiet window. It does not rewrite or delete any row.

begin;

create index if not exists vigil_spark_claims_last_spark_idx
  on public.vigil_spark_claims (last_spark_at desc);

create index if not exists vigil_spark_claims_spark_count_idx
  on public.vigil_spark_claims (spark_count)
  where spark_count > 0;

create index if not exists vigil_spark_claims_identity_prefix_idx
  on public.vigil_spark_claims ((left(identity_key, 3)))
  where spark_count > 0;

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

commit;
