/**
 * Shared types for the Meta publishing adapters (Facebook Page, Threads).
 *
 * The Flow crosspost engine treats every channel identically. These types are
 * the small, explicit boundary between that engine and the two Meta APIs.
 */

export type MetaPublishPhase = 'container_created' | 'published';

export type MetaPublishResult = {
  ok: boolean;
  /** The channel is intentionally not published because it is not configured. */
  skipped?: boolean;
  /** The API may have accepted the request, but we could not confirm it. */
  uncertain?: boolean;
  externalId: string | null;
  externalUri: string | null;
  error?: string;
  /**
   * Safe, machine-readable diagnosis. Never contains the token or app secret.
   * Crosspost persistence uses it to mark a saved connection as needing
   * reauthorization instead of leaving a revoked token looking healthy.
   */
  errorCode?: string | null;
  phase?: MetaPublishPhase | null;
};

export type MetaResumeState = {
  externalId?: string | null;
  externalUri?: string | null;
  uncertain?: boolean;
  phase?: string | null;
};

export type MetaEnv = Record<string, string | undefined>;

/**
 * A server-resolved Page credential. The Flow crosspost engine passes this to
 * the Facebook adapter after opening the sealed token from
 * analytics_connections; it is never serialized to Flow metadata or the client.
 */
export type MetaPageCredentials = {
  pageId: string;
  accessToken: string;
};

export type MetaAdapterOptions = {
  fetch?: typeof fetch;
  env?: MetaEnv;
  resume?: MetaResumeState;
  credentials?: MetaPageCredentials | null;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
};
