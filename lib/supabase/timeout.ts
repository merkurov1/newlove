/**
 * Shared upper bound for a single PostgREST request.
 *
 * A production build must never hold a static page open to the platform
 * deadline while Supabase is degraded. Runtime requests get a longer ceiling,
 * but still abort instead of hanging forever. An explicit per-call timeout
 * wins; SUPABASE_REQUEST_TIMEOUT_MS overrides the defaults.
 */
export const SUPABASE_BUILD_REQUEST_TIMEOUT_MS = 8_000;
export const SUPABASE_RUNTIME_REQUEST_TIMEOUT_MS = 30_000;

export function resolveSupabaseRequestTimeoutMs(override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return Math.trunc(override);
  }

  const configured = Number(process.env.SUPABASE_REQUEST_TIMEOUT_MS);

  if (Number.isFinite(configured) && configured > 0) {
    return Math.trunc(configured);
  }

  return process.env.NEXT_PHASE === 'phase-production-build'
    ? SUPABASE_BUILD_REQUEST_TIMEOUT_MS
    : SUPABASE_RUNTIME_REQUEST_TIMEOUT_MS;
}
