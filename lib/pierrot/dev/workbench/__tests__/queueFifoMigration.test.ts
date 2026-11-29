/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { QUEUE_FIFO_ORDER } from '../queueOrder';

const migration = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-12-18_pierrot_dev_queue_fifo_alignment.sql'),
  'utf8'
);

function functionBody(name: string): string {
  const start = migration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = migration.indexOf('$$;', start);
  expect(end).toBeGreaterThan(start);
  return migration.slice(start, end);
}

describe('queue FIFO alignment migration', () => {
  it('is additive and does not rewrite or renumber existing tasks', () => {
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migration).not.toMatch(/\bDROP\s+COLUMN\b/i);
    // No bulk renumbering or priority masking. The reservation's own UPDATE of
    // one locked task is expected and is not a data migration.
    expect(migration).not.toMatch(/\bSET\s+queue_position\s*=/i);
    expect(migration).not.toMatch(/\bSET\s+priority\s*=/i);
    expect(migration).not.toMatch(/cron\.schedule\s*\(/i);
  });

  it('defines one FIFO head order matching the dispatcher', () => {
    const body = functionBody('pierrot_dev_queue_head_id()');

    expect(body).toContain("p.status = 'queued'");
    expect(body).toContain('p.blocked_reason IS NULL');
    expect(body).toContain("p.assigned_executor IS DISTINCT FROM 'codespace'");
    expect(body).toContain('(p.retry_after_at IS NULL OR p.retry_after_at <= NOW())');
    expect(body).toContain('p.actions_dispatch_requested_at IS NULL');
    expect(body).not.toMatch(/\bpriority\b/i);

    // The same key order as queueOrder.ts / readQueuedTasksForDispatch().
    expect(body).toContain('ORDER BY p.queue_position ASC NULLS LAST');
    expect(body).toContain('p.queued_at ASC NULLS FIRST');
    expect(body).toContain('p.created_at ASC NULLS LAST');
    expect(body).toContain('p.id ASC');
    expect(QUEUE_FIFO_ORDER.map((entry) => entry.column)).toEqual([
      'queue_position',
      'queued_at',
      'created_at',
      'id',
    ]);
  });

  it('exposes pierrot_dev_queue_is_head(uuid) backed by the head predicate', () => {
    const body = functionBody('pierrot_dev_queue_is_head(p_task_id UUID)');
    expect(body).toContain('public.pierrot_dev_queue_head_id()');
    expect(body).toContain('p_task_id');
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.pierrot_dev_queue_is_head(UUID) TO service_role'
    );
  });

  it('uses the same FIFO order for the generic next-queued claim', () => {
    const body = functionBody('pierrot_dev_claim_next_task(');

    expect(body).toContain('PERFORM pg_advisory_xact_lock(7340219)');
    expect(body).toContain('FOR UPDATE SKIP LOCKED');
    expect(body).toContain("a.status IN ('claimed', 'running')");
    expect(body).toContain('(p.retry_after_at IS NULL OR p.retry_after_at <= NOW())');
    expect(body).toContain('retry_after_at = NULL');
    expect(body).not.toMatch(/\bp\.priority\b/i);
    expect(body).toContain('ORDER BY p.queue_position ASC NULLS LAST');
    expect(body).toContain('p.queued_at ASC NULLS FIRST');
    expect(body).toContain('p.created_at ASC NULLS LAST');
    expect(body).toContain('p.id ASC');
  });

  it('refuses a first reservation that is not the FIFO head without touching its marker', () => {
    const body = functionBody('pierrot_dev_reserve_actions_dispatch(\n  p_task_id UUID,');

    expect(body).toContain('PERFORM pg_advisory_xact_lock(7340219)');
    expect(body).toContain('FOR UPDATE');
    expect(body).toContain("a.status IN ('claimed', 'running')");
    expect(body).toContain('RETRY_EXHAUSTED');
    expect(body).toContain('p_expected_requested_at');
    expect(body).toContain('ALREADY_REQUESTED');
    expect(body).toContain('RESERVATION_CHANGED');
    expect(body).toContain('v_head := public.pierrot_dev_queue_head_id()');
    expect(body).toContain("'code', 'NOT_QUEUE_HEAD'");
    expect(body).toContain("'head_task_id', v_head");
    expect(body).toContain("'requested_at', v_task.actions_dispatch_requested_at");

    // The marker checks run before the head check, and the head check applies
    // only to a first request. A renewal of an in-flight reservation is exempt.
    expect(body.indexOf('ALREADY_REQUESTED')).toBeLessThan(body.indexOf('NOT_QUEUE_HEAD'));
    expect(body).toMatch(
      /IF v_task\.actions_dispatch_requested_at IS NULL THEN\n\s+v_head := public\.pierrot_dev_queue_head_id\(\);/
    );
  });

  it('keeps the reservation service-role-only with the advisory lock intact', () => {
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.pierrot_dev_reserve_actions_dispatch(UUID, TEXT, INTEGER, TIMESTAMPTZ)'
    );
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.pierrot_dev_reserve_actions_dispatch(UUID, TEXT, INTEGER, TIMESTAMPTZ)'
    );
    expect(migration).not.toMatch(/SECURITY DEFINER/i);
  });
});
