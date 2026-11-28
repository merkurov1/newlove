import { assertServerOnly } from '@/lib/serverOnly';
import { dispatchNextQueuedTask, type ActionsDispatchResult } from './actions';
import { appendEvent } from './store';

assertServerOnly('lib/pierrot/dev/workbench/dispatchTrigger');

/**
 * Upper bound for the request-scoped queue progression trigger.
 *
 * A completion callback must never hold the worker response open for the whole
 * GitHub retry budget. The dispatcher already persists its own reservation and
 * outcome, so if this budget expires the autonomous watchdog (`cron`) is able
 * to reconcile the queue safely. The timeout only stops *waiting*; it never
 * forces a second reservation.
 */
export const NEXT_DISPATCH_TRIGGER_TIMEOUT_MS = 20_000;

export type NextDispatchTrigger = {
  source: string;
  /** The trigger completed inside its budget (success or classified no-op). */
  triggered: boolean;
  dispatched: boolean;
  code: string;
  reason: string;
  taskId: string | null;
  retryAt: string | null;
  correlationId: string | null;
  durationMs: number;
  timedOut: boolean;
};

type TriggerContext = {
  source: string;
  taskId?: string | null;
  attemptId?: string | null;
  workerId?: string | null;
  timeoutMs?: number;
};

function eventContext(input: TriggerContext) {
  return {
    taskId: input.taskId || null,
    attemptId: input.attemptId || null,
    workerId: input.workerId || null,
  };
}

function safeCode(error: unknown, timedOut: boolean): string {
  if (timedOut) return 'DISPATCH_TRIGGER_TIMEOUT';
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code.slice(0, 120);
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string' && name && name !== 'Error') return name.slice(0, 120);
  }
  return 'DISPATCH_TRIGGER_FAILED';
}

function safeReason(error: unknown, timedOut: boolean, timeoutMs: number): string {
  if (timedOut) {
    return `The next-task dispatch did not answer within ${timeoutMs}ms. The durable reservation and watchdog will reconcile it.`;
  }
  if (error instanceof Error && error.message) return error.message.slice(0, 800);
  return 'The next-task dispatch failed before returning a classified outcome.';
}

function sanitizePayload(value: ActionsDispatchResult): Record<string, unknown> {
  return {
    dispatched: value.dispatched,
    taskId: value.taskId,
    repository: value.repository,
    code: value.code,
    reason: value.reason,
    requestedAt: value.requestedAt,
    state: value.state || null,
    retryAt: value.retryAt || null,
    correlationId: value.correlationId || null,
    attempts: value.attempts ?? null,
    promoted: value.promoted ?? 0,
  };
}

async function raceWithTimeout(
  operation: Promise<ActionsDispatchResult>,
  timeoutMs: number
): Promise<
  | { kind: 'value'; value: ActionsDispatchResult }
  | { kind: 'error'; error: unknown }
  | { kind: 'timeout' }
> {
  // Convert rejection into a settled value so a late completion can never
  // produce an unhandled rejection after the timeout wins the race.
  const settled = operation.then(
    (value) => ({ kind: 'value' as const, value }),
    (error) => ({ kind: 'error' as const, error })
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<{ kind: 'timeout' }>((resolve) => {
    timer = setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs);
  });
  try {
    return await Promise.race([settled, expired]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Trigger the next queue progression before the worker API responds.
 *
 * This replaces the previous fire-and-forget `after(...).catch(() => {})`:
 *
 *   * the caller awaits the classified outcome (bounded by a request budget);
 *   * every outcome is appended to the durable event log, including a clean
 *     no-op (`NO_QUEUED_WORK`, `QUEUE_PAUSED`) and an unclassified failure;
 *   * a failed or timed-out trigger never fails the completion response — the
 *     attempt has already been recorded and the watchdog retries the queue;
 *   * duplicate/concurrent callbacks remain safe because the dispatcher uses
 *     the atomic reservation RPC as its final duplicate-launch guard.
 */
export async function triggerNextTaskDispatch(input: TriggerContext): Promise<NextDispatchTrigger> {
  const started = Date.now();
  const timeoutMs =
    typeof input.timeoutMs === 'number' && Number.isFinite(input.timeoutMs)
      ? Math.max(100, Math.trunc(input.timeoutMs))
      : NEXT_DISPATCH_TRIGGER_TIMEOUT_MS;

  let outcome: Awaited<ReturnType<typeof raceWithTimeout>>;
  try {
    outcome = await raceWithTimeout(dispatchNextQueuedTask({ source: input.source }), timeoutMs);
  } catch (error) {
    outcome = { kind: 'error', error };
  }
  const durationMs = Date.now() - started;

  if (outcome.kind === 'value') {
    const result = outcome.value;
    const level = result.dispatched
      ? 'info'
      : result.code === 'QUEUE_PAUSED' || result.code === 'ACTIVE_ATTEMPT'
        ? 'info'
        : 'warn';
    await appendEvent({
      ...eventContext(input),
      type: result.dispatched ? 'task.dispatch_triggered' : 'task.dispatch_not_triggered',
      level,
      message: result.dispatched
        ? `Dispatched next queued task ${result.taskId || 'unknown'} after ${input.source}.`
        : `No next task dispatched after ${input.source}: ${result.code}. ${result.reason}`,
      payload: {
        source: input.source,
        ...sanitizePayload(result),
        durationMs,
        timedOut: false,
      },
      dedupeKey: `dispatch-trigger:${input.source}:${input.attemptId || input.taskId || 'none'}:${result.code}`,
    }).catch(() => {});

    return {
      source: input.source,
      triggered: true,
      dispatched: result.dispatched,
      code: result.code,
      reason: result.reason,
      taskId: result.taskId,
      retryAt: result.retryAt || null,
      correlationId: result.correlationId || null,
      durationMs,
      timedOut: false,
    };
  }

  const timedOut = outcome.kind === 'timeout';
  const error = outcome.kind === 'error' ? outcome.error : null;
  const code = safeCode(error, timedOut);
  const reason = safeReason(error, timedOut, timeoutMs);

  // This is the layer that used to be invisible. It is recorded as an error
  // even though the enclosing completion response stays successful.
  await appendEvent({
    ...eventContext(input),
    type: 'task.dispatch_trigger_failed',
    level: 'error',
    message: `Next-task dispatch after ${input.source} failed (${code}). ${reason}`,
    payload: {
      source: input.source,
      code,
      reason,
      durationMs,
      timedOut,
      timeoutMs,
      note: 'The worker completion was recorded. A bounded watchdog pass will retry the queue.',
    },
    dedupeKey: `dispatch-trigger-failed:${input.source}:${input.attemptId || input.taskId || 'none'}:${code}`,
  }).catch(() => {});

  // Never include credentials, request bodies or raw network payloads.
  console.error('[Pierrot Dev dispatch trigger]', {
    source: input.source,
    code,
    timedOut,
    durationMs,
  });

  return {
    source: input.source,
    triggered: false,
    dispatched: false,
    code,
    reason,
    taskId: null,
    retryAt: null,
    correlationId: null,
    durationMs,
    timedOut,
  };
}
