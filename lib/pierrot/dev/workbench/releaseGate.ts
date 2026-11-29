import { assertServerOnly } from '@/lib/serverOnly';
import { getBranchHead, getCommitRange } from './github';
import {
  beginReleaseGateRpc,
  deleteSetting,
  getActiveAttempt,
  getQueueSnapshot,
  getSetting,
  isExecutionModeSchemaReady,
  isQueuePaused,
  setSetting,
  tryClaimSetting,
} from './store';
import { INCREMENTAL_INTEGRATION_BRANCH } from './executionMode';

assertServerOnly('lib/pierrot/dev/workbench/releaseGate');

export const RELEASE_GATE_SETTING = 'release:gate';
export const RELEASE_LOCK_SETTING = 'release:lock';
export const RELEASE_GATE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type DevReleaseGatePhase = 'idle' | 'running' | 'promoted' | 'failed';

export type DevReleaseGateState = {
  id: string;
  phase: DevReleaseGatePhase;
  source: string;
  stage: 'preflight' | 'verify' | 'build' | 'promote' | 'verify-production' | 'done' | 'failed';
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  integrationBranch: string;
  integrationHead: string | null;
  mainHead: string | null;
  targetSha: string | null;
  promotedSha: string | null;
  previousQueuePaused: boolean;
  queuePausedByRelease: boolean;
  commitRange: {
    from: string | null;
    to: string | null;
    aheadBy: number | null;
    behindBy: number | null;
  } | null;
  runUrl: string | null;
  runner: string | null;
  reason: string | null;
  failureStage: string | null;
  recoveryPath: string | null;
};

export type DevReleaseGateStatus = {
  state: DevReleaseGateState | null;
  integrationBranch: string;
  integrationHead: string | null;
  mainHead: string | null;
  queuePaused: boolean;
  activeAttempt: boolean;
  activeTasks: number;
  canRelease: boolean;
  blockers: string[];
};

export class ReleaseGateError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 409) {
    super(message);
    this.name = 'ReleaseGateError';
    this.code = code;
    this.status = status;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function readState(value: unknown): DevReleaseGateState | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<DevReleaseGateState>;
  if (typeof record.id !== 'string' || typeof record.phase !== 'string') return null;
  return record as DevReleaseGateState;
}

export async function getReleaseGateState(): Promise<DevReleaseGateState | null> {
  return readState(await getSetting<unknown>(RELEASE_GATE_SETTING, null));
}

async function saveState(state: DevReleaseGateState): Promise<void> {
  state.updatedAt = nowIso();
  await setSetting(RELEASE_GATE_SETTING, state);
}

async function releaseLock(id: string): Promise<void> {
  const lock = await getSetting<Record<string, unknown> | null>(RELEASE_LOCK_SETTING, null);
  if (lock && lock.id === id) await deleteSetting(RELEASE_LOCK_SETTING).catch(() => {});
}

async function acquireLock(id: string): Promise<void> {
  const acquired = await tryClaimSetting(RELEASE_LOCK_SETTING, { id, at: nowIso() });
  if (acquired) return;
  const lock = await getSetting<Record<string, unknown> | null>(RELEASE_LOCK_SETTING, null);
  const at = typeof lock?.at === 'string' ? Date.parse(lock.at) : Number.NaN;
  if (!Number.isFinite(at) || Date.now() - at > RELEASE_GATE_MAX_AGE_MS) {
    await deleteSetting(RELEASE_LOCK_SETTING).catch(() => {});
    if (await tryClaimSetting(RELEASE_LOCK_SETTING, { id, at: nowIso() })) return;
  }
  throw new ReleaseGateError(
    'RELEASE_IN_PROGRESS',
    'Another release is already running. Wait for it to finish or inspect release:gate before retrying.',
    409
  );
}

/**
 * Read-only release readiness. It never mutates the queue.
 */
export async function getReleaseGateStatus(
  repository: 'newlove' | 'pierrot' = 'newlove'
): Promise<DevReleaseGateStatus> {
  const [state, queue, active, paused] = await Promise.all([
    getReleaseGateState(),
    getQueueSnapshot(),
    getActiveAttempt().catch(() => null),
    isQueuePaused(),
  ]);
  const schemaReady = await isExecutionModeSchemaReady().catch(() => false);
  const [integrationHead, mainHead] = await Promise.all([
    getBranchHead(repository, INCREMENTAL_INTEGRATION_BRANCH).catch(() => null),
    getBranchHead(repository, 'main').catch(() => null),
  ]);
  const blockers: string[] = [];
  if (!schemaReady) {
    blockers.push(
      'The additive execution-mode migration is not applied; the release gate is unavailable.'
    );
  }
  if (!integrationHead) blockers.push(`No ${INCREMENTAL_INTEGRATION_BRANCH} head is readable.`);
  if (!mainHead) blockers.push('No main head is readable.');
  if (active) blockers.push(`An execution attempt is active (${active.id}).`);
  if (queue.activeTasks > 0) blockers.push(`${queue.activeTasks} task(s) are in progress.`);
  if (state?.phase === 'running') blockers.push('A release is already running.');
  return {
    state,
    integrationBranch: INCREMENTAL_INTEGRATION_BRANCH,
    integrationHead,
    mainHead,
    queuePaused: paused,
    activeAttempt: Boolean(active),
    activeTasks: queue.activeTasks,
    canRelease: blockers.length === 0,
    blockers,
  };
}

/**
 * Begin one owner-triggered release.
 *
 * This is the serialization point: it acquires a durable lock, refuses while
 * any task is actively editing the shared branch, pauses the queue and records
 * the exact integration/main commits a later promote step must still observe.
 */
export async function beginRelease(input: {
  source: string;
  runUrl?: string | null;
  runner?: string | null;
  repository?: 'newlove' | 'pierrot';
}): Promise<DevReleaseGateState> {
  const id = `release:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
  await acquireLock(id);
  let pausedForRelease = false;
  try {
    const previous = await getReleaseGateState();
    if (previous?.phase === 'running') {
      const age = Date.now() - Date.parse(previous.updatedAt || previous.startedAt || '');
      if (!Number.isFinite(age) || age < RELEASE_GATE_MAX_AGE_MS) {
        throw new ReleaseGateError(
          'RELEASE_IN_PROGRESS',
          `Release ${previous.id} is still marked running (${previous.stage}). Inspect it before starting another.`,
          409
        );
      }
    }

    const queue = await getQueueSnapshot();
    const active = await getActiveAttempt();
    if (active || queue.active > 0 || queue.activeTasks > 0) {
      throw new ReleaseGateError(
        'RELEASE_ACTIVE_EXECUTION',
        `Refusing to release while execution is active: ${queue.activeTasks} task(s) in progress, ${queue.active} active attempt(s). Wait for the current task to finish.`,
        409
      );
    }

    const repository = input.repository || 'newlove';
    const integrationHead = await getBranchHead(repository, INCREMENTAL_INTEGRATION_BRANCH);
    const mainHead = await getBranchHead(repository, 'main');
    if (!integrationHead) {
      throw new ReleaseGateError(
        'INTEGRATION_BRANCH_MISSING',
        `Cannot release: ${INCREMENTAL_INTEGRATION_BRANCH} has no readable head.`,
        409
      );
    }
    if (!mainHead) {
      throw new ReleaseGateError(
        'MAIN_BRANCH_MISSING',
        'Cannot release: the main branch has no readable head.',
        409
      );
    }
    if (integrationHead.toLowerCase() === mainHead.toLowerCase()) {
      throw new ReleaseGateError(
        'RELEASE_NOTHING_TO_RELEASE',
        `Nothing to release: ${INCREMENTAL_INTEGRATION_BRANCH} already equals main at ${integrationHead.slice(
          0,
          7
        )}. No duplicate deployment was requested.`,
        409
      );
    }

    // The SQL gate takes the same advisory lock as a claim. Without it (older
    // schema/test double) the best-effort check below is still explicit.
    const atomicGate =
      typeof beginReleaseGateRpc === 'function' ? await beginReleaseGateRpc() : null;
    let previousQueuePaused: boolean;
    if (atomicGate) {
      if (!atomicGate.ok) {
        throw new ReleaseGateError(
          atomicGate.code,
          `${atomicGate.reason} Active attempts: ${atomicGate.activeAttemptId || 'none'}; in-progress tasks: ${atomicGate.inProgressTasks}.`,
          409
        );
      }
      previousQueuePaused = atomicGate.previousPaused;
      pausedForRelease = !atomicGate.previousPaused;
    } else {
      const activeNow = await getActiveAttempt();
      if (activeNow) {
        throw new ReleaseGateError(
          'RELEASE_ACTIVE_EXECUTION',
          `Refusing to release: attempt ${activeNow.id} became active during preflight.`,
          409
        );
      }
      previousQueuePaused = await isQueuePaused();
      await setSetting('queue_paused', true);
      pausedForRelease = !previousQueuePaused;
    }

    const range = await getCommitRange(repository, mainHead, integrationHead).catch(() => null);

    const state: DevReleaseGateState = {
      id,
      phase: 'running',
      source: input.source,
      stage: 'preflight',
      startedAt: nowIso(),
      updatedAt: nowIso(),
      completedAt: null,
      integrationBranch: INCREMENTAL_INTEGRATION_BRANCH,
      integrationHead,
      mainHead,
      targetSha: integrationHead,
      promotedSha: null,
      previousQueuePaused,
      queuePausedByRelease: !previousQueuePaused,
      commitRange: range
        ? {
            from: mainHead,
            to: integrationHead,
            aheadBy: range.aheadBy,
            behindBy: range.behindBy,
          }
        : { from: mainHead, to: integrationHead, aheadBy: null, behindBy: null },
      runUrl: input.runUrl || null,
      runner: input.runner || null,
      reason: null,
      failureStage: null,
      recoveryPath: null,
    };
    await saveState(state);
    return state;
  } catch (error) {
    if (pausedForRelease) {
      await setSetting('queue_paused', false).catch(() => {});
    }
    await releaseLock(id);
    throw error;
  }
}

/**
 * Re-check the target immediately before promoting. A task cannot start while
 * the queue is paused, and an active attempt is an explicit refusal, so a
 * changed head means someone/something else touched the branch.
 */
export async function verifyReleaseTarget(input: {
  id: string;
  expectedSha: string;
  repository?: 'newlove' | 'pierrot';
}): Promise<DevReleaseGateState> {
  const state = await getReleaseGateState();
  if (!state || state.id !== input.id || state.phase !== 'running') {
    throw new ReleaseGateError(
      'RELEASE_NOT_RUNNING',
      'The release gate is not in a running state for this release id.',
      409
    );
  }
  const [active, head] = await Promise.all([
    getActiveAttempt(),
    getBranchHead(input.repository || 'newlove', INCREMENTAL_INTEGRATION_BRANCH),
  ]);
  if (active) {
    await failRelease({
      id: input.id,
      stage: 'promote',
      reason: `An attempt became active (${active.id}); promotion was refused.`,
      code: 'RELEASE_ACTIVE_EXECUTION',
    });
    throw new ReleaseGateError(
      'RELEASE_ACTIVE_EXECUTION',
      'An execution attempt became active; the release was stopped before promotion.',
      409
    );
  }
  if (!head || head.toLowerCase() !== input.expectedSha.toLowerCase()) {
    const reason = `Integration head changed from ${input.expectedSha} to ${
      head || 'unknown'
    }; promotion was refused. The release context is stale.`;
    await failRelease({
      id: input.id,
      stage: 'promote',
      reason,
      code: 'INTEGRATION_HEAD_MOVED',
    });
    throw new ReleaseGateError('INTEGRATION_HEAD_MOVED', reason, 409);
  }
  state.stage = 'promote';
  await saveState(state);
  return state;
}

export async function completeRelease(input: {
  id: string;
  promotedSha: string;
  mainHead?: string | null;
  repository?: 'newlove' | 'pierrot';
}): Promise<DevReleaseGateState> {
  const state = await getReleaseGateState();
  if (!state || state.id !== input.id) {
    throw new ReleaseGateError('RELEASE_NOT_RUNNING', 'Unknown release id.', 409);
  }
  if (state.phase === 'promoted') {
    if (state.promotedSha?.toLowerCase() === input.promotedSha.toLowerCase()) return state;
    throw new ReleaseGateError(
      'RELEASE_ALREADY_PROMOTED',
      `Release ${state.id} already promoted ${state.promotedSha}; it cannot be promoted again.`,
      409
    );
  }
  if (state.phase !== 'running') {
    throw new ReleaseGateError('RELEASE_NOT_RUNNING', `Release is ${state.phase}.`, 409);
  }
  const mainHead =
    input.mainHead ||
    (await getBranchHead(input.repository || 'newlove', 'main').catch(() => null));
  if (mainHead && mainHead.toLowerCase() !== input.promotedSha.toLowerCase()) {
    throw new ReleaseGateError(
      'RELEASE_PROMOTION_UNVERIFIED',
      `Main is ${mainHead}, not the promoted ${input.promotedSha}. The release is not marked complete.`,
      409
    );
  }
  state.phase = 'promoted';
  state.stage = 'done';
  state.promotedSha = input.promotedSha;
  state.mainHead = mainHead || state.mainHead;
  state.completedAt = nowIso();
  state.reason = null;
  if (state.queuePausedByRelease && !state.previousQueuePaused) {
    // Resume normal task accumulation. The promoted branch is now main; later
    // task commits stay on the integration branch until the next release.
    await setSetting('queue_paused', false).catch(() => {});
  }
  await saveState(state);
  await releaseLock(state.id);
  return state;
}

export async function failRelease(input: {
  id: string;
  stage: DevReleaseGateState['stage'];
  reason: string;
  code?: string;
  runUrl?: string | null;
}): Promise<DevReleaseGateState | null> {
  const state = await getReleaseGateState();
  if (!state || state.id !== input.id) return null;
  if (state.phase === 'promoted') return state;
  state.phase = 'failed';
  state.stage = 'failed';
  state.failureStage = input.stage;
  state.reason = input.reason.slice(0, 4000);
  state.completedAt = nowIso();
  state.runUrl = input.runUrl || state.runUrl;
  state.recoveryPath =
    state.commitRange?.from && state.commitRange?.to
      ? `Inspect commits ${state.commitRange.from.slice(0, 7)}..${state.commitRange.to.slice(
          0,
          7
        )}; fix the failing ${input.stage} stage and re-run the release workflow. The integration branch was not promoted.`
      : `Fix the failing ${input.stage} stage and re-run the release workflow. The integration branch was not promoted.`;
  if (state.queuePausedByRelease && !state.previousQueuePaused) {
    await setSetting('queue_paused', false).catch(() => {});
  }
  await saveState(state);
  await releaseLock(state.id);
  return state;
}

/** Owner action: resume execution after a finished release/failure. */
export async function resumeQueueAfterRelease(): Promise<void> {
  await setSetting('queue_paused', false);
}
