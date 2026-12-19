/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  POSE_MIN_MS,
  desiredPose,
  initialPoseState,
  poseWaitMs,
  requestPose,
  tickPose,
} from '../poses';

describe('pose governor', () => {
  it('holds a pose for the minimum dwell and collapses a burst', () => {
    let state = initialPoseState(0, true);
    state = requestPose(state, 'laughing', 1_000);
    expect(state.current).toBe('listening');
    expect(state.pending).toBe('laughing');
    state = requestPose(state, 'polishing', 1_500);
    expect(state.pending).toBe('laughing'); // lower priority does not replace
    state = tickPose(state, POSE_MIN_MS - 1);
    expect(state.current).toBe('listening');
    state = tickPose(state, POSE_MIN_MS);
    expect(state.current).toBe('laughing');
    expect(state.pending).toBeNull();
  });

  it('never loses an urgent pose in the collapse', () => {
    let state = initialPoseState(0, true);
    state = requestPose(state, 'polishing', 500);
    state = requestPose(state, 'warning', 600);
    expect(state.pending).toBe('warning');
    expect(poseWaitMs(state, 600)).toBe(POSE_MIN_MS - 600);
  });

  it('applies immediately after the dwell and cancels pending on re-request', () => {
    let state = initialPoseState(0, true);
    state = requestPose(state, 'sad', POSE_MIN_MS + 1);
    expect(state.current).toBe('sad');
    state = requestPose(state, 'laughing', POSE_MIN_MS + 100);
    expect(state.pending).toBe('laughing');
    state = requestPose(state, 'sad', POSE_MIN_MS + 200);
    expect(state.pending).toBeNull();
  });
});

describe('desiredPose', () => {
  const base = {
    awake: true,
    thinking: false,
    limited: false,
    pieroLine: null,
    greeted: false,
    warned: false,
    idleStep: 0,
  };

  it('sleeps in an empty room and thinks while generating', () => {
    expect(desiredPose({ ...base, awake: false })).toBe('sleeping');
    expect(desiredPose({ ...base, thinking: true })).toBe('thinking');
  });

  it('greets, warns and reacts to his own line', () => {
    expect(desiredPose({ ...base, greeted: true })).toBe('waving');
    expect(desiredPose({ ...base, warned: true, greeted: true })).toBe('warning');
    expect(desiredPose({ ...base, pieroLine: 'Ха, хорошая шутка' })).toBe('laughing');
    expect(desiredPose({ ...base, pieroLine: 'Грустно сегодня' })).toBe('sad');
    expect(desiredPose({ ...base, pieroLine: 'Садись, налью' })).toBe('listening');
  });

  it('rotates idle choreography when nothing happens', () => {
    const poses = [0, 1, 2, 3, 4].map((idleStep) => desiredPose({ ...base, idleStep }));
    expect(new Set(poses).size).toBeGreaterThan(3);
  });
});
