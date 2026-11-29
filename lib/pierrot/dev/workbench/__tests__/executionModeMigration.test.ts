/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_EXECUTION_MODE,
  GRANDFATHERED_LEGACY_TASK_IDS,
  INCREMENTAL_INTEGRATION_BRANCH,
} from '../executionMode';

const migration = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-12-20_pierrot_dev_execution_modes.sql'),
  'utf8'
);
const rollback = fs.readFileSync(
  path.join(
    process.cwd(),
    'migrations',
    'rollback',
    '2026-12-20_pierrot_dev_execution_modes_rollback.sql'
  ),
  'utf8'
);

function functionBody(name: string): string {
  const start = migration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = migration.indexOf('END $$;', start);
  expect(end).toBeGreaterThan(start);
  return migration.slice(start, end);
}

describe('execution mode migration', () => {
  it('is additive and uses a safe incremental default', () => {
    expect(migration).toContain(
      "ADD COLUMN IF NOT EXISTS execution_mode TEXT NOT NULL DEFAULT 'incremental'"
    );
    expect(DEFAULT_EXECUTION_MODE).toBe('incremental');
    expect(migration).toContain("CHECK (execution_mode IN ('legacy', 'incremental'))");
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS baseline_verification JSONB');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS integration_commit_sha TEXT');
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migration).not.toMatch(/\bDROP\s+COLUMN\b/i);
  });

  it('grandfathers only the running Temple redesign', () => {
    for (const taskId of GRANDFATHERED_LEGACY_TASK_IDS) {
      expect(migration).toContain(`id = '${taskId}'`);
    }
    expect(migration).toContain("SET execution_mode = 'legacy'");
    expect(migration).toContain("SET execution_mode = 'incremental'");
    // The text-only Temple task must not be on the legacy flow.
    const legacyBlock = migration.slice(
      migration.indexOf("SET execution_mode = 'legacy'") - 200,
      migration.indexOf("SET execution_mode = 'legacy'") + 200
    );
    expect(legacyBlock).not.toContain('6bf167ed-62d2-4732-9ae6-39ebe28e1dfd');
  });

  it('claim functions switch branch and base ref by execution mode', () => {
    for (const name of ['pierrot_dev_claim_next_task(', 'pierrot_dev_claim_task(']) {
      const body = functionBody(name);
      expect(body).toContain("COALESCE(v_task.execution_mode, 'incremental') = 'incremental'");
      expect(body).toContain(`v_branch := '${INCREMENTAL_INTEGRATION_BRANCH}'`);
      expect(body).toContain(`v_base_ref := '${INCREMENTAL_INTEGRATION_BRANCH}'`);
      expect(body).toContain('v_base_commit := NULL');
      expect(body).toContain("v_branch := 'pierrot/dev/' || v_task.id::text");
      expect(body).toContain('PERFORM pg_advisory_xact_lock(7340219)');
      expect(body).toContain("a.status IN ('claimed', 'running')");
    }
  });

  it('keeps the targeted claim routed to Actions only', () => {
    const body = functionBody('pierrot_dev_claim_task(');
    expect(body).toContain("(p.assigned_executor IS NULL OR p.assigned_executor = 'actions')");
  });

  it('serializes release with the same advisory lock as a claim', () => {
    const body = functionBody('pierrot_dev_release_begin()');
    expect(body).toContain('PERFORM pg_advisory_xact_lock(7340219)');
    expect(body).toContain("a.status IN ('claimed', 'running')");
    expect(body).toContain("p.status = 'in_progress'");
    expect(body).toContain("'RELEASE_ACTIVE_EXECUTION'");
    expect(body).toContain("'queue_paused', to_jsonb(TRUE)");
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.pierrot_dev_release_begin()');
  });

  it('provides a manual rollback that removes only the new metadata', () => {
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS execution_mode/i);
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS baseline_verification/i);
    expect(rollback).not.toMatch(/DELETE FROM/i);
    expect(rollback).not.toMatch(/DROP TABLE/i);
  });
});
