import { supabase } from '@/lib/supabase-browser';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';

export type TempleEventType =
  | 'VIGIL' | 'VIGIL_SPARK' | 'ASH' | 'ABSOLUTION' | 'TRIBUTE'
  | 'MODAL_OPEN' | 'INTENSITY' | 'CAST' | 'WHISPER' | 'MEDITATION'
  | 'SILENCE' | 'HEARTANDANGEL';

interface LogParams {
  event_type: TempleEventType;
  message?: string;
  author?: string;
  metadata?: Record<string, unknown>;
  /**
   * Optional server-validated idempotency key. Absolution uses it so retries
   * and repeated taps cannot add a second public completion signal.
   */
  completionKey?: string;
  /**
   * Signed Telegram session token used only when there is no Supabase access
   * token. `/api/temple_logs` verifies it; it is never treated as a name.
   */
  bearerToken?: string | null;
}

export async function logTempleEvent({
  event_type,
  message = '',
  author,
  metadata = {},
  completionKey,
  bearerToken
}: LogParams) {
  // Prefer the author explicitly derived by the ritual. localStorage is only
  // a fallback for callers that do not have a live identity yet.
  const resolvedAuthor =
    typeof window !== 'undefined'
      ? author || localStorage.getItem('temple_user') || 'Pilgrim'
      : author || 'Pilgrim';

  try {
    const { data: { session } } = await supabase.auth.getSession();
    const authToken = session?.access_token || bearerToken || null;
    const response = await fetch('/api/temple_logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
      },
      keepalive: true,
      body: JSON.stringify({
        event_type,
        message,
        author: resolvedAuthor,
        ...(completionKey ? { completion_key: completionKey } : {}),
        // Explicit local consent only. Without it the server stores an
        // anonymous public trace even if a display name is available.
        show_identity: readPublicIdentityPreference(),
        metadata: {
          client: 'web_app',
          timestamp: new Date().toISOString(),
          // Coarse, allowlisted page path; the server drops query strings and
          // unknown paths before storing an analytics event.
          path:
            typeof window !== 'undefined'
              ? window.location.pathname
              : undefined,
          ...metadata
        }
      })
    });
    if (!response.ok) {
      console.error(`Temple log request failed (${response.status})`);
      return false;
    }
    const result = await response.json().catch(() => null);
    return result?.ok === true;
  } catch (error) {
    console.error('Temple log error:', error);
    return false;
  }
}
