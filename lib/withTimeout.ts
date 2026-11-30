/**
 * Resolves with `promise`, or rejects after `timeoutMs`.
 *
 * A dependency (for example Supabase) can accept a request and then never
 * answer while a project is under load. Bounding the wait keeps a public page
 * or API route from hanging past the platform deadline. The losing promise is
 * observed so a late rejection cannot become an unhandled rejection.
 *
 * This helper only bounds *waiting*. It cannot cancel the underlying promise
 * by itself. Callers that own an AbortController must pass `onTimeout` and use
 * the same signal for the dependency (for example PostgREST's
 * `.abortSignal(signal)` or the client-level `db.timeout`). Otherwise the
 * original request can keep a database session open after this function has
 * already rejected.
 */
export type WithTimeoutOptions = {
  /**
   * Called once when the deadline expires, immediately before the timeout
   * rejection. Use it to abort the dependency's AbortSignal.
   */
  onTimeout?: () => void;
};

export function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  label: string,
  options: WithTimeoutOptions = {}
): Promise<T> {
  const guarded = Promise.resolve(promise);
  guarded.catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      try {
        options.onTimeout?.();
      } catch {
        // Aborting is best effort. The deadline still rejects below so the
        // caller never waits past its declared budget.
      }

      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([guarded, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
