-- Read-only verification for the Pierrot Dev execution-retry migration.
--
-- Source migration:
--   migrations/2026-12-16_pierrot_dev_execution_retry.sql
-- Dependent later migration:
--   migrations/2026-12-18_pierrot_dev_queue_fifo_alignment.sql
--
-- Run in the Supabase SQL editor or with:
--   psql "$DATABASE_URL" -f sql/audit/pierrot_dev_execution_retry.sql
--
-- Every statement is a SELECT. This file does not apply a migration, write a
-- row, change a column, create an index or alter a function. It also never
-- prints an environment value or credential.
--
-- Production `supabase_migrations.schema_migrations` is the authority. A
-- repository filename alone is not proof that the migration was applied.

-- ===========================================================================
-- Part A — preflight (safe before the additive migration is applied)
-- ===========================================================================

-- A1. Does production history already contain the migration versions?
-- Expected before applying: 0 rows. Expected after applying 12-16 only:
-- 20261216000000. Apply 12-18 only after 12-16.
select version,
       name,
       inserted_at
from supabase_migrations.schema_migrations
where version in ('20261216000000', '20261218000000')
order by version;

-- A1b. Anomaly: the FIFO migration is recorded but the retry prerequisite is
-- not. Expected: 0 rows. If this returns a row, do not apply 12-16: it would
-- replace the FIFO claim function with the older pre-FIFO order. Reconcile the
-- history with the owner instead.
select 'DEPENDENT_MIGRATION_WITHOUT_PREREQUISITE' as finding,
       now() as observed_at
where exists (
        select 1
        from supabase_migrations.schema_migrations
        where version = '20261218000000'
      )
  and not exists (
        select 1
        from supabase_migrations.schema_migrations
        where version = '20261216000000'
      );

-- A2. The prompt table must exist and own the status constraint the migration
-- replaces. If this returns no row, stop: the migration is not compatible with
-- this schema.
select c.conname,
       c.contype,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'public.pierrot_dev_prompts'::regclass
  and c.conname = 'pierrot_dev_prompts_status_check';

-- A3. No existing row may hold a status outside the widened vocabulary.
-- Expected: 0 rows. A row here would make ADD CONSTRAINT fail and must be
-- handled by the owner before applying anything.
select status,
       count(*) as rows
from public.pierrot_dev_prompts
where status not in (
    'draft',
    'ready',
    'queued',
    'in_progress',
    'review',
    'verified',
    'failed',
    'manual_review',
    'rejected',
    'cancelled',
    'archived',
    'blocked',
    'used'
  )
group by status
order by status;

-- A4. Show all other check constraints on the table so a name collision cannot
-- be mistaken for the status vocabulary.
select c.conname,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'public.pierrot_dev_prompts'::regclass
  and c.contype = 'c'
order by c.conname;

-- A5. Current claim functions. Before applying they do not contain the retry
-- predicate; after applying both must.
select p.proname,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('pierrot_dev_claim_next_task', 'pierrot_dev_claim_task');

-- ===========================================================================
-- Part B — post-apply (run only after 2026-12-16 is recorded as applied)
-- ===========================================================================

-- B1. The additive column and its partial index exist and the column is
-- nullable, so old rows stay eligible immediately.
select column_name,
       data_type,
       is_nullable,
       column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'pierrot_dev_prompts'
  and column_name = 'retry_after_at';

select indexname,
       indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'pierrot_dev_prompts'
  and indexname = 'pierrot_dev_prompts_retry_after_idx';

-- B2. The status constraint must still allow every previous value plus
-- manual_review.
select pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'public.pierrot_dev_prompts'::regclass
  and c.conname = 'pierrot_dev_prompts_status_check';

-- B3. Both claim functions must enforce the backoff and clear it atomically.
select p.proname,
       position('retry_after_at' in pg_get_functiondef(p.oid)) > 0 as mentions_retry_after,
       position('(p.retry_after_at IS NULL OR p.retry_after_at <= NOW())'
                in pg_get_functiondef(p.oid)) > 0 as enforces_backoff,
       position('retry_after_at = NULL' in pg_get_functiondef(p.oid)) > 0 as clears_on_claim
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('pierrot_dev_claim_next_task', 'pierrot_dev_claim_task')
order by p.proname;

-- B4. Visibility: queued tasks currently cooling down, and any future
-- timestamp that is implausibly far away. Both lists are informational.
select id,
       status,
       retry_after_at,
       attempt_count,
       last_error_code
from public.pierrot_dev_prompts
where status = 'queued'
  and retry_after_at is not null
order by retry_after_at asc;

select id,
       retry_after_at
from public.pierrot_dev_prompts
where retry_after_at is not null
  and retry_after_at > now() + interval '1 day'
order by retry_after_at asc;

-- B5. Apply order: 12-16 must have been recorded before 12-18.
select version,
       name,
       inserted_at,
       lag(version) over (order by inserted_at, version) as previous_version
from supabase_migrations.schema_migrations
where version in ('20261216000000', '20261218000000')
order by inserted_at, version;
