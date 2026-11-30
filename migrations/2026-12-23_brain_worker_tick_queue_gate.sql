-- Restore the queue gate in public.brain_worker_tick().
--
-- Date: 2026-12-23 (logical version; confirm max(schema_migrations.version)
-- before applying and use a version strictly above it).
--
-- The 2026-11-13 stabilization made this tick post only to queues that
-- actually had work. The later 2026-12-01 and 2026-12-14 replacements dropped
-- that gate and post to four Vercel endpoints every five minutes even when all
-- queues are idle. During a database incident each invocation still performs
-- guard/telemetry/queue reads and can start a 240s worker, adding load to an
-- already saturated project.
--
-- This migration keeps the same four endpoints and the same payload shape, but
-- calls an endpoint only when its queue has work. It does not add, remove or
-- reschedule any pg_cron job. It does not change task rows or queue state.
--
-- The dispatch endpoint is also needed to promote approved `ready` tasks and
-- to reap an expired attempt, so those two cases are included in its gate.

CREATE OR REPLACE FUNCTION public.brain_worker_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault, pg_temp
AS $$
DECLARE
  v_base text;
  v_secret text;
  v_brain boolean;
  v_graph boolean;
  v_media boolean;
  v_dispatch boolean;
  v_brain_request bigint;
  v_graph_request bigint;
  v_media_request bigint;
  v_dispatch_request bigint;
BEGIN
  SELECT decrypted_secret INTO v_base
  FROM vault.decrypted_secrets
  WHERE name = 'brain_worker_base_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'brain_worker_cron_secret'
  LIMIT 1;

  IF v_base IS NULL OR v_base = '' OR v_secret IS NULL OR v_secret = '' THEN
    RETURN jsonb_build_object(
      'status', 'skipped',
      'reason', 'missing_vault_secrets',
      'required', jsonb_build_array('brain_worker_base_url', 'brain_worker_cron_secret')
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.brain_ingestion_jobs
    WHERE status IN ('queued', 'processing')
  ) INTO v_brain;

  SELECT EXISTS (
    SELECT 1
    FROM public.brain_graph_jobs
    WHERE status IN ('queued', 'processing')
  ) INTO v_graph;

  SELECT EXISTS (
    SELECT 1
    FROM public.media_analysis_runs
    WHERE status IN ('pending', 'processing')
  ) INTO v_media;

  SELECT EXISTS (
    SELECT 1
    FROM public.pierrot_dev_prompts
    WHERE status IN ('queued', 'ready')
  ) OR EXISTS (
    SELECT 1
    FROM public.pierrot_dev_attempts
    WHERE status IN ('claimed', 'running')
      AND lease_expires_at < now()
  ) INTO v_dispatch;

  IF NOT (v_brain OR v_graph OR v_media OR v_dispatch) THEN
    RETURN jsonb_build_object(
      'status', 'idle',
      'brain', false,
      'graph', false,
      'media', false,
      'dispatch', false,
      'message', 'no queued work; no HTTP requests sent'
    );
  END IF;

  v_base := rtrim(v_base, '/');

  IF v_brain THEN
    v_brain_request := net.http_post(
      v_base || '/api/cron/brain-worker',
      '{}'::jsonb,
      '{}'::jsonb,
      jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      5000
    );
  END IF;

  IF v_graph THEN
    v_graph_request := net.http_post(
      v_base || '/api/cron/graph-worker',
      '{}'::jsonb,
      '{}'::jsonb,
      jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      5000
    );
  END IF;

  IF v_media THEN
    v_media_request := net.http_post(
      v_base || '/api/cron/media-analysis-worker',
      '{}'::jsonb,
      '{}'::jsonb,
      jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      5000
    );
  END IF;

  IF v_dispatch THEN
    v_dispatch_request := net.http_post(
      v_base || '/api/cron/pierrot-dev-dispatch',
      '{}'::jsonb,
      '{}'::jsonb,
      jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      5000
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'queued',
    'brain', v_brain,
    'graph', v_graph,
    'media', v_media,
    'dispatch', v_dispatch,
    'brain_request_id', v_brain_request,
    'graph_request_id', v_graph_request,
    'media_request_id', v_media_request,
    'dispatch_request_id', v_dispatch_request
  );
END;
$$;

REVOKE ALL ON FUNCTION public.brain_worker_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_worker_tick() TO service_role;

COMMENT ON FUNCTION public.brain_worker_tick() IS
  'Scheduler tick: posts only to Brain, Graph, Media and Pierrot Dev dispatch endpoints that have queued work. No-op without Vault secrets. Does not change any cron schedule.';
