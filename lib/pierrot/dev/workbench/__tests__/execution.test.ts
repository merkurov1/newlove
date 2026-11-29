/** @jest-environment node */

jest.mock('../store', () => ({
  appendEvent: jest.fn(),
  claimNextTask: jest.fn(),
  claimTask: jest.fn(),
  clearTaskActionsDispatch: jest.fn(async () => undefined),
  clearWorkerAttempt: jest.fn(),
  expectedBranch: jest.fn(),
  getActiveAttempt: jest.fn(),
  getAttempt: jest.fn(),
  getBatchIdForTask: jest.fn(async () => null),
  getQueueSnapshot: jest.fn(),
  getSetting: jest.fn(async () => ({})),
  getTaskExecutionMaterial: jest.fn(),
  getTaskRow: jest.fn(),
  getTaskRowUnscoped: jest.fn(),
  getWorker: jest.fn(),
  isExecutionRetrySchemaReady: jest.fn(async () => true),
  isExecutionModeSchemaReady: jest.fn(async () => true),
  isUuid: jest.fn(),
  leaseExpiryIso: jest.fn(),
  listAttempts: jest.fn(),
  maybeCompleteBatch: jest.fn(),
  nextQueuePosition: jest.fn(),
  patchAttempt: jest.fn(),
  patchTask: jest.fn(),
  reapExpiredAttempts: jest.fn(),
  recordTaskCostEstimate: jest.fn(async () => ({
    total: { minUsd: null, expectedUsd: null, maxUsd: null },
    confidence: 'low',
  })),
  setQueueOptOut: jest.fn(),
  settleBatchForTask: jest.fn(),
  touchWorkerHeartbeat: jest.fn(),
  transitionTask: jest.fn(),
}));

jest.mock('../../tasks', () => ({
  attachDevTaskResult: jest.fn(),
  validateDevTaskCompletion: jest.fn(),
}));

jest.mock('../../repositories', () => ({
  resolveDevRepository: jest.fn(() => ({ defaultBranch: 'main' })),
}));

jest.mock('../prompt', () => ({ buildExecutionPrompt: jest.fn() }));
jest.mock('../evidence', () => ({ collectAttemptEvidence: jest.fn() }));
jest.mock('../notifications', () => ({
  notifyDevOwner: jest.fn(async () => true),
}));
jest.mock('../github', () => ({
  createPullRequestForAttempt: jest.fn(),
  findPullRequestForBranch: jest.fn(),
  getBranchHead: jest.fn(),
  getPullRequestStatus: jest.fn(),
  getVercelDeploymentStatus: jest.fn(),
  mergeBranchInto: jest.fn(),
  mergeVerifiedPullRequest: jest.fn(),
}));

import * as store from '../store';
import * as github from '../github';
import * as notifications from '../notifications';
import {
  approveTask,
  attemptExecutor,
  claimTaskForWorker,
  completeAttempt,
  describeClaimUnavailable,
  enqueueTask,
  failAttempt,
  progressAttempt,
  releaseAttempt,
  retryTask,
  startAttempt,
} from '../execution';
import { buildAttemptCost } from '../costs';

const attempt = {
  id: 'aaaaaaaa-1111-4111-8111-111111111111',
  taskId: '11111111-1111-4111-8111-111111111111',
  attemptNumber: 1,
  workerId: 'codespace:test',
  status: 'running',
};

const task = {
  id: attempt.taskId,
  status: 'in_progress',
  title: 'Queue safety',
  objective: 'Keep incomplete tasks out of the execution queue',
  acceptanceCriteria: ['Incomplete tasks cannot be queued'],
};

function asMock(value: unknown): jest.Mock {
  return value as jest.Mock;
}

describe('execution progress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getAttempt).mockResolvedValue(attempt);
    asMock(store.patchAttempt).mockResolvedValue({ ...attempt, status: 'running' });
    asMock(store.leaseExpiryIso).mockReturnValue('2026-01-01T00:30:00.000Z');
    asMock(store.touchWorkerHeartbeat).mockResolvedValue(undefined);
    asMock(store.appendEvent).mockResolvedValue(undefined);
  });

  it('renews the attempt lease and the worker liveness timestamp', async () => {
    await progressAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      stage: 'opencode_running',
    });

    expect(store.patchAttempt).toHaveBeenCalledWith(
      attempt.id,
      expect.objectContaining({
        progress_stage: 'opencode_running',
        heartbeat_at: expect.any(String),
        lease_expires_at: expect.any(String),
      }),
      ['claimed', 'running']
    );
    // The worker main loop is blocked during a long OpenCode call; progress is
    // the only signal that keeps its heartbeat fresh.
    expect(store.touchWorkerHeartbeat).toHaveBeenCalledWith(attempt.workerId);
  });
});

describe('lease release', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getAttempt).mockResolvedValue(attempt);
    asMock(store.patchAttempt).mockResolvedValue({ ...attempt, status: 'timed_out' });
    asMock(store.getTaskRowUnscoped).mockResolvedValue(task);
    asMock(store.nextQueuePosition).mockResolvedValue(7);
    asMock(store.patchTask).mockResolvedValue({ ...task, status: 'queued' });
    asMock(store.clearWorkerAttempt).mockResolvedValue(undefined);
    asMock(store.appendEvent).mockResolvedValue(undefined);
  });

  it('keeps history, releases the lease and requeues the task', async () => {
    await expect(releaseAttempt(attempt.workerId, attempt.id, 'Worker stopped')).resolves.toBe(
      true
    );

    expect(store.patchAttempt).toHaveBeenCalledWith(
      attempt.id,
      expect.objectContaining({
        status: 'timed_out',
        error_code: 'WORKER_STOPPED',
      }),
      ['claimed', 'running']
    );
    expect(store.clearWorkerAttempt).toHaveBeenCalledWith(attempt.workerId, attempt.id);
    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'failed' })
    );
    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'queued', queue_position: 7 })
    );
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'attempt.released' })
    );
  });

  it('does not release an attempt owned by another worker', async () => {
    await expect(releaseAttempt('codespace:other', attempt.id)).resolves.toBe(false);
    expect(store.patchAttempt).not.toHaveBeenCalled();
    expect(store.patchTask).not.toHaveBeenCalled();
    expect(store.clearWorkerAttempt).not.toHaveBeenCalled();
    expect(store.appendEvent).not.toHaveBeenCalled();
  });

  it('does not release a terminal attempt', async () => {
    asMock(store.getAttempt).mockResolvedValue({ ...attempt, status: 'completed' });
    await expect(releaseAttempt(attempt.workerId, attempt.id)).resolves.toBe(false);
    expect(store.patchAttempt).not.toHaveBeenCalled();
  });
});

describe('failed execution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getAttempt).mockResolvedValue({
      ...attempt,
      branch: 'pierrot/dev/11111111-1111-4111-8111-111111111111/1',
    });
    asMock(store.patchAttempt).mockResolvedValue({ ...attempt, status: 'failed' });
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      repository: 'merkurov1/newlove',
    });
    asMock(store.patchTask).mockResolvedValue({ ...task, status: 'failed' });
    asMock(store.clearWorkerAttempt).mockResolvedValue(undefined);
    asMock(store.appendEvent).mockResolvedValue(undefined);
    asMock(store.isExecutionRetrySchemaReady).mockResolvedValue(true);
    asMock(github.getBranchHead).mockResolvedValue(null);
  });

  it('records a terminal failure and frees the worker slot', async () => {
    await expect(
      failAttempt({
        workerId: attempt.workerId,
        attemptId: attempt.id,
        errorCode: 'OPENCODE_FAILED',
        errorMessage: 'OpenCode exited with code 1.',
        exitCode: 1,
      })
    ).resolves.toMatchObject({ status: 'failed' });

    expect(store.patchAttempt).toHaveBeenCalledWith(
      attempt.id,
      expect.objectContaining({
        status: 'failed',
        error_code: 'OPENCODE_FAILED',
        exit_code: 1,
      }),
      ['claimed', 'running']
    );
    expect(store.clearWorkerAttempt).toHaveBeenCalledWith(attempt.workerId, attempt.id);
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'attempt.failed' })
    );
  });

  it('schedules a bounded retry and resumes from the verified preserved partial commit', async () => {
    const preserved = 'c'.repeat(40);
    asMock(github.getBranchHead).mockResolvedValue(preserved);
    const before = Date.now();
    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'EXECUTION_TIMEOUT',
      errorMessage: 'OpenCode exceeded the limit.',
      timedOut: true,
      headSha: preserved,
    });

    expect(github.getBranchHead).toHaveBeenCalledWith(
      'merkurov1/newlove',
      'pierrot/dev/11111111-1111-4111-8111-111111111111/1'
    );
    const patch = asMock(store.patchTask).mock.calls[0][1] as {
      status: string;
      base_commit: string;
      retry_after_at: string;
    };
    expect(patch.status).toBe('queued');
    expect(patch.base_commit).toBe(preserved);
    const retryAt = Date.parse(patch.retry_after_at);
    expect(retryAt).toBeGreaterThanOrEqual(before + 55_000);
    expect(retryAt).toBeLessThanOrEqual(before + 65_000);
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'task.retry_scheduled' })
    );
  });

  it('does not retry a permanent failure automatically', async () => {
    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'COMMIT_SIGNING_FAILED',
      errorMessage: 'The runner cannot sign commits.',
      headSha: 'd'.repeat(40),
    });

    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'failed' })
    );
    expect(store.patchTask).not.toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'queued' })
    );
    expect(store.appendEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'task.retry_scheduled' })
    );
  });

  it('hands a task to manual review after the bounded retry budget is spent', async () => {
    asMock(store.getAttempt).mockResolvedValue({
      ...attempt,
      attemptNumber: 3,
      branch: 'pierrot/dev/11111111-1111-4111-8111-111111111111/3',
    });
    asMock(github.getBranchHead).mockResolvedValue('e'.repeat(40));

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'OpenCode exited with code 1.',
      headSha: 'e'.repeat(40),
    });

    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({
        status: 'manual_review',
        retry_after_at: null,
        base_commit: 'e'.repeat(40),
      })
    );
    expect(store.patchTask).not.toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'queued' })
    );
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'task.manual_review' })
    );
  });

  it('degrades to a terminal failure when the retry migration is not applied', async () => {
    asMock(store.isExecutionRetrySchemaReady).mockResolvedValue(false);

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'OpenCode exited with code 1.',
      headSha: 'f'.repeat(40),
    });

    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'failed' })
    );
    expect(store.patchTask).not.toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ status: 'queued' })
    );
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'task.retry_unavailable' })
    );
  });

  it('keeps model usage and Codespaces runtime for a failed attempt', async () => {
    asMock(store.getSetting).mockResolvedValue({ machine: 'basicLinux32gb' });

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'PUSH_FAILED',
      errorMessage: 'git push failed',
      usage: { costUsd: 0.2, inputTokens: 100, outputTokens: 20, steps: 1 },
      runtimeMs: 60 * 60 * 1000,
      modelStarted: true,
      headSha: 'a'.repeat(40),
    });

    const patch = asMock(store.patchAttempt).mock.calls[0][1] as {
      head_sha: string;
      verification: {
        cost: {
          model: { costUsd: number | null };
          codespace: { estimatedUsd: number | null };
          totalUsd: number | null;
        };
        failure: { modelStarted: boolean; runtimeMs: number };
      };
    };
    expect(patch.head_sha).toBe('a'.repeat(40));
    expect(patch.verification.cost.model.costUsd).toBe(0.2);
    expect(patch.verification.cost.codespace.estimatedUsd).toBe(0.18);
    expect(patch.verification.cost.totalUsd).toBe(0.38);
    expect(patch.verification.failure).toMatchObject({
      modelStarted: true,
      runtimeMs: 3_600_000,
    });
  });

  it('does not change cost or completion when a terminal failure is delivered twice', async () => {
    asMock(store.getAttempt).mockResolvedValue({ ...attempt, status: 'failed' });

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'PUSH_FAILED',
      errorMessage: 'git push failed',
    });

    expect(store.patchAttempt).not.toHaveBeenCalled();
    expect(store.clearWorkerAttempt).not.toHaveBeenCalled();
  });

  it('does not schedule a second retry when a duplicate fail arrives after the retry', async () => {
    asMock(store.getAttempt)
      .mockResolvedValueOnce({ ...attempt, status: 'running' })
      .mockResolvedValue({ ...attempt, status: 'failed' });

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'OpenCode exited with code 1.',
    });
    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'OpenCode exited with code 1.',
    });

    expect(store.patchTask).toHaveBeenCalledTimes(1);
    expect(
      asMock(store.appendEvent).mock.calls.filter(
        ([event]) => event.type === 'task.retry_scheduled'
      )
    ).toHaveLength(1);
    expect(
      asMock(store.appendEvent).mock.calls.filter(([event]) => event.type === 'attempt.failed')
    ).toHaveLength(1);
    expect(store.clearWorkerAttempt).toHaveBeenCalledTimes(1);
  });

  it('lets only the winning conditional fail transition schedule a retry', async () => {
    asMock(store.patchAttempt)
      .mockResolvedValueOnce({ ...attempt, status: 'failed' })
      .mockResolvedValueOnce(null);

    const results = await Promise.all([
      failAttempt({
        workerId: attempt.workerId,
        attemptId: attempt.id,
        errorCode: 'EXECUTION_TIMEOUT',
        errorMessage: 'Timed out.',
        timedOut: true,
      }),
      failAttempt({
        workerId: attempt.workerId,
        attemptId: attempt.id,
        errorCode: 'EXECUTION_TIMEOUT',
        errorMessage: 'Timed out.',
        timedOut: true,
      }),
    ]);

    expect(results).toHaveLength(2);
    expect(store.patchTask).toHaveBeenCalledTimes(1);
    expect(store.clearWorkerAttempt).toHaveBeenCalledTimes(1);
    expect(
      asMock(store.appendEvent).mock.calls.filter(
        ([event]) => event.type === 'task.retry_scheduled'
      )
    ).toHaveLength(1);
  });

  it('records an unverified partial result but never resumes from it', async () => {
    const claimed = '9'.repeat(40);
    asMock(github.getBranchHead).mockResolvedValue('8'.repeat(40));

    await failAttempt({
      workerId: attempt.workerId,
      attemptId: attempt.id,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'OpenCode exited with code 1.',
      headSha: claimed,
      changedFiles: ['partial.txt'],
    });

    const patch = asMock(store.patchAttempt).mock.calls[0][1] as {
      head_sha: string;
      changed_files: string[];
      verification: { partialResult: { verified: boolean; reason: string } };
    };
    expect(patch.head_sha).toBe(claimed);
    expect(patch.changed_files).toEqual(['partial.txt']);
    expect(patch.verification.partialResult).toMatchObject({
      verified: false,
      reason: 'branch_head_mismatch',
    });
    const taskPatch = asMock(store.patchTask).mock.calls[0][1] as Record<string, unknown>;
    expect(taskPatch).not.toHaveProperty('base_commit');
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'attempt.partial_result_unverified' })
    );
  });

  it('rejects a non-zero executor exit before any completion or PR side effect', async () => {
    await expect(
      completeAttempt(attempt.workerId, attempt.id, {
        exitCode: 1,
        headSha: 'a'.repeat(40),
        changedFiles: ['app/temple/page.tsx'],
        summary: 'OpenCode failed after writing files.',
      })
    ).rejects.toMatchObject({ code: 'DEV_NON_ZERO_EXIT' });

    expect(store.patchAttempt).not.toHaveBeenCalled();
    expect(store.patchTask).not.toHaveBeenCalled();
    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
  });

  it('does not duplicate cost when a completed outbox entry is delivered twice', async () => {
    asMock(store.getAttempt).mockResolvedValue({
      ...attempt,
      status: 'completed',
      headSha: null,
      changedFiles: [],
    });
    asMock(store.getTaskRowUnscoped).mockResolvedValue({ ...task, pullRequests: [] });

    await completeAttempt(attempt.workerId, attempt.id, { exitCode: 0 });

    expect(store.patchAttempt).not.toHaveBeenCalled();
    expect(store.patchTask).not.toHaveBeenCalled();
  });
});

describe('authoritative pull request lifecycle', () => {
  const headSha = 'a'.repeat(40);
  const branch = 'pierrot/dev/task/1';

  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.expectedBranch).mockReturnValue(branch);
    asMock(store.getAttempt).mockResolvedValue({
      ...attempt,
      status: 'running',
      branch,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      warnings: [],
      verification: {},
    });
    asMock(store.patchAttempt).mockImplementation(async (_id: string, patch: object) => ({
      ...attempt,
      status: 'completed',
      branch,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      warnings: [],
      ...patch,
    }));
    asMock(store.clearWorkerAttempt).mockResolvedValue(undefined);
    asMock(store.settleBatchForTask).mockResolvedValue(undefined);
    asMock(store.appendEvent).mockResolvedValue(undefined);
    asMock(store.getSetting).mockResolvedValue({});
    asMock(github.getBranchHead).mockResolvedValue(headSha);
    asMock(github.mergeBranchInto).mockResolvedValue({
      merged: true,
      sha: 'd'.repeat(40),
      message: '',
    });
  });

  function taskWithPr(pullRequests: string[]) {
    return {
      ...task,
      status: 'in_progress' as const,
      repository: 'merkurov1/newlove',
      title: 'Temple work',
      baseRef: 'main',
      acceptanceCriteria: ['temple renders'],
      pullRequests,
      resultNotes: '',
      resultCommit: null,
      verificationStatus: null,
      verificationNotes: '',
      priority: 1,
    };
  }

  it('updates an existing open PR instead of creating a duplicate', async () => {
    const prUrl = 'https://github.com/merkurov1/newlove/pull/106';
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([prUrl]));
    asMock(github.getPullRequestStatus).mockResolvedValue({
      number: 106,
      url: prUrl,
      state: 'open',
      merged: false,
      mergeable: true,
      mergeableState: 'clean',
      headSha: 'b'.repeat(40),
      headBranch: 'pierrot/dev/task/0',
      baseBranch: 'main',
      baseSha: 'c'.repeat(40),
      mergeCommitSha: null,
      mergedAt: null,
      createdAt: null,
      updatedAt: null,
    });

    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      summary: 'Temple updated',
    });

    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
    expect(github.mergeBranchInto).toHaveBeenCalledWith(
      expect.objectContaining({
        repository: 'merkurov1/newlove',
        base: 'pierrot/dev/task/0',
        head: branch,
      })
    );
    const taskPatch = asMock(store.patchTask).mock.calls.find(([, patch]) =>
      Array.isArray((patch as { pull_requests?: unknown }).pull_requests)
    )?.[1] as { pull_requests: string[] } | undefined;
    expect(taskPatch?.pull_requests).toEqual([prUrl]);
    expect(store.patchAttempt).toHaveBeenCalledWith(
      attempt.id,
      expect.objectContaining({
        pr_number: 106,
        pr_url: prUrl,
        verification: expect.objectContaining({
          pullRequest: expect.objectContaining({
            number: 106,
            headRef: 'pierrot/dev/task/0',
            baseRef: 'main',
          }),
        }),
      })
    );
  });

  it('notifies the owner for every completed task regardless of priority', async () => {
    const prUrl = 'https://github.com/merkurov1/newlove/pull/108';
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([prUrl]));
    asMock(github.getPullRequestStatus).mockResolvedValue({
      number: 108,
      url: prUrl,
      state: 'open',
      merged: false,
      mergeable: true,
      mergeableState: 'clean',
      headSha: 'b'.repeat(40),
      headBranch: 'pierrot/dev/task/0',
      baseBranch: 'main',
      baseSha: 'c'.repeat(40),
      mergeCommitSha: null,
      mergedAt: null,
      createdAt: null,
      updatedAt: null,
    });

    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      summary: 'Temple updated',
    });

    expect(notifications.notifyDevOwner).toHaveBeenCalledTimes(1);
    expect(notifications.notifyDevOwner).toHaveBeenCalledWith({
      eventKey: `task-completed:${task.id}:${attempt.id}`,
      title: 'Pierrot Dev · task completed',
      lines: [
        taskWithPr([prUrl]).title,
        `Attempt ${attempt.attemptNumber} finished and was handed to review.`,
      ],
      url: prUrl,
    });
  });

  it('notifies the owner even when PR reconciliation fails after completion', async () => {
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([]));
    // An uncaught history read failure happens before the recovered creation
    // path, so it propagates after the notification is attempted.
    asMock(github.findPullRequestForBranch).mockRejectedValue(new Error('GitHub unavailable'));

    await expect(
      completeAttempt(attempt.workerId, attempt.id, {
        exitCode: 0,
        headSha,
        changedFiles: ['app/temple/page.tsx'],
        summary: 'Temple updated',
      })
    ).rejects.toThrow('GitHub unavailable');

    expect(notifications.notifyDevOwner).toHaveBeenCalledTimes(1);
    expect(notifications.notifyDevOwner).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: `task-completed:${task.id}:${attempt.id}`,
        title: 'Pierrot Dev · task completed',
      })
    );
  });

  it('does not create a second PR while existing PR state is unreadable', async () => {
    const prUrl = 'https://github.com/merkurov1/newlove/pull/107';
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([prUrl]));
    asMock(github.getPullRequestStatus).mockRejectedValue(new Error('GitHub unavailable'));
    asMock(github.findPullRequestForBranch).mockResolvedValue(null);

    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      summary: 'Temple updated',
    });

    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
    const events = asMock(store.appendEvent).mock.calls.map(([event]) => event.type);
    expect(events).toContain('pull_request.duplicate_suppressed');
  });

  it('creates no PR when GitHub does not confirm the attempt commit is the branch head', async () => {
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([]));
    asMock(github.getBranchHead).mockResolvedValue('f'.repeat(40));
    asMock(github.findPullRequestForBranch).mockResolvedValue(null);

    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      summary: 'Temple updated',
    });

    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
    expect(github.mergeBranchInto).not.toHaveBeenCalled();
    const events = asMock(store.appendEvent).mock.calls.map(([event]) => event.type);
    expect(events).toContain('pull_request.verification_failed');
  });

  it('creates no PR when the branch-head check itself is unavailable', async () => {
    asMock(store.getTaskRowUnscoped).mockResolvedValue(taskWithPr([]));
    asMock(github.getBranchHead).mockRejectedValue(new Error('GitHub unavailable'));
    asMock(github.findPullRequestForBranch).mockResolvedValue(null);

    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['app/temple/page.tsx'],
      summary: 'Temple updated',
    });

    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
    const events = asMock(store.appendEvent).mock.calls.map(([event]) => event.type);
    expect(events).toContain('pull_request.verification_failed');
  });
});

describe('incremental completion', () => {
  const headSha = 'e'.repeat(40);

  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getAttempt).mockResolvedValue({
      ...attempt,
      status: 'running',
      branch: 'pierrot/dev/integration',
      headSha,
      changedFiles: ['lib/example.ts'],
      warnings: [],
      verification: {},
    });
    asMock(store.patchAttempt).mockImplementation(async (_id: string, patch: object) => ({
      ...attempt,
      status: 'completed',
      branch: 'pierrot/dev/integration',
      headSha,
      changedFiles: ['lib/example.ts'],
      warnings: [],
      ...patch,
    }));
    asMock(store.patchTask).mockResolvedValue({ ...task, status: 'verified' });
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      status: 'in_progress',
      repository: 'merkurov1/newlove',
      executionMode: 'incremental',
      pullRequests: [],
    });
    asMock(store.clearWorkerAttempt).mockResolvedValue(undefined);
    asMock(store.settleBatchForTask).mockResolvedValue(undefined);
    asMock(store.appendEvent).mockResolvedValue(undefined);
    asMock(store.getSetting).mockResolvedValue({});
    asMock(github.getBranchHead).mockResolvedValue(headSha);
  });

  it('marks the task verified with the commit and baseline report, without a PR', async () => {
    await completeAttempt(attempt.workerId, attempt.id, {
      exitCode: 0,
      headSha,
      changedFiles: ['lib/example.ts'],
      commands: [{ name: 'pnpm typecheck', status: 'passed', detail: 'exit 0' }],
      summary: 'Incremental change',
    });

    expect(store.patchTask).toHaveBeenCalledWith(
      attempt.taskId,
      expect.objectContaining({
        status: 'verified',
        integration_commit_sha: headSha,
        verification_status: 'baseline_passed',
        baseline_verification: expect.objectContaining({ status: 'passed' }),
      })
    );
    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
    expect(notifications.notifyDevOwner).toHaveBeenCalled();
  });

  it('blocks a failed baseline instead of committing it as successful', async () => {
    await expect(
      completeAttempt(attempt.workerId, attempt.id, {
        exitCode: 0,
        headSha,
        changedFiles: ['lib/example.ts'],
        commands: [{ name: 'pnpm test', status: 'failed', detail: 'exit 1' }],
        summary: 'Incremental change',
      })
    ).rejects.toMatchObject({ code: 'DEV_BASELINE_VERIFICATION_FAILED' });

    expect(store.patchTask).toHaveBeenCalledWith(
      attempt.taskId,
      expect.objectContaining({
        status: 'blocked',
        last_error_code: 'DEV_BASELINE_VERIFICATION_FAILED',
      })
    );
    expect(github.createPullRequestForAttempt).not.toHaveBeenCalled();
  });
});

describe('retry queueing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getTaskRow).mockResolvedValue(task);
    asMock(store.getActiveAttempt).mockResolvedValue(null);
    asMock(store.nextQueuePosition).mockResolvedValue(4);
    asMock(store.transitionTask).mockResolvedValue({ ...task, status: 'queued' });
    asMock(store.isExecutionRetrySchemaReady).mockResolvedValue(true);
  });

  it('uses the schema-compatible not_run value instead of null', async () => {
    await retryTask('11111111-1111-4111-8111-111111111111', task.id);

    expect(store.transitionTask).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: task.id,
        to: 'queued',
        patch: expect.objectContaining({
          verification_status: 'not_run',
          result_commit: null,
          pull_requests: [],
        }),
      })
    );
  });

  it('requeues a report-missing failure once with a fresh queue position and timestamp', async () => {
    asMock(store.getTaskRow).mockResolvedValue({
      ...task,
      status: 'failed' as const,
      lastErrorCode: 'OPENCODE_REPORT_MISSING',
      attemptCount: 1,
    });

    await retryTask('11111111-1111-4111-8111-111111111111', task.id);

    expect(store.transitionTask).toHaveBeenCalledTimes(1);
    expect(store.transitionTask).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: task.id,
        to: 'queued',
        patch: expect.objectContaining({
          queue_position: 4,
          queued_at: expect.any(String),
          last_error_code: null,
          last_error_message: null,
        }),
      })
    );
    expect(store.clearTaskActionsDispatch).toHaveBeenCalledTimes(1);
  });

  it('does not re-enqueue or reset a task that is already queued', async () => {
    const queued = { ...task, status: 'queued' as const, queuePosition: 2 };
    asMock(store.getTaskRow).mockResolvedValue(queued);

    await expect(retryTask('11111111-1111-4111-8111-111111111111', task.id)).resolves.toBe(queued);

    expect(store.nextQueuePosition).not.toHaveBeenCalled();
    expect(store.transitionTask).not.toHaveBeenCalled();
    expect(store.clearTaskActionsDispatch).not.toHaveBeenCalled();
  });

  it('treats a concurrent retry that already queued the task as the same success', async () => {
    const queued = { ...task, status: 'queued' as const, queuePosition: 4 };
    asMock(store.getTaskRow)
      .mockResolvedValueOnce({ ...task, status: 'failed' as const })
      .mockResolvedValueOnce(queued);
    asMock(store.transitionTask).mockResolvedValue(null);

    await expect(retryTask('11111111-1111-4111-8111-111111111111', task.id)).resolves.toBe(queued);

    expect(store.transitionTask).toHaveBeenCalledTimes(1);
    expect(store.clearTaskActionsDispatch).not.toHaveBeenCalled();
  });
});

describe('acceptance criteria gate', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.appendEvent).mockResolvedValue(undefined);
    asMock(store.setQueueOptOut).mockResolvedValue(undefined);
    asMock(store.isExecutionRetrySchemaReady).mockResolvedValue(true);
  });

  it('derives and persists criteria for a legacy task before approval', async () => {
    const legacy = {
      ...task,
      status: 'draft' as const,
      acceptanceCriteria: [] as string[],
    };
    asMock(store.getTaskRow).mockResolvedValue(legacy);
    asMock(store.patchTask).mockResolvedValue({
      ...legacy,
      acceptanceCriteria: ['Keep incomplete tasks out of the execution queue'],
    });
    asMock(store.transitionTask).mockResolvedValue({
      ...legacy,
      status: 'ready' as const,
      acceptanceCriteria: ['Keep incomplete tasks out of the execution queue'],
    });

    await approveTask(userId, task.id);

    expect(store.patchTask).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({
        acceptance_criteria: expect.arrayContaining([expect.stringContaining('execution queue')]),
      })
    );
    expect(store.transitionTask).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: task.id, to: 'ready' })
    );
  });

  it('refuses to approve a vague task and leaves it out of the queue', async () => {
    asMock(store.getTaskRow).mockResolvedValue({
      ...task,
      status: 'draft' as const,
      title: 'Fix',
      objective: 'Fix',
      acceptanceCriteria: [],
    });

    await expect(approveTask(userId, task.id)).rejects.toMatchObject({
      code: 'DEV_ACCEPTANCE_CRITERIA_REQUIRED',
    });
    expect(store.transitionTask).not.toHaveBeenCalled();
    expect(store.nextQueuePosition).not.toHaveBeenCalled();
  });

  it('refuses to enqueue a ready task with non-verifiable criteria', async () => {
    asMock(store.getTaskRow).mockResolvedValue({
      ...task,
      status: 'ready' as const,
      title: 'Fix',
      objective: 'Fix',
      acceptanceCriteria: ['done'],
    });

    await expect(enqueueTask(userId, task.id)).rejects.toMatchObject({
      code: 'DEV_ACCEPTANCE_CRITERIA_REQUIRED',
    });
    expect(store.transitionTask).not.toHaveBeenCalled();
    expect(store.nextQueuePosition).not.toHaveBeenCalled();
  });
});

describe('targeted Actions claim', () => {
  const claim = {
    task: { ...task, id: attempt.taskId, repository: 'newlove', baseRef: 'main', baseCommit: null },
    attempt: { ...attempt, status: 'claimed' as const },
    prompt: '',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.claimTask).mockResolvedValue(claim as never);
    asMock(store.claimNextTask).mockResolvedValue(claim as never);
    asMock(store.getTaskExecutionMaterial).mockResolvedValue({ id: attempt.taskId } as never);
    asMock(store.appendEvent).mockResolvedValue(undefined);
  });

  it('claims exactly the dispatched task through the targeted RPC', async () => {
    const result = await claimTaskForWorker(attempt.workerId, attempt.taskId);

    expect(store.claimTask).toHaveBeenCalledWith(attempt.workerId, attempt.taskId);
    expect(store.claimNextTask).not.toHaveBeenCalled();
    expect(result?.attempt.id).toBe(attempt.id);
  });

  it('keeps the next-queued claim for a manual dispatch without a task id', async () => {
    await claimTaskForWorker(attempt.workerId);

    expect(store.claimNextTask).toHaveBeenCalledWith(attempt.workerId);
    expect(store.claimTask).not.toHaveBeenCalled();
  });

  it('fails closed when the targeted claim migration is missing', async () => {
    asMock(store.claimTask).mockRejectedValue(
      Object.assign(new Error('missing'), { code: 'TARGETED_CLAIM_RPC_MISSING' })
    );

    await expect(claimTaskForWorker(attempt.workerId, attempt.taskId)).rejects.toMatchObject({
      code: 'TARGETED_CLAIM_UNAVAILABLE',
      status: 503,
    });
    expect(store.getTaskExecutionMaterial).not.toHaveBeenCalled();
  });

  it('does not turn a claim RPC/database failure into a no-task success', async () => {
    asMock(store.claimTask).mockRejectedValue(
      Object.assign(new Error('Supabase unavailable'), { code: 'DEV_CLAIM_RPC_FAILED' })
    );

    await expect(claimTaskForWorker(attempt.workerId, attempt.taskId)).rejects.toMatchObject({
      code: 'DEV_CLAIM_RPC_FAILED',
    });
  });

  it('records the GitHub run id as provenance without changing the attempt lock id', async () => {
    asMock(store.getAttempt).mockResolvedValue({ ...attempt, status: 'claimed' });
    asMock(store.patchAttempt).mockResolvedValue({ ...attempt, status: 'running' });

    await startAttempt(attempt.workerId, attempt.id, 'gha:12345:1');

    expect(store.patchAttempt).toHaveBeenCalledWith(
      attempt.id,
      expect.objectContaining({
        verification: expect.objectContaining({ executionId: 'gha:12345:1' }),
      }),
      ['claimed']
    );
    expect(store.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'attempt.running',
        payload: { executionId: 'gha:12345:1' },
      })
    );
  });
});

describe('claim race diagnostics', () => {
  const actionsWorkerId = 'actions:123:1';
  const queue = { queued: 1, active: 0, paused: false };

  beforeEach(() => {
    jest.clearAllMocks();
    asMock(store.getQueueSnapshot).mockResolvedValue(queue);
    asMock(store.getWorker).mockResolvedValue({
      id: actionsWorkerId,
      kind: 'actions',
      status: 'idle',
      stopRequested: false,
    });
    asMock(store.getActiveAttempt).mockResolvedValue(null);
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      status: 'queued',
      queuePosition: 1,
      blockedReason: null,
      assignedExecutor: 'actions',
    });
  });

  it('explains an already-claimed task without touching the winning lease', async () => {
    asMock(store.getActiveAttempt).mockResolvedValue({
      ...attempt,
      workerId: 'actions:122:1',
      status: 'running',
      leaseExpiresAt: '2026-11-19T16:30:00.000Z',
    });
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      status: 'in_progress',
      queuePosition: null,
      blockedReason: null,
      assignedExecutor: 'actions',
    });

    const result = await describeClaimUnavailable(actionsWorkerId, attempt.taskId);

    expect(result).toMatchObject({
      code: 'TASK_ALREADY_CLAIMED',
      idempotent: true,
      taskStatus: 'in_progress',
    });
    expect(result.activeAttempt).toMatchObject({
      workerId: 'actions:122:1',
      attemptNumber: 1,
      status: 'running',
    });
    expect(store.patchAttempt).not.toHaveBeenCalled();
    expect(store.patchTask).not.toHaveBeenCalled();
    expect(store.clearWorkerAttempt).not.toHaveBeenCalled();
    expect(store.appendEvent).not.toHaveBeenCalled();
  });

  it('reports a task that left the queue and a paused queue as idempotent', async () => {
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      status: 'review',
      queuePosition: null,
      blockedReason: null,
      assignedExecutor: 'actions',
    });

    const notQueued = await describeClaimUnavailable(actionsWorkerId, attempt.taskId);
    expect(notQueued).toMatchObject({
      code: 'TASK_NOT_QUEUED',
      idempotent: true,
      taskStatus: 'review',
    });

    asMock(store.getQueueSnapshot).mockResolvedValue({ queued: 1, active: 0, paused: true });
    asMock(store.getTaskRowUnscoped).mockResolvedValue({
      ...task,
      status: 'queued',
      queuePosition: 1,
      blockedReason: null,
      assignedExecutor: 'actions',
    });
    const paused = await describeClaimUnavailable(actionsWorkerId, attempt.taskId);
    expect(paused).toMatchObject({ code: 'QUEUE_PAUSED', idempotent: true, queuePaused: true });
  });

  it('keeps an unclaimable runner a visible failure rather than a no-op', async () => {
    asMock(store.getWorker).mockResolvedValue(null);

    const result = await describeClaimUnavailable(actionsWorkerId, attempt.taskId);

    expect(result).toMatchObject({ code: 'WORKER_NOT_CLAIMABLE', idempotent: false });
  });
});

describe('attempt executor provenance', () => {
  it('recognises an Actions worker id and never charges Codespaces compute', () => {
    const actionsAttempt = {
      ...attempt,
      workerId: 'actions:12345:2',
    } as never;
    expect(attemptExecutor(actionsAttempt)).toBe('actions');

    const cost = buildAttemptCost({
      usage: { inputTokens: 100, outputTokens: 50, costUsd: 0.25, steps: 1 },
      machine: 'standardLinux32gb',
      runtimeMs: 60 * 60 * 1000,
      executor: attemptExecutor(actionsAttempt),
    });

    expect(cost.codespace.machine).toBeNull();
    expect(cost.codespace.runtimeMs).toBeNull();
    expect(cost.codespace.estimatedUsd).toBeNull();
    expect(cost.codespace.provenance).toBe('not-applicable:github-actions-hosted-runner');
    expect(cost.totalUsd).toBe(0.25);
  });

  it('uses the stored executor marker for legacy attempts with no worker id', () => {
    expect(
      attemptExecutor({
        ...attempt,
        workerId: null,
        verification: { executor: 'github-actions' },
      } as never)
    ).toBe('actions');
  });
});
