/**
 * Pierrot's poses. He decides himself what to do — there are no pose
 * settings in the interface. The governor below is the anti-epilepsy rule:
 * a pose lives at least POSE_MIN_MS, requests arriving faster collapse into
 * one pending pose chosen by priority, and urgent poses (warning, waking)
 * are never lost in the collapse.
 */

export const BAR_POSES = [
  'sleeping',
  'waking',
  'waving',
  'listening',
  'thinking',
  'laughing',
  'sad',
  'pouring',
  'polishing',
  'watching-tv',
  'watching-dawn',
  'warning',
] as const;

export type BarPose = (typeof BAR_POSES)[number];

export const POSE_MIN_MS = 4_000;

const POSE_PRIORITY: Record<BarPose, number> = {
  warning: 100,
  waking: 90,
  waving: 80,
  thinking: 70,
  laughing: 60,
  sad: 60,
  listening: 50,
  pouring: 40,
  polishing: 30,
  'watching-tv': 30,
  'watching-dawn': 30,
  sleeping: 20,
};

export type PoseGovernorState = {
  current: BarPose;
  /** When the current pose started (ms epoch). */
  sinceMs: number;
  /** Collapsed next pose waiting for the minimum dwell, if any. */
  pending: BarPose | null;
};

export function initialPoseState(nowMs: number, awake: boolean): PoseGovernorState {
  return { current: awake ? 'listening' : 'sleeping', sinceMs: nowMs, pending: null };
}

/**
 * Ask for a pose. Applies immediately only if the current pose has lived
 * long enough; otherwise the request collapses into `pending`, keeping the
 * highest-priority one. Returns the (possibly unchanged) state.
 */
export function requestPose(
  state: PoseGovernorState,
  pose: BarPose,
  nowMs: number
): PoseGovernorState {
  if (pose === state.current) return state.pending ? { ...state, pending: null } : state;
  if (nowMs - state.sinceMs >= POSE_MIN_MS) {
    return { current: pose, sinceMs: nowMs, pending: null };
  }
  if (!state.pending || POSE_PRIORITY[pose] >= POSE_PRIORITY[state.pending]) {
    return { ...state, pending: pose };
  }
  return state;
}

/** Apply the pending pose once the minimum dwell has passed. */
export function tickPose(state: PoseGovernorState, nowMs: number): PoseGovernorState {
  if (!state.pending) return state;
  if (nowMs - state.sinceMs < POSE_MIN_MS) return state;
  return { current: state.pending, sinceMs: nowMs, pending: null };
}

/** Milliseconds until a pending pose may apply; null when nothing pending. */
export function poseWaitMs(state: PoseGovernorState, nowMs: number): number | null {
  if (!state.pending) return null;
  return Math.max(0, POSE_MIN_MS - (nowMs - state.sinceMs));
}

export type PoseSignals = {
  awake: boolean;
  thinking: boolean;
  limited: boolean;
  /** Latest Pierrot line, if it is fresh. */
  pieroLine: string | null;
  /** Someone just sat down / poked / arrived. */
  greeted: boolean;
  /** A report was just sent or moderation is happening. */
  warned: boolean;
  /** Idle choreography step, rotates when nothing else happens. */
  idleStep: number;
};

const IDLE_CHOREOGRAPHY: BarPose[] = [
  'polishing',
  'watching-tv',
  'pouring',
  'listening',
  'watching-dawn',
  'polishing',
  'listening',
];

const LAUGH_HINT = /(?:ха|сме|улыб|шут|весёл|весел|laugh|smile|joke)/iu;
const SAD_HINT = /(?:груст|печал|тоск|жаль|устал|тихо|sad|sorry|tired)/iu;

/** Decide the pose Pierrot wants right now, from the situation alone. */
export function desiredPose(signals: PoseSignals): BarPose {
  if (!signals.awake) return 'sleeping';
  if (signals.warned) return 'warning';
  if (signals.greeted) return 'waving';
  if (signals.thinking) return 'thinking';
  if (signals.pieroLine) {
    if (LAUGH_HINT.test(signals.pieroLine)) return 'laughing';
    if (SAD_HINT.test(signals.pieroLine)) return 'sad';
    return 'listening';
  }
  if (signals.limited) return 'polishing';
  const step = ((signals.idleStep % IDLE_CHOREOGRAPHY.length) + IDLE_CHOREOGRAPHY.length) %
    IDLE_CHOREOGRAPHY.length;
  return IDLE_CHOREOGRAPHY[step];
}
