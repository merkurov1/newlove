/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_EXECUTION_MODE,
  GRANDFATHERED_LEGACY_TASK_IDS,
  INCREMENTAL_INTEGRATION_BRANCH,
  baselineBlocksCompletion,
  evaluateBaselineVerification,
  executionBranchFor,
  executionModeForTask,
  normalizeExecutionMode,
} from '../executionMode';

const TEMPLE_REDESIGN = 'bb0af8a7-2930-4870-a7cf-cc7f6f855826';
const TEMPLE_TEXT = '6bf167ed-62d2-4732-9ae6-39ebe28e1dfd';
const TASK = '11111111-1111-4111-8111-111111111111';

describe('execution modes', () => {
  it('defaults new work to incremental but a missing value to legacy', () => {
    expect(DEFAULT_EXECUTION_MODE).toBe('incremental');
    expect(normalizeExecutionMode(undefined)).toBe('legacy');
    expect(normalizeExecutionMode('incremental')).toBe('incremental');
    expect(normalizeExecutionMode('legacy')).toBe('legacy');
    expect(normalizeExecutionMode('other')).toBe('legacy');
    expect(executionModeForTask(TASK, undefined)).toBe('incremental');
  });

  it('keeps the grandfathered Temple redesign on legacy', () => {
    expect(GRANDFATHERED_LEGACY_TASK_IDS).toContain(TEMPLE_REDESIGN);
    expect(executionModeForTask(TEMPLE_REDESIGN, 'incremental')).toBe('legacy');
    expect(executionModeForTask(TEMPLE_TEXT, 'incremental')).toBe('incremental');
  });

  it('uses one shared branch for incremental and the per-attempt branch for legacy', () => {
    expect(executionBranchFor('incremental', TASK, 2)).toBe(INCREMENTAL_INTEGRATION_BRANCH);
    expect(executionBranchFor('legacy', TASK, 2)).toBe(`pierrot/dev/${TASK}/2`);
  });
});

describe('baseline verification', () => {
  it('passes only when a command actually passed and none failed', () => {
    const passed = evaluateBaselineVerification(
      [
        { name: 'pnpm typecheck', status: 'passed', detail: 'exit 0' },
        { name: 'pnpm lint', status: 'skipped', detail: 'not needed' },
      ],
      { required: true }
    );
    expect(passed.status).toBe('passed');
    expect(passed.passed).toEqual(['pnpm typecheck']);
    expect(baselineBlocksCompletion(passed)).toBe(false);

    const failed = evaluateBaselineVerification(
      [
        { name: 'pnpm typecheck', status: 'passed' },
        { name: 'pnpm test --runInBand', status: 'failed', detail: 'exit 1' },
      ],
      { required: true }
    );
    expect(failed.status).toBe('failed');
    expect(failed.failed).toEqual(['pnpm test --runInBand']);
    expect(baselineBlocksCompletion(failed)).toBe(true);
  });

  it('blocks an incremental task with no passing command', () => {
    const missing = evaluateBaselineVerification([], { required: true });
    expect(missing.status).toBe('not_run');
    expect(baselineBlocksCompletion(missing)).toBe(true);
  });

  it('does not apply the incremental gate to legacy tasks', () => {
    const missing = evaluateBaselineVerification([], { required: false });
    expect(missing.status).toBe('not_run');
    expect(baselineBlocksCompletion(missing)).toBe(false);
  });

  it('ignores malformed and unbounded command reports', () => {
    const result = evaluateBaselineVerification(
      [
        null,
        { name: '', status: 'passed' },
        { name: 'ok', status: 'unknown' },
        ...Array.from({ length: 40 }, (_, index) => ({
          name: `command-${index}`,
          status: 'passed',
        })),
      ],
      { required: true }
    );
    expect(result.commands.length).toBeLessThanOrEqual(30);
    expect(result.commands.length).toBe(27);
    expect(result.status).toBe('passed');
  });
});
