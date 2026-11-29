/** @jest-environment node */

jest.mock('@/lib/pierrot/dev/workbench/github', () => ({
  getBranchHead: jest.fn(),
  getCommitRange: jest.fn(),
}));

jest.mock('@/lib/pierrot/dev/workbench/store', () => ({
  beginReleaseGateRpc: jest.fn(async () => null),
  getActiveAttempt: jest.fn(),
  getQueueSnapshot: jest.fn(),
  getSetting: jest.fn(),
  isExecutionModeSchemaReady: jest.fn(async () => true),
  isQueuePaused: jest.fn(),
  setSetting: jest.fn(),
  tryClaimSetting: jest.fn(),
  deleteSetting: jest.fn(),
}));

import { getBranchHead, getCommitRange } from '@/lib/pierrot/dev/workbench/github';
import {
  getActiveAttempt,
  getQueueSnapshot,
  getSetting,
  isQueuePaused,
  setSetting,
  tryClaimSetting,
  beginReleaseGateRpc,
} from '@/lib/pierrot/dev/workbench/store';
import {
  RELEASE_GATE_SETTING,
  beginRelease,
  completeRelease,
  failRelease,
  verifyReleaseTarget,
} from '../releaseGate';
import { INCREMENTAL_INTEGRATION_BRANCH } from '../executionMode';

const head = getBranchHead as jest.Mock;
const range = getCommitRange as jest.Mock;
const active = getActiveAttempt as jest.Mock;
const queue = getQueueSnapshot as jest.Mock;
const get = getSetting as jest.Mock;
const paused = isQueuePaused as jest.Mock;
const set = setSetting as jest.Mock;
const claim = tryClaimSetting as jest.Mock;
const gate = beginReleaseGateRpc as jest.Mock;

const INTEGRATION = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MAIN = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const MOVED = 'cccccccccccccccccccccccccccccccccccccccc';

let gateState: unknown = null;

beforeEach(() => {
  jest.clearAllMocks();
  gateState = null;
  get.mockImplementation(async (key: string) => (key === RELEASE_GATE_SETTING ? gateState : null));
  paused.mockResolvedValue(false);
  active.mockResolvedValue(null);
  queue.mockResolvedValue({ queued: 0, active: 0, activeTasks: 0, paused: false });
  claim.mockResolvedValue(true);
  gate.mockResolvedValue(null);
  set.mockImplementation(async (key: string, value: unknown) => {
    if (key === RELEASE_GATE_SETTING) gateState = value;
  });
  head.mockImplementation(async (_repository: string, branch: string) => {
    if (branch === INCREMENTAL_INTEGRATION_BRANCH) return INTEGRATION;
    if (branch === 'main') return MAIN;
    return null;
  });
  range.mockResolvedValue({ aheadBy: 3, behindBy: 0, commits: [] });
});

describe('release gate', () => {
  it('refuses a release while an attempt is active and never pauses the queue', async () => {
    active.mockResolvedValue({ id: 'attempt-1' });
    await expect(beginRelease({ source: 'test' })).rejects.toMatchObject({
      code: 'RELEASE_ACTIVE_EXECUTION',
    });
    expect(set).not.toHaveBeenCalledWith('queue_paused', true);
  });

  it('refuses when the atomic SQL gate sees an active task', async () => {
    gate.mockResolvedValue({
      ok: false,
      code: 'RELEASE_ACTIVE_EXECUTION',
      reason: 'An attempt is active.',
      previousPaused: false,
      activeAttemptId: 'attempt-2',
      inProgressTasks: 1,
    });
    await expect(beginRelease({ source: 'test' })).rejects.toMatchObject({
      code: 'RELEASE_ACTIVE_EXECUTION',
    });
    expect(set).not.toHaveBeenCalledWith('queue_paused', true);
  });

  it('pauses the queue and records the exact integration target', async () => {
    const state = await beginRelease({ source: 'workflow', runUrl: 'https://run/1' });
    expect(state.phase).toBe('running');
    expect(state.targetSha).toBe(INTEGRATION);
    expect(state.mainHead).toBe(MAIN);
    expect(state.commitRange).toEqual({
      from: MAIN,
      to: INTEGRATION,
      aheadBy: 3,
      behindBy: 0,
    });
    expect(state.queuePausedByRelease).toBe(true);
    expect(set).toHaveBeenCalledWith('queue_paused', true);
    expect(set).toHaveBeenCalledWith(
      RELEASE_GATE_SETTING,
      expect.objectContaining({ id: state.id })
    );
  });

  it('refuses promotion when the integration head moved after the checks', async () => {
    const state = await beginRelease({ source: 'workflow' });
    head.mockResolvedValue(MOVED);
    await expect(
      verifyReleaseTarget({ id: state.id, expectedSha: INTEGRATION })
    ).rejects.toMatchObject({ code: 'INTEGRATION_HEAD_MOVED' });
    expect(gateState).toMatchObject({ phase: 'failed', failureStage: 'promote' });
    // The queue is restored on a failed release.
    expect(set).toHaveBeenCalledWith('queue_paused', false);
  });

  it('refuses a no-op release when integration already equals main', async () => {
    head.mockResolvedValue(INTEGRATION);
    await expect(beginRelease({ source: 'workflow' })).rejects.toMatchObject({
      code: 'RELEASE_NOTHING_TO_RELEASE',
    });
    expect(set).not.toHaveBeenCalledWith('queue_paused', true);
  });

  it('marks a release promoted only when main matches the promoted commit', async () => {
    const state = await beginRelease({ source: 'workflow' });
    await verifyReleaseTarget({ id: state.id, expectedSha: INTEGRATION });
    await expect(
      completeRelease({ id: state.id, promotedSha: INTEGRATION, mainHead: MAIN })
    ).rejects.toMatchObject({ code: 'RELEASE_PROMOTION_UNVERIFIED' });

    const completed = await completeRelease({
      id: state.id,
      promotedSha: INTEGRATION,
      mainHead: INTEGRATION,
    });
    expect(completed.phase).toBe('promoted');
    expect(completed.promotedSha).toBe(INTEGRATION);

    // Re-running the same completion is an idempotent no-op, not a second
    // deployment or a phase regression.
    const again = await completeRelease({
      id: state.id,
      promotedSha: INTEGRATION,
      mainHead: INTEGRATION,
    });
    expect(again.phase).toBe('promoted');
    expect(again.promotedSha).toBe(INTEGRATION);
  });

  it('records a failing stage and a recovery path without promoting', async () => {
    const state = await beginRelease({ source: 'workflow' });
    const failed = await failRelease({
      id: state.id,
      stage: 'build',
      reason: 'pnpm build failed',
    });
    expect(failed?.phase).toBe('failed');
    expect(failed?.failureStage).toBe('build');
    expect(failed?.promotedSha).toBeNull();
    expect(failed?.recoveryPath).toContain('integration branch was not promoted');
  });

  it('allows a fresh release after a failed one and keeps the target stable', async () => {
    const first = await beginRelease({ source: 'workflow' });
    await failRelease({ id: first.id, stage: 'verify', reason: 'tests failed' });
    const retried = await beginRelease({ source: 'workflow:retry' });
    expect(retried.phase).toBe('running');
    expect(retried.id).not.toBe(first.id);
    expect(retried.targetSha).toBe(INTEGRATION);
  });
});
