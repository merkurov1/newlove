-- Rollback: Pierrot Dev persisted execution modes
-- Date: 2026-12-20
--
-- Manual only. This removes the additive execution-mode metadata introduced by
-- 2026-12-20_pierrot_dev_execution_modes.sql. It intentionally does NOT touch
-- task, attempt, event or worker history.
--
-- It also restores the previous claim functions from
-- 2026-12-18_pierrot_dev_queue_fifo_alignment.sql (generic claim) and
-- 2026-12-16_pierrot_dev_execution_retry.sql (targeted claim) when their exact
-- definitions are applied again. Apply those two migrations after this file if
-- the previous per-attempt behaviour must be fully restored.

BEGIN;

DROP INDEX IF EXISTS public.pierrot_dev_prompts_execution_mode_idx;

ALTER TABLE public.pierrot_dev_prompts
  DROP CONSTRAINT IF EXISTS pierrot_dev_prompts_execution_mode_check;

ALTER TABLE public.pierrot_dev_prompts
  DROP COLUMN IF EXISTS execution_mode;

ALTER TABLE public.pierrot_dev_prompts
  DROP COLUMN IF EXISTS baseline_verification;

ALTER TABLE public.pierrot_dev_prompts
  DROP COLUMN IF EXISTS integration_commit_sha;

ALTER TABLE public.pierrot_dev_prompts
  DROP COLUMN IF EXISTS released_at;

COMMIT;
