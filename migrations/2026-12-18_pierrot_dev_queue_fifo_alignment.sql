-- Pierrot Dev — one FIFO order for dispatch selection, reservation and queue-head
-- Date: 2026-12-18
--
-- ADDITIVE ONLY. Do NOT apply automatically to production.
--
-- Why:
--   The server-side dispatcher used to read queued tasks ordered by
--   `priority DESC, queue_position ASC`, while the reservation path guarded the
--   global active attempt without a queue-head predicate. A higher-priority task
--   with a later queue_position could therefore be selected by the dispatcher
--   even though FIFO says another task is first. The failure looked like
--   `ACTIONS_DISPATCH_ALREADY_REQUESTED` even when the marker was NULL, which
--   hid the real cause.
--
-- Guarantees:
--   * `pierrot_dev_queue_head_id()` is the single SQL definition of the FIFO
--     head: queue_position ASC NULLS LAST, queued_at ASC NULLS FIRST,
--     created_at ASC NULLS LAST, id ASC. Priority is not part of the order.
--   * `pierrot_dev_queue_is_head(uuid)` exposes the same predicate.
--   * the generic `pierrot_dev_claim_next_task` uses the same FIFO order, so a
--     non-Actions worker cannot claim a later priority-first task either.
--   * a *first* reservation is accepted only for the FIFO head. Renewing an
--     existing reservation (bounded retry) is unchanged, so a task already in
--     flight is never invalidated by a later queue reorder.
--   * a not-head refusal returns a distinct `NOT_QUEUE_HEAD` code and the real
--     head task id, so callers cannot confuse it with an existing marker.
--   * the advisory lock (7340219), single-active-attempt guard, attempt budget,
--     routing assignment and completion RPC are unchanged.
--
-- Manual application only. Do not apply to production automatically.

-- ---------------------------------------------------------------------------
-- FIFO index matching the head predicate
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS pierrot_dev_prompts_queue_fifo_idx
  ON public.pierrot_dev_prompts (
    queue_position ASC NULLS LAST,
    queued_at ASC NULLS FIRST,
    created_at ASC,
    id ASC
  )
  WHERE status = 'queued'
    AND blocked_reason IS NULL
    AND actions_dispatch_requested_at IS NULL;

COMMENT ON INDEX public.pierrot_dev_prompts_queue_fifo_idx IS
  'Supports the strict FIFO dispatcher and pierrot_dev_queue_head_id().';

-- ---------------------------------------------------------------------------
-- Single FIFO head predicate
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pierrot_dev_queue_head_id()
RETURNS UUID
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT p.id
    FROM public.pierrot_dev_prompts p
   WHERE p.status = 'queued'
     AND p.blocked_reason IS NULL
     -- The dispatcher never hands a task to Actions when the owner explicitly
     -- reserved the manual Codespace executor.
     AND p.assigned_executor IS DISTINCT FROM 'codespace'
     -- Bounded automatic-retry backoff: a cooling-down task is not eligible,
     -- so it cannot block the next due FIFO task.
     AND (p.retry_after_at IS NULL OR p.retry_after_at <= NOW())
     -- An already-reserved task is in flight and is skipped by the dispatcher;
     -- it must not make later tasks permanently not-head.
     AND p.actions_dispatch_requested_at IS NULL
   ORDER BY p.queue_position ASC NULLS LAST,
            p.queued_at ASC NULLS FIRST,
            p.created_at ASC NULLS LAST,
            p.id ASC
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.pierrot_dev_queue_head_id() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_queue_head_id() TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_queue_head_id() IS
  'Returns the next eligible FIFO queue task using the same order as readQueuedTasksForDispatch().';

CREATE OR REPLACE FUNCTION public.pierrot_dev_queue_is_head(p_task_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT p_task_id IS NOT NULL
     AND p_task_id = public.pierrot_dev_queue_head_id();
$$;

REVOKE ALL ON FUNCTION public.pierrot_dev_queue_is_head(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_queue_is_head(UUID) TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_queue_is_head(UUID) IS
  'True only when the task is the strict FIFO head. Null queue_position sorts last; equal timestamps fall back to created_at then id.';

-- ---------------------------------------------------------------------------
-- Generic next-queued claim uses the same FIFO order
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
  v_lease INTEGER;
  v_batch_id UUID;
  v_paused BOOLEAN;
BEGIN
  IF p_worker_id IS NULL OR length(btrim(p_worker_id)) < 4 THEN
    RAISE EXCEPTION 'invalid worker id';
  END IF;

  -- Serialize claims across every API instance. Combined with the partial
  -- unique index on active attempts this makes double-claim impossible.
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

  v_branch := 'pierrot/dev/' || v_task.id::text || '/' || v_next_attempt::text;

  INSERT INTO public.pierrot_dev_attempts (
    task_id, attempt_number, batch_id, worker_id, status, branch,
    base_ref, base_commit, started_at, heartbeat_at, lease_expires_at,
    progress_stage
  ) VALUES (
    v_task.id, v_next_attempt, v_batch_id, p_worker_id, 'claimed', v_branch,
    COALESCE(v_task.base_ref, 'main'), v_task.base_commit, NOW(), NOW(),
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
    jsonb_build_object('attempt', v_next_attempt, 'branch', v_branch)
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
  'Atomically claims the next queued task using the same strict FIFO order as the dispatcher and queue-head guard. Preserves one-active-attempt and retry backoff.';

-- ---------------------------------------------------------------------------
-- Atomic reservation with the FIFO head guard
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pierrot_dev_reserve_actions_dispatch(
  p_task_id UUID,
  p_correlation_id TEXT,
  p_max_attempts INTEGER DEFAULT 5,
  p_expected_requested_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_task public.pierrot_dev_prompts%ROWTYPE;
  v_attempts INTEGER;
  v_max INTEGER;
  v_head UUID;
BEGIN
  IF p_task_id IS NULL THEN
    RAISE EXCEPTION 'task id is required';
  END IF;

  -- Serialize against claims and every other dispatcher.
  PERFORM pg_advisory_xact_lock(7340219);

  SELECT p.* INTO v_task
    FROM public.pierrot_dev_prompts p
   WHERE p.id = p_task_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'TASK_NOT_FOUND');
  END IF;

  IF v_task.status <> 'queued' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'TASK_NOT_QUEUED',
      'task_status', v_task.status
    );
  END IF;

  IF v_task.actions_dispatch_requested_at IS NULL THEN
    IF p_expected_requested_at IS NOT NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'code', 'RESERVATION_MISSING');
    END IF;
  ELSE
    IF p_expected_requested_at IS NULL THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'ALREADY_REQUESTED',
        'requested_at', v_task.actions_dispatch_requested_at
      );
    END IF;
    IF v_task.actions_dispatch_requested_at IS DISTINCT FROM p_expected_requested_at THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'RESERVATION_CHANGED',
        'requested_at', v_task.actions_dispatch_requested_at
      );
    END IF;
  END IF;

  -- Dispatching while any attempt is active would only create a runner that
  -- cannot claim. The global single-active-attempt guarantee is preserved.
  IF EXISTS (
    SELECT 1 FROM public.pierrot_dev_attempts a
     WHERE a.status IN ('claimed', 'running')
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'ACTIVE_ATTEMPT');
  END IF;

  v_max := GREATEST(1, LEAST(COALESCE(p_max_attempts, 5), 20));
  v_attempts := COALESCE(v_task.actions_dispatch_attempts, 0);
  IF v_attempts >= v_max THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RETRY_EXHAUSTED',
      'attempts', v_attempts
    );
  END IF;

  -- A first dispatch may only take the FIFO head. This is the same predicate
  -- and order used by readQueuedTasksForDispatch(). Renewing an existing
  -- reservation is deliberately exempt: a task already in flight must not be
  -- invalidated by a later queue reorder or by its own marker.
  IF v_task.actions_dispatch_requested_at IS NULL THEN
    v_head := public.pierrot_dev_queue_head_id();
    IF v_head IS DISTINCT FROM v_task.id THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'NOT_QUEUE_HEAD',
        'head_task_id', v_head,
        'task_id', v_task.id,
        'queue_position', v_task.queue_position,
        'requested_at', v_task.actions_dispatch_requested_at
      );
    END IF;
  END IF;

  UPDATE public.pierrot_dev_prompts p
     SET actions_dispatch_requested_at = NOW(),
         actions_dispatch_status = 'requested',
         actions_dispatch_reason_code = NULL,
         actions_dispatch_reason = NULL,
         actions_dispatch_correlation_id = p_correlation_id,
         actions_dispatch_attempts = v_attempts + 1,
         actions_dispatch_last_attempt_at = NOW(),
         actions_dispatch_next_retry_at = NULL,
         actions_dispatch_updated_at = NOW(),
         assigned_executor = 'actions',
         updated_at = NOW()
   WHERE p.id = v_task.id
     AND p.status = 'queued'
  RETURNING p.* INTO v_task;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'task', to_jsonb(v_task),
    'attempts', v_attempts + 1,
    'correlation_id', p_correlation_id
  );
END $$;

REVOKE ALL ON FUNCTION public.pierrot_dev_reserve_actions_dispatch(UUID, TEXT, INTEGER, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pierrot_dev_reserve_actions_dispatch(UUID, TEXT, INTEGER, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.pierrot_dev_reserve_actions_dispatch(UUID, TEXT, INTEGER, TIMESTAMPTZ) IS
  'Atomically reserves (or renews after a safe retry) one queued task for repository_dispatch. A first reservation must be the strict FIFO head; active attempts and bounded retry exhaustion are still refused.';

-- ---------------------------------------------------------------------------
-- Manual verification (not executed automatically)
-- ---------------------------------------------------------------------------
--   SELECT public.pierrot_dev_queue_head_id();
--   SELECT public.pierrot_dev_queue_is_head('<task-uuid>');
--   SELECT pg_get_functiondef('public.pierrot_dev_queue_is_head(uuid)'::regprocedure);
--   SELECT pg_get_functiondef('public.pierrot_dev_reserve_actions_dispatch(uuid,text,integer,timestamptz)'::regprocedure);
-- Expected:
--   * a later high-priority task is NOT the head while an earlier
--     queue_position is still queued and eligible;
--   * null queue_position sorts last and equal timestamps fall back to
--     created_at then id;
--   * a first reservation for a non-head task returns code NOT_QUEUE_HEAD with
--     the real head_task_id and does not set actions_dispatch_requested_at;
--   * a renewal with p_expected_requested_at still succeeds for an in-flight
--     task even if the queue was reordered.
