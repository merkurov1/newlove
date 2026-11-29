/**
 * Per-task execution mode for the Pierrot Dev pipeline.
 *
 * `legacy` keeps the original isolated-branch / pull-request / full-CI /
 * Vercel-Preview flow. `incremental` commits each successful task directly to
 * one persistent integration branch, records a baseline verification report and
 * never opens a pull request. Release is a separate, owner-triggered action.
 *
 * This module is deliberately free of server-only imports so both the server
 * and focused tests can use it. The SQL claim functions mirror the branch rules
 * below; `executionModeMigration.test.ts` keeps the two in sync.
 */

export const DEV_EXECUTION_MODES = ['legacy', 'incremental'] as const;
export type DevExecutionMode = (typeof DEV_EXECUTION_MODES)[number];

/** New tasks use the incremental flow unless explicitly grandfathered. */
export const DEFAULT_EXECUTION_MODE: DevExecutionMode = 'incremental';

/**
 * One persistent integration branch for every incremental task. Commits
 * accumulate here in queue order. The branch is never deployed directly:
 * `vercel.json` disables Git deployments for every branch except `main`.
 */
export const INCREMENTAL_INTEGRATION_BRANCH = 'pierrot/dev/integration';

/**
 * Grandfathered tasks that must keep the legacy isolated-branch flow. The
 * Temple redesign was already running when this pipeline landed; interrupting
 * or rebasing it would lose in-flight work.
 */
export const GRANDFATHERED_LEGACY_TASK_IDS = Object.freeze([
  'bb0af8a7-2930-4870-a7cf-cc7f6f855826',
]);

/**
 * The Temple text replacement task was explicitly moved to the new incremental
 * flow by the owner on 2026-11-29. It is listed for documentation and tests so
 * a future bulk "legacy" assignment cannot silently include it.
 */
export const EXPLICIT_INCREMENTAL_TASK_IDS = Object.freeze([
  '6bf167ed-62d2-4732-9ae6-39ebe28e1dfd',
]);

export function isDevExecutionMode(value: unknown): value is DevExecutionMode {
  return typeof value === 'string' && (DEV_EXECUTION_MODES as readonly string[]).includes(value);
}

/**
 * Normalise a stored/requested mode. An unknown value falls back to `legacy`
 * so a missing additive migration can never silently push a task onto the
 * shared integration branch.
 */
export function normalizeExecutionMode(
  value: unknown,
  fallback: DevExecutionMode = 'legacy'
): DevExecutionMode {
  return isDevExecutionMode(value) ? value : fallback;
}

export function executionModeForTask(
  taskId: string | null | undefined,
  stored: unknown
): DevExecutionMode {
  if (taskId && GRANDFATHERED_LEGACY_TASK_IDS.includes(taskId)) return 'legacy';
  return normalizeExecutionMode(stored, DEFAULT_EXECUTION_MODE);
}

export function isIncrementalMode(mode: unknown): boolean {
  return normalizeExecutionMode(mode) === 'incremental';
}

/** Branch the claim RPC and the worker must use for a task. */
export function executionBranchFor(mode: unknown, taskId: string, attemptNumber: number): string {
  if (isIncrementalMode(mode)) return INCREMENTAL_INTEGRATION_BRANCH;
  return `pierrot/dev/${taskId}/${attemptNumber}`;
}

export type BaselineCommand = {
  name?: unknown;
  status?: unknown;
  detail?: unknown;
};

export type BaselineVerification = {
  status: 'passed' | 'failed' | 'not_run';
  /** True only for incremental tasks whose baseline checks actually passed. */
  required: boolean;
  commands: Array<{ name: string; status: 'passed' | 'failed' | 'skipped'; detail: string }>;
  passed: string[];
  failed: string[];
  skipped: string[];
  reason: string;
  checkedAt: string;
};

const COMMAND_STATUSES = new Set(['passed', 'failed', 'skipped']);

/**
 * Evaluate the executor's self-reported baseline commands for the incremental
 * flow. The report is evidence, not proof, so the persisted status is explicit
 * about `not_run`; a failed command always blocks completion.
 */
export function evaluateBaselineVerification(
  commands: unknown,
  options: { required?: boolean; checkedAt?: string } = {}
): BaselineVerification {
  const required = options.required === true;
  const checkedAt = options.checkedAt || new Date().toISOString();
  const normalized: BaselineVerification['commands'] = [];
  if (Array.isArray(commands)) {
    for (const raw of commands.slice(0, 30)) {
      if (!raw || typeof raw !== 'object') continue;
      const command = raw as BaselineCommand;
      const name = typeof command.name === 'string' ? command.name.trim().slice(0, 240) : '';
      const status = typeof command.status === 'string' ? command.status.trim().toLowerCase() : '';
      if (!name || !COMMAND_STATUSES.has(status)) continue;
      normalized.push({
        name,
        status: status as 'passed' | 'failed' | 'skipped',
        detail: typeof command.detail === 'string' ? command.detail.slice(0, 1000) : '',
      });
    }
  }

  const passed = normalized.filter((command) => command.status === 'passed').map((c) => c.name);
  const failed = normalized.filter((command) => command.status === 'failed').map((c) => c.name);
  const skipped = normalized.filter((command) => command.status === 'skipped').map((c) => c.name);

  let status: BaselineVerification['status'];
  let reason: string;
  if (failed.length > 0) {
    status = 'failed';
    reason = `Baseline command(s) failed: ${failed.join(', ')}. The task is not marked complete.`;
  } else if (passed.length > 0) {
    status = 'passed';
    reason = `Baseline command(s) passed: ${passed.join(', ')}.`;
  } else {
    status = 'not_run';
    reason =
      skipped.length > 0
        ? `Only skipped baseline command(s) were reported: ${skipped.join(', ')}.`
        : 'No baseline command was reported.';
  }

  return { status, required, commands: normalized, passed, failed, skipped, reason, checkedAt };
}

/**
 * Incremental completion policy: at least one passing baseline command and no
 * failing command. This is intentionally local and cheap; the full suite and
 * production build belong to the explicit release workflow, not to each task.
 */
export function baselineBlocksCompletion(verification: BaselineVerification): boolean {
  if (verification.status === 'failed') return true;
  return verification.required && verification.status !== 'passed';
}
