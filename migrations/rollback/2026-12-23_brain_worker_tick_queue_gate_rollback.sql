-- Roll back 2026-12-23_brain_worker_tick_queue_gate.sql.
--
-- Restores the unconditional four-endpoint dispatcher from
-- 2026-12-14_pierrot_actions_dispatch_recovery.sql. Use only if the queue gate
-- causes missed work; it intentionally increases idle scheduler load.

CREATE OR REPLACE FUNCTION public.brain_worker_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault, pg_temp
AS $$
DECLARE
  v_base text;
  v_secret text;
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

  v_base := rtrim(v_base, '/');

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

  RETURN jsonb_build_object(
    'status', 'queued',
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
  'Scheduler tick: posts to the protected Brain, Graph, Media and Pierrot Dev dispatch endpoints. No-op without Vault secrets.';
