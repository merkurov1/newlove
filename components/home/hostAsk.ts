/**
 * Live question for the homepage host panel.
 *
 * One short question, one short answer: no history is sent, so the panel
 * stays a host at the door rather than a second copy of the global chat.
 * Any failure (network, timeout, 429, empty reply) returns null and the
 * caller falls back to the existing keyword routing.
 */

export const HOST_QUESTION_MAX_LENGTH = 240;
export const HOST_ANSWER_TIMEOUT_MS = 12_000;
const HOST_ANSWER_MAX_LENGTH = 600;

export type HostAction = {
  label: string;
  href: string;
  external: boolean;
};

export type HostAnswer = {
  text: string;
  /** The single next step from the reply, if it carried one. */
  action: HostAction | null;
};

type FetchLike = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Internal paths and the one verified external contact route only. */
function safeAction(label: unknown, href: unknown): HostAction | null {
  if (typeof label !== 'string' || typeof href !== 'string') return null;
  const text = label.trim().slice(0, 80);
  const target = href.trim();
  if (!text || !target) return null;
  if (/^\/[A-Za-z0-9\-._~/#?=&%]*$/.test(target) && !target.startsWith('//')) {
    return { label: text, href: target, external: false };
  }
  if (/^https:\/\/wa\.me\/\d+$/.test(target)) {
    return { label: text, href: target, external: true };
  }
  return null;
}

function actionFromPayload(payload: Record<string, unknown>): HostAction | null {
  const cta = payload.cta;
  if (cta && typeof cta === 'object') {
    const action = safeAction(
      (cta as Record<string, unknown>).label,
      (cta as Record<string, unknown>).href
    );
    if (action) return action;
  }
  const links = payload.links;
  if (Array.isArray(links)) {
    for (const link of links) {
      if (!link || typeof link !== 'object') continue;
      const action = safeAction(
        (link as Record<string, unknown>).label,
        (link as Record<string, unknown>).href
      );
      if (action) return action;
    }
  }
  return null;
}

/**
 * Plain text for the small panel: markdown links collapse to their label,
 * the first internal link becomes the action when the API sent no CTA.
 */
export function parseHostAnswer(payload: unknown): HostAnswer | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.reply !== 'string') return null;

  let action = actionFromPayload(record);
  const text = record.reply
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => {
      if (!action) action = safeAction(label, href);
      return label;
    })
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, HOST_ANSWER_MAX_LENGTH);

  if (!text) return null;
  return { text, action };
}

export async function askPierrotHost(
  question: string,
  fetchFn: FetchLike = fetch as FetchLike,
  timeoutMs: number = HOST_ANSWER_TIMEOUT_MS
): Promise<HostAnswer | null> {
  const message = question.trim().slice(0, HOST_QUESTION_MAX_LENGTH);
  if (!message) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn('/api/pierrot-web', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        mode: 'site',
        stream: false,
        context: { pathname: '/' },
      }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return parseHostAnswer(await response.json().catch(() => null));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
