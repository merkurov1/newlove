/** @jest-environment node */

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
  after: (callback: () => Promise<void>) => void callback(),
}));

jest.mock('@/lib/pierrot/dev/workbench/workerAuth', () => {
  class WorkerAuthError extends Error {
    status: number;
    code: string;
    constructor(message: string, status = 401, code = 'WORKER_UNAUTHORIZED') {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    WorkerAuthError,
    requireWorker: jest.fn(),
    readJsonBody: jest.fn(),
  };
});

jest.mock('@/lib/pierrot/dev/workbench/execution', () => {
  class WorkbenchExecutionError extends Error {
    code: string;
    status: number;
    constructor(code: string, message: string, status = 409) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return {
    WorkbenchExecutionError,
    claimTaskForWorker: jest.fn(),
    completeAttempt: jest.fn(),
    describeClaimUnavailable: jest.fn(),
    failAttempt: jest.fn(),
    progressAttempt: jest.fn(),
    releaseAttempt: jest.fn(),
    startAttempt: jest.fn(),
  };
});

jest.mock('@/lib/pierrot/dev/workbench/store', () => {
  class WorkbenchUnavailableError extends Error {
    code = 'DEV_WORKBENCH_MIGRATION_REQUIRED';
  }
  return {
    WorkbenchUnavailableError,
    appendEvent: jest.fn(async () => undefined),
    getActiveAttemptsForWorker: jest.fn(),
    getAttempt: jest.fn(),
    getQueueSnapshot: jest.fn(),
    getWorker: jest.fn(),
    heartbeatWorker: jest.fn(),
    isWorkerId: (value: unknown) => typeof value === 'string' && value.length >= 4,
    isUuid: (value: unknown) =>
      typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
    pingWorkbenchStore: jest.fn(),
    registerWorker: jest.fn(),
  };
});

jest.mock('@/lib/pierrot/dev/workbench/lifecycle', () => ({
  idleGraceSeconds: () => 120,
  keepCodespaceAwakeForActiveWork: jest.fn(),
  recordBootStatus: jest.fn(),
  recordWorkerIdle: jest.fn(),
  recordWorkerReady: jest.fn(),
  requestIdleShutdown: jest.fn(),
}));

jest.mock('@/lib/pierrot/dev/workbench/github', () => {
  class WorkbenchGitHubError extends Error {
    code: string;
    status: number | null;
    constructor(code: string, message: string, status: number | null = null) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return { WorkbenchGitHubError };
});

jest.mock('@/lib/pierrot/dev/workbench/actions', () => ({
  dispatchNextQueuedTask: jest.fn(),
  recordActionsClaimMiss: jest.fn(),
  recordActionsClaimSuccess: jest.fn(),
}));

import { POST } from '../route';
import { dispatchNextQueuedTask } from '@/lib/pierrot/dev/workbench/actions';
import {
  completeAttempt,
  failAttempt,
  releaseAttempt,
} from '@/lib/pierrot/dev/workbench/execution';
import { appendEvent, getAttempt } from '@/lib/pierrot/dev/workbench/store';
import { readJsonBody } from '@/lib/pierrot/dev/workbench/workerAuth';

const WORKER_ID = 'actions:123:1';
const ATTEMPT_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const TASK_ID = '8289098f-993a-4e75-abe4-81e23caee6d0';
const NEXT_TASK_ID = '99999999-9999-4999-8999-999999999999';

const complete = completeAttempt as jest.Mock;
const fail = failAttempt as jest.Mock;
const release = releaseAttempt as jest.Mock;
const dispatch = dispatchNextQueuedTask as jest.Mock;
const event = appendEvent as jest.Mock;
const getAttemptMock = getAttempt as jest.Mock;
const body = readJsonBody as jest.Mock;

const dispatched = {
  dispatched: true,
  taskId: NEXT_TASK_ID,
  repository: 'newlove',
  code: 'ACTIONS_DISPATCHED',
  reason: 'GitHub accepted the repository_dispatch request.',
  requestedAt: '2026-11-28T19:00:00.000Z',
  retryAt: null,
  correlationId: 'corr-next',
  attempts: 1,
};

function request(): Request {
  return new Request('http://localhost/api/internal/pierrot/dev/worker', { method: 'POST' });
}

beforeEach(() => {
  jest.clearAllMocks();
  complete.mockResolvedValue({
    attempt: { id: ATTEMPT_ID, taskId: TASK_ID },
    task: { id: TASK_ID, status: 'review' },
  });
  fail.mockResolvedValue({ id: ATTEMPT_ID, taskId: TASK_ID, status: 'failed' });
  release.mockResolvedValue(true);
  dispatch.mockResolvedValue(dispatched);
  event.mockResolvedValue(undefined);
  getAttemptMock.mockResolvedValue({ id: ATTEMPT_ID, workerId: WORKER_ID });
});

describe('completion advances the queue before responding', () => {
  it('awaits the next-task dispatch and returns its classified outcome', async () => {
    body.mockResolvedValue({
      action: 'complete',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      result: { summary: 'done', exitCode: 0 },
    });

    let resolveDispatch: (value: unknown) => void = () => {};
    dispatch.mockReturnValue(
      new Promise((resolve) => {
        resolveDispatch = resolve;
      })
    );

    let settled = false;
    const pending = POST(request()).then((response) => {
      settled = true;
      return response;
    });

    // Let completeAttempt resolve. If dispatch were fire-and-forget the route
    // would already have returned at this point.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);
    expect(dispatch).toHaveBeenCalledWith({ source: 'worker:complete' });

    resolveDispatch(dispatched);
    const response = await pending;
    const payload = (await response.json()) as {
      ok?: boolean;
      nextDispatch?: { dispatched?: boolean; code?: string; taskId?: string | null };
    };

    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.nextDispatch).toMatchObject({
      dispatched: true,
      code: 'ACTIONS_DISPATCHED',
      taskId: NEXT_TASK_ID,
    });
    expect(event).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'task.dispatch_triggered', level: 'info' })
    );
  });

  it('still triggers progression when PR reconciliation throws after the attempt completed', async () => {
    body.mockResolvedValue({
      action: 'complete',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      result: { summary: 'done' },
    });
    complete.mockRejectedValue(new Error('pull request lookup failed'));

    const response = await POST(request());

    expect(response.status).toBe(500);
    expect(dispatch).toHaveBeenCalledWith({ source: 'worker:complete' });
  });

  it('persists a failed trigger instead of swallowing it', async () => {
    body.mockResolvedValue({
      action: 'complete',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      result: { summary: 'done' },
    });
    dispatch.mockRejectedValue(
      Object.assign(new Error('GitHub denied the dispatch.'), {
        code: 'ACTIONS_DISPATCH_FAILED',
      })
    );

    const response = await POST(request());
    const payload = (await response.json()) as {
      ok?: boolean;
      nextDispatch?: { triggered?: boolean; code?: string };
    };

    // The completion itself succeeded and must not be turned into a retry just
    // because queue progression failed.
    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.nextDispatch).toMatchObject({
      triggered: false,
      code: 'ACTIONS_DISPATCH_FAILED',
    });
    expect(event).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'task.dispatch_trigger_failed',
        level: 'error',
        payload: expect.objectContaining({ code: 'ACTIONS_DISPATCH_FAILED' }),
      })
    );
  });

  it('returns a classified no-op when no next task is eligible', async () => {
    body.mockResolvedValue({
      action: 'complete',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      result: { summary: 'done' },
    });
    dispatch.mockResolvedValue({
      dispatched: false,
      taskId: null,
      repository: null,
      code: 'NO_QUEUED_WORK',
      reason: 'No queued work.',
      requestedAt: null,
    });

    const response = await POST(request());
    const payload = (await response.json()) as {
      nextDispatch?: { triggered?: boolean; dispatched?: boolean; code?: string };
    };

    expect(response.status).toBe(200);
    expect(payload.nextDispatch).toMatchObject({
      triggered: true,
      dispatched: false,
      code: 'NO_QUEUED_WORK',
    });
    expect(event).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'task.dispatch_not_triggered',
        level: 'warn',
      })
    );
  });
});

describe('fail and release also advance the queue', () => {
  it('dispatches after a failed attempt', async () => {
    body.mockResolvedValue({
      action: 'fail',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      errorCode: 'OPENCODE_FAILED',
      errorMessage: 'boom',
    });

    const response = await POST(request());
    const payload = (await response.json()) as {
      ok?: boolean;
      nextDispatch?: { dispatched?: boolean };
    };

    expect(response.status).toBe(200);
    expect(fail).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ source: 'worker:fail' });
    expect(payload.nextDispatch?.dispatched).toBe(true);
  });

  it('dispatches after a release that actually requeued the task', async () => {
    body.mockResolvedValue({
      action: 'release',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      reason: 'worker stopped',
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith({ source: 'worker:release' });
  });

  it('does not dispatch on a late release that lost the terminal race', async () => {
    body.mockResolvedValue({
      action: 'release',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      reason: 'late callback',
    });
    release.mockResolvedValue(false);

    const response = await POST(request());
    const payload = (await response.json()) as { nextDispatch?: unknown };

    expect(response.status).toBe(200);
    expect(dispatch).not.toHaveBeenCalled();
    expect(payload.nextDispatch).toBeNull();
  });
});

describe('structured executor diagnostics event', () => {
  it('persists an owned worker.opencode_failure payload', async () => {
    body.mockResolvedValue({
      action: 'event',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      type: 'worker.opencode_failure',
      level: 'error',
      message: 'bash failed',
      payload: {
        cause: { code: 'OPENCODE_TOOL_FAILURE', summary: 'bash: exit 1' },
        stderrTail: 'fatal: tool execution failed',
      },
    });

    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(event).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: ATTEMPT_ID,
        workerId: WORKER_ID,
        type: 'worker.opencode_failure',
        level: 'error',
        message: 'bash failed',
      })
    );
  });

  it('refuses diagnostics for an attempt owned by another worker', async () => {
    getAttemptMock.mockResolvedValue({ id: ATTEMPT_ID, workerId: 'actions:other:1' });
    body.mockResolvedValue({
      action: 'event',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      type: 'worker.opencode_failure',
      message: 'bash failed',
    });

    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(event).not.toHaveBeenCalled();
  });
});

describe('concurrent completion callbacks', () => {
  it('does not launch a second run when the dispatcher reservation is won once', async () => {
    body.mockResolvedValue({
      action: 'complete',
      workerId: WORKER_ID,
      attemptId: ATTEMPT_ID,
      result: { summary: 'done' },
    });
    let reserved = false;
    dispatch.mockImplementation(async () => {
      if (reserved) {
        return {
          dispatched: false,
          taskId: NEXT_TASK_ID,
          repository: 'newlove',
          code: 'ACTIONS_DISPATCH_ALREADY_REQUESTED',
          reason: 'A dispatch is already in flight.',
          requestedAt: '2026-11-28T19:00:00.000Z',
        };
      }
      reserved = true;
      return dispatched;
    });

    const responses = await Promise.all([POST(request()), POST(request())]);
    const payloads = await Promise.all(
      responses.map(
        (response) =>
          response.json() as Promise<{ nextDispatch?: { dispatched?: boolean; code?: string } }>
      )
    );

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(payloads.filter((payload) => payload.nextDispatch?.dispatched === true)).toHaveLength(1);
    expect(
      payloads.some(
        (payload) => payload.nextDispatch?.code === 'ACTIONS_DISPATCH_ALREADY_REQUESTED'
      )
    ).toBe(true);
  });
});
