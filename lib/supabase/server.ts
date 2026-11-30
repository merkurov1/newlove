// Canonical server-side Supabase client factory.
//
// Next.js 16 removed synchronous access to `cookies()`. This factory is async
// and uses the `getAll`/`setAll` cookie adapter required by `@supabase/ssr`.
//
// Service-role clients never read or persist request cookies, so a user's anon
// session can never be attached to a privileged client.

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

type CookieToSet = { name: string; value: string; options?: CookieOptions };

type ServerClientOptions = {
  useServiceRole?: boolean;
  /** Abort a single PostgREST request instead of letting a slow DB pin it. */
  requestTimeoutMs?: number;
  /** Disable PostgREST retries for latency-sensitive reads. */
  retry?: boolean;
};

function defaultRequestTimeoutMs(): number {
  const configured = Number(process.env.SUPABASE_REQUEST_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured > 0) return configured;

  // A production build must never hold a static page open for the platform
  // deadline. Runtime requests get a longer ceiling; build-time reads abort
  // quickly and the page renders its documented empty/partial state.
  return process.env.NEXT_PHASE === 'phase-production-build' ? 8_000 : 30_000;
}

function dbOptions(options: ServerClientOptions) {
  const db: { timeout?: number; retry?: boolean } = {};

  db.timeout =
    options.requestTimeoutMs && options.requestTimeoutMs > 0
      ? options.requestTimeoutMs
      : defaultRequestTimeoutMs();

  if (options.retry !== undefined) db.retry = options.retry;

  return { db };
}

export async function createClient(options: ServerClientOptions = {}) {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  if (!supabaseUrl) {
    throw new Error('Missing env var: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL');
  }

  if (options.useServiceRole) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (!serviceKey) {
      throw new Error(
        'Missing env var: SUPABASE_SERVICE_ROLE_KEY (required for service role)'
      );
    }

    return createServerClient(supabaseUrl, serviceKey, {
      cookies: {
        getAll: () => [],
        setAll: () => {
          /* no-op for service role */
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      ...dbOptions(options),
    });
  }

  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (!anonKey) {
    throw new Error('Missing env var: NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set({ name, value, ...options });
          });
        } catch {
          // Server Components cannot write cookies. Session refresh is handled
          // by the proxy/middleware and by Server Actions/Route Handlers.
        }
      },
    },
    ...dbOptions(options),
  });
}
