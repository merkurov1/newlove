-- Pierrot Dev — persisted execution modes (legacy vs incremental)
-- Date: 2026-12-20
--
-- ADDITIVE ONLY. This migration adds nullable/defaulted metadata and replaces
-- the two claim functions. It does not delete, rewrite or renumber tasks,
-- attempts, events, workers or historical rows.
--
-- Why:
--   * the old flow executed every task on its own branch and relied on a PR,
--     full CI and a Vercel Preview for verification;
--   * the new flow accumulates successful task commits on one serialized
--     integration branch and separates verification/deployment into an explicit
--     owner-triggered release.
--
-- The execution mode is durable. New tasks default to `incremental`; only the
-- named grandfathered task(s) stay on `legacy`. A task without the column (i.e.
-- before this migration is applied) is treated as `legacy` by the application,
-- so nothing is silently moved onto the shared branch.

ALTER TABLE public.pierrot_dev_prompts
  ADD COLUMN IF NOT EXISTS execution_mode TEXT NOT NULL DEFAULT 'incremental';

ALTER TABLE public.pierrot_dev_prompts
  ADD COLUMN IF NOT EXISTS baseline_verification JSONB;

ALTER TABLE public.pierrot_dev_prompts
  ADD COLUMN IF NOT EXISTS integration_commit_sha TEXT;

ALTER TABLE public.pierrot_dev_prompts
  ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;

DO $$
BEGIN
  ALTER TABLE public.pierrot_dev_prompts
    DROP CONSTRAINT IF EXISTS pierrot_dev_prompts_execution_mode_check;

  ALTER TABLE public.pierrot_dev_prompts
    ADD CONSTRAINT pierrot_dev_prompts_execution_mode_check
    CHECK (execution_mode IN ('legacy', 'incremental'));
END $$;

CREATE INDEX IF NOT EXISTS pierrot_dev_prompts_execution_mode_idx
  ON public.pierrot_dev_prompts (execution_mode, status);

COMMENT ON COLUMN public.pierrot_dev_prompts.execution_mode IS
  'Durable execution flow: legacy = isolated branch + PR + full CI + Preview, incremental = commit to one shared integration branch, verified by a baseline report, released explicitly.';

COMMENT ON COLUMN public.pierrot_dev_prompts.baseline_verification IS
  'Baseline verification report persisted with the successful incremental commit. Self-reported evidence, never a substitute for release checks.';

COMMENT ON COLUMN public.pierrot_dev_prompts.integration_commit_sha IS
  'Exact commit produced by the task on the shared integration branch.';

COMMENT ON COLUMN public.pierrot_dev_prompts.released_at IS
  'Set when this task''s integration commit was included in a successful owner-triggered release.';

-- Grandfathered legacy work. The Temple redesign was already running on an
-- isolated branch when this migration landed; keep it untouched.
UPDATE public.pierrot_dev_prompts
   SET execution_mode = 'legacy'
 WHERE id = 'bb0af8a7-2930-4870-a7cf-cc7f6f855826'
   AND execution_mode IS DISTINCT FROM 'legacy';

-- The Temple text replacement task was explicitly moved to the new incremental
-- flow by the owner on 2026-11-29. This is a no-op against the default but
-- records the intent explicitly and survives a future bulk assignment.
UPDATE public.pierrot_dev_prompts
   SET execution_mode = 'incremental'
 WHERE id = '6bf167ed-62d2-4732-9ae6-39ebe28e1dfd'
   AND execution_mode IS DISTINCT FROM 'incremental';

-- ---------------------------------------------------------------------------
-- Next-queued claim: branch is derived from the persisted execution mode
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pierrot_dev_claim_next_task(
  p_worker_id TEXT,
  p_lease_seconds INTEGER DEFAULT 1800
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_task public.pierrot_dev_prompts%ROWTYPE;
  v_attempt public.pierrot_dev_attempts%ROWTYPE;
  v_next_attempt INTEGER;
  v_branch TEXT;
  v_base_ref TEXT;
  v_base_commit TEXT;
  v_incremental BOOLEAN;
  v_lease INTEGER;
  v_batch_id UUID;
  v_paused BOOLEAN;
BEGIN
  IF p_worker_id IS NULL OR length(btrim(p_worker_id)) < 4 THEN
    RAISE EXCEPTION 'invalid worker id';
  END IF;

  -- Serialize claims across every API instance. Combined with the partial
  -- unique index on active attempts this makes double-claim impossible and
  -- guarantees that only one task can edit the shared integration branch.
  PERFORM pg_advisory_xact_lock(7340219);

  v_lease := GREATEST(60, LEAST(COALESCE(p_lease_seconds, 1800), 21600));

  SELECT COALESCE((value #>> '{}')::BOOLEAN, FALSE)
    INTO v_paused
    FROM public.pierrot_dev_settings
   WHERE key = 'queue_paused';

  IF COALESCE(v_paused, FALSE) THEN
    RETURN NULL;
  END IF;

  -- Worker must be registered and recently alive.
  IF NOT EXISTS (
    SELECT 1 FROM public.pierrot_dev_workers w
     WHERE w.id = p_worker_id
       AND w.status IN ('online', 'idle')
       AND w.stop_requested = FALSE
       AND w.last_heartbeat_at IS NOT NULL
       AND w.last_heartbeat_at > NOW() - INTERVAL '120 seconds'
  ) THEN
    RETURN NULL;
  END IF;

  -- Exactly one active attempt across the whole system.
  IF EXISTS (
    SELECT 1 FROM public.pierrot_dev_attempts a
     WHERE a.status IN ('claimed', 'running')
  ) THEN
    RETURN NULL;
  END IF;

  SELECT p.*
    INTO v_task
    FROM public.pierrot_dev_prompts p
   WHERE p.status = 'queued'
     AND p.blocked_reason IS NULL
     -- Bounded automatic-retry backoff: not eligible before its timestamp.
     AND (p.retry_after_at IS NULL OR p.retry_after_at <= NOW())
     AND NOT EXISTS (
       SELECT 1
         FROM public.pierrot_dev_batch_items bi
         JOIN public.pierrot_dev_batches b ON b.id = bi.batch_id
        WHERE bi.task_id = p.id
          AND b.status = 'paused'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.pierrot_dev_batch_items dep_item
         JOIN public.pierrot_dev_prompts dep
           ON dep.id = dep_item.depends_on_task_id
        WHERE dep_item.task_id = p.id
          AND dep.status NOT IN ('verified', 'archived')
     )
   ORDER BY p.queue_position ASC NULLS LAST,
            p.queued_at ASC NULLS FIRST,
            p.created_at ASC NULLS LAST,
            p.id ASC
   FOR UPDATE SKIP LOCKED
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(MAX(a.attempt_number), 0) + 1
    INTO v_next_attempt
    FROM public.pierrot_dev_attempts a
   WHERE a.task_id = v_task.id;

  SELECT bi.batch_id INTO v_batch_id
    FROM public.pierrot_dev_batch_items bi
    JOIN public.pierrot_dev_batches b ON b.id = bi.batch_id
   WHERE bi.task_id = v_task.id
     AND b.status = 'active'
   ORDER BY bi.position ASC
   LIMIT 1;

  v_incremental := COALESCE(v_task.execution_mode, 'incremental') = 'incremental';

  IF v_incremental THEN
    -- One persistent branch. The worker starts from its current head, not from
    -- the old main baseline, so successful task commits accumulate in order.
    v_branch := 'pierrot/dev/integration';
    v_base_ref := 'pierrot/dev/integration';
    v_base_commit := NULL;
  ELSE
    v_branch := 'pierrot/dev/' || v_task.id::text || '/' || v_next_attempt::text;
    v_base_ref := COALESCE(v_task.base_ref, 'main');
    v_base_commit := v_task.base_commit;
  END IF;

  INSERT INTO public.pierrot_dev_attempts (
    task_id, attempt_number, batch_id, worker_id, status, branch,
    base_ref, base_commit, started_at, heartbeat_at, lease_expires_at,
    progress_stage
  ) VALUES (
    v_task.id, v_next_attempt, v_batch_id, p_worker_id, 'claimed', v_branch,
    v_base_ref, v_base_commit, NOW(), NOW(),
    NOW() + make_interval(secs => v_lease), 'claimed'
  )
  RETURNING * INTO v_attempt;

  UPDATE public.pierrot_dev_prompts
     SET status = 'in_progress',
         attempt_count = GREATEST(attempt_count, v_next_attempt),
         retry_after_at = NULL,
         last_error_code = NULL,
         last_error_message = NULL,
         updated_at = NOW()
   WHERE id = v_task.id;

  UPDATE public.pierrot_dev_workers
     SET status = 'busy',
         current_task_id = v_task.id,
         current_attempt_id = v_attempt.id,
         last_heartbeat_at = NOW(),
         updated_at = NOW()
   WHERE id = p_worker_id;

  INSERT INTO public.pierrot_dev_events (task_id, attempt_id, worker_id, type, message, payload)
  VALUES (
    v_task.id, v_attempt.id, p_worker_id, 'attempt.claimed', 'Worker claimed the task',
    jsonb_build_object(
      'attempt', v_next_attempt,
      'branch', v_branch,
      'executionMode', COALESCE(v_task.execution_mode, 'incremental')
    )
  );

  RETURN jsonb_build_object(
    'task', to_jsonb(v_task),
    'attempt', to_jsonb(v_attempt)
  );
END $$;

REVOKE ALL ON FUNCTION public.pierrot_dev_claim_next_task(TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_claim_next_task(TEXT, INTEGER)
  TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_claim_next_task(TEXT, INTEGER) IS
  'Atomically claims the next queued task in strict FIFO order. Incremental tasks receive the shared integration branch; legacy tasks keep a per-attempt branch.';

-- ---------------------------------------------------------------------------
-- Targeted claim: same execution-mode branch rules
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pierrot_dev_claim_task(
  p_task_id UUID,
  p_worker_id TEXT,
  p_lease_seconds INTEGER DEFAULT 1800
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_task public.pierrot_dev_prompts%ROWTYPE;
  v_attempt public.pierrot_dev_attempts%ROWTYPE;
  v_next_attempt INTEGER;
  v_branch TEXT;
  v_base_ref TEXT;
  v_base_commit TEXT;
  v_incremental BOOLEAN;
  v_lease INTEGER;
  v_batch_id UUID;
  v_paused BOOLEAN;
BEGIN
  IF p_task_id IS NULL THEN
    RAISE EXCEPTION 'task id is required';
  END IF;
  IF p_worker_id IS NULL OR length(btrim(p_worker_id)) < 4 THEN
    RAISE EXCEPTION 'invalid worker id';
  END IF;

  PERFORM pg_advisory_xact_lock(7340219);

  v_lease := GREATEST(60, LEAST(COALESCE(p_lease_seconds, 1800), 21600));

  SELECT COALESCE((value #>> '{}')::BOOLEAN, FALSE)
    INTO v_paused
    FROM public.pierrot_dev_settings
   WHERE key = 'queue_paused';

  IF COALESCE(v_paused, FALSE) THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.pierrot_dev_workers w
     WHERE w.id = p_worker_id
       AND w.status IN ('online', 'idle')
       AND w.stop_requested = FALSE
       AND w.last_heartbeat_at IS NOT NULL
       AND w.last_heartbeat_at > NOW() - INTERVAL '120 seconds'
  ) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.pierrot_dev_attempts a
     WHERE a.status IN ('claimed', 'running')
  ) THEN
    RETURN NULL;
  END IF;

  SELECT p.*
    INTO v_task
    FROM public.pierrot_dev_prompts p
   WHERE p.id = p_task_id
     AND p.status = 'queued'
     AND p.blocked_reason IS NULL
     AND (p.assigned_executor IS NULL OR p.assigned_executor = 'actions')
     -- Bounded automatic-retry backoff: a targeted dispatch must not bypass it.
     AND (p.retry_after_at IS NULL OR p.retry_after_at <= NOW())
     AND NOT EXISTS (
       SELECT 1
         FROM public.pierrot_dev_batch_items bi
         JOIN public.pierrot_dev_batches b ON b.id = bi.batch_id
        WHERE bi.task_id = p.id
          AND b.status = 'paused'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.pierrot_dev_batch_items dep_item
         JOIN public.pierrot_dev_prompts dep
           ON dep.id = dep_item.depends_on_task_id
        WHERE dep_item.task_id = p.id
          AND dep.status NOT IN ('verified', 'archived')
     )
   FOR UPDATE SKIP LOCKED
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(MAX(a.attempt_number), 0) + 1
    INTO v_next_attempt
    FROM public.pierrot_dev_attempts a
   WHERE a.task_id = v_task.id;

  SELECT bi.batch_id INTO v_batch_id
    FROM public.pierrot_dev_batch_items bi
    JOIN public.pierrot_dev_batches b ON b.id = bi.batch_id
   WHERE bi.task_id = v_task.id
     AND b.status = 'active'
   ORDER BY bi.position ASC
   LIMIT 1;

  v_incremental := COALESCE(v_task.execution_mode, 'incremental') = 'incremental';

  IF v_incremental THEN
    v_branch := 'pierrot/dev/integration';
    v_base_ref := 'pierrot/dev/integration';
    v_base_commit := NULL;
  ELSE
    v_branch := 'pierrot/dev/' || v_task.id::text || '/' || v_next_attempt::text;
    v_base_ref := COALESCE(v_task.base_ref, 'main');
    v_base_commit := v_task.base_commit;
  END IF;

  INSERT INTO public.pierrot_dev_attempts (
    task_id, attempt_number, batch_id, worker_id, status, branch,
    base_ref, base_commit, started_at, heartbeat_at, lease_expires_at,
    progress_stage
  ) VALUES (
    v_task.id, v_next_attempt, v_batch_id, p_worker_id, 'claimed', v_branch,
    v_base_ref, v_base_commit, NOW(), NOW(),
    NOW() + make_interval(secs => v_lease), 'claimed'
  )
  RETURNING * INTO v_attempt;

  UPDATE public.pierrot_dev_prompts
     SET status = 'in_progress',
         attempt_count = GREATEST(attempt_count, v_next_attempt),
         retry_after_at = NULL,
         last_error_code = NULL,
         last_error_message = NULL,
         updated_at = NOW()
   WHERE id = v_task.id;

  UPDATE public.pierrot_dev_workers
     SET status = 'busy',
         current_task_id = v_task.id,
         current_attempt_id = v_attempt.id,
         updated_at = NOW()
   WHERE id = p_worker_id;

  INSERT INTO public.pierrot_dev_events (task_id, attempt_id, worker_id, type, message, payload)
  VALUES (
    v_task.id, v_attempt.id, p_worker_id, 'attempt.claimed', 'Worker claimed the task',
    jsonb_build_object(
      'attempt', v_next_attempt,
      'branch', v_branch,
      'executionMode', COALESCE(v_task.execution_mode, 'incremental')
    )
  );

  RETURN jsonb_build_object(
    'task', to_jsonb(v_task),
    'attempt', to_jsonb(v_attempt)
  );
END $$;

REVOKE ALL ON FUNCTION public.pierrot_dev_claim_task(UUID, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_claim_task(UUID, TEXT, INTEGER)
  TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_claim_task(UUID, TEXT, INTEGER) IS
  'Atomically claims one explicitly requested queued task when its retry backoff has elapsed. Incremental tasks receive the shared integration branch; legacy tasks keep a per-attempt branch.';

-- ---------------------------------------------------------------------------
-- Release gate: atomically pause the queue and refuse while work is active
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pierrot_dev_release_begin()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous BOOLEAN;
  v_active UUID;
  v_in_progress INTEGER;
BEGIN
  -- Same advisory lock as every claim. A release can therefore never race a
  -- claim into editing the shared integration branch after the gate opened.
  PERFORM pg_advisory_xact_lock(7340219);

  SELECT COALESCE((value #>> '{}')::BOOLEAN, FALSE)
    INTO v_previous
    FROM public.pierrot_dev_settings
   WHERE key = 'queue_paused';

  SELECT a.id
    INTO v_active
    FROM public.pierrot_dev_attempts a
   WHERE a.status IN ('claimed', 'running')
   ORDER BY a.started_at ASC NULLS FIRST
   LIMIT 1;

  SELECT COUNT(*)
    INTO v_in_progress
    FROM public.pierrot_dev_prompts p
   WHERE p.status = 'in_progress';

  IF v_active IS NOT NULL OR COALESCE(v_in_progress, 0) > 0 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RELEASE_ACTIVE_EXECUTION',
      'active_attempt_id', v_active,
      'in_progress_tasks', COALESCE(v_in_progress, 0),
      'queue_paused', COALESCE(v_previous, FALSE)
    );
  END IF;

  INSERT INTO public.pierrot_dev_settings (key, value, updated_at)
  VALUES ('queue_paused', to_jsonb(TRUE), NOW())
  ON CONFLICT (key) DO UPDATE
    SET value = to_jsonb(TRUE), updated_at = NOW();

  RETURN jsonb_build_object(
    'ok', TRUE,
    'previous_paused', COALESCE(v_previous, FALSE),
    'queue_paused', TRUE
  );
END $$;

REVOKE ALL ON FUNCTION public.pierrot_dev_release_begin()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_release_begin()
  TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_release_begin() IS
  'Atomically pauses task claims and refuses a release while an attempt or in_progress task exists. Uses the same advisory lock as a claim.';

-- ---------------------------------------------------------------------------
-- Manual verification (not executed automatically)
-- ---------------------------------------------------------------------------
--   SELECT id, execution_mode FROM public.pierrot_dev_prompts
--    WHERE id IN ('bb0af8a7-2930-4870-a7cf-cc7f6f855826',
--                 '6bf167ed-62d2-4732-9ae6-39ebe28e1dfd');
--   SELECT pg_get_functiondef('public.pierrot_dev_claim_next_task(text,integer)'::regprocedure);
--   SELECT pg_get_functiondef('public.pierrot_dev_claim_task(uuid,text,integer)'::regprocedure);
-- Expected:
--   * the Temple redesign row is legacy, the text task is incremental;
--   * an incremental claim writes branch = base_ref = 'pierrot/dev/integration';
--   * a legacy claim still writes pierrot/dev/<task>/<attempt>;
--   * the single-active-attempt guard and queue order are unchanged.
