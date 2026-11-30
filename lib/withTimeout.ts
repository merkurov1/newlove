/**
 * Resolves with `promise`, or rejects after `timeoutMs`.
 *
 * A dependency (for example Supabase) can accept a request and then never
 * answer while a project is under load. Bounding the wait keeps a public page
 * or API route from hanging past the platform deadline. The losing promise is
 * observed so a late rejection cannot become an unhandled rejection.
 */
export function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  const guarded = Promise.resolve(promise);
  guarded.catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([guarded, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
