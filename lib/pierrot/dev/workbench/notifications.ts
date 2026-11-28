import { createHash } from 'node:crypto';

import { assertServerOnly } from '@/lib/serverOnly';
import { sendTelegramMessage } from '@/lib/telegram';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';
import { deleteSetting, getSetting, setSetting, tryClaimSetting } from './store';

assertServerOnly('lib/pierrot/dev/workbench/notifications');

/** A crashed sender's claim is recoverable after this window. */
export const DEV_NOTIFICATION_CLAIM_TTL_MS = 5 * 60 * 1000;

/**
 * `pierrot_dev_settings.key` is `TEXT PRIMARY KEY CHECK (length BETWEEN 1 AND 80)`.
 * A task-completed event key is 88 chars before the `notified:` prefix, so the
 * naive claim key was 97 chars and every insert was rejected by the database
 * check. That silently disabled owner notifications even after the priority
 * gate was removed. Long keys are therefore replaced by a deterministic digest
 * that is always inside the limit; short keys keep their readable form.
 */
export const DEV_NOTIFICATION_CLAIM_KEY_MAX = 80;

export function devNotificationClaimKey(eventKey: string): string {
  const readable = `notified:${eventKey}`;

  if (readable.length <= DEV_NOTIFICATION_CLAIM_KEY_MAX) return readable;

  return `notified:${createHash('sha256').update(readable).digest('hex')}`;
}

type NotificationClaim = {
  at?: unknown;
  status?: unknown;
};

type NotificationStore = {
  get: (key: string) => Promise<NotificationClaim | null>;
  claim: (key: string, value: NotificationClaim) => Promise<boolean>;
  release: (key: string) => Promise<void>;
  save: (key: string, value: NotificationClaim) => Promise<void>;
};

export type DevNotificationDeps = {
  send?: typeof sendTelegramMessage;
  store?: NotificationStore;
};

const defaultStore: NotificationStore = {
  get: (key) => getSetting<NotificationClaim | null>(key, null),
  claim: (key, value) => tryClaimSetting(key, value),
  release: (key) => deleteSetting(key),
  save: async (key, value) => {
    await setSetting(key, value);
  },
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function isStaleClaim(existing: NotificationClaim, nowMs: number): boolean {
  if (existing.status !== 'sending') return false;

  const at = typeof existing.at === 'string' ? Date.parse(existing.at) : Number.NaN;

  return !Number.isFinite(at) || nowMs - at >= DEV_NOTIFICATION_CLAIM_TTL_MS;
}

/**
 * Owner notifications for the engineering workbench.
 *
 * The existing Telegram notification channel is reused. Delivery is
 * deduplicated by the caller's event key: the claim is written before the
 * Telegram call, so a duplicate completion delivery or a retried request cannot
 * send twice. A failed send releases the claim so a later retry can still
 * deliver; a sender that crashes mid-send leaves a claim that expires after
 * five minutes instead of blocking notifications forever. Heartbeats never
 * call this helper.
 */
export async function notifyDevOwner(
  input: {
    eventKey: string;
    title: string;
    lines: string[];
    url?: string | null;
  },
  deps: DevNotificationDeps = {}
): Promise<boolean> {
  const owner = getNotificationOwnerId();
  if (!owner) {
    console.warn('[dev-notify] Skipped: no Telegram owner id is configured.');
    return false;
  }

  const key = devNotificationClaimKey(input.eventKey);
  const nowMs = Date.now();
  const store = deps.store ?? defaultStore;

  let existing: NotificationClaim | null = null;
  try {
    existing = await store.get(key);
  } catch {
    // If the dedupe store is unavailable, do not risk a notification storm.
    return false;
  }

  if (existing) {
    if (!isStaleClaim(existing, nowMs)) {
      // Already sent or currently being sent by another retry.
      return false;
    }

    // Recover a claim left behind by a sender that crashed before Telegram.
    await store.release(key);
  }

  const claimed = await store.claim(key, {
    status: 'sending',
    at: new Date(nowMs).toISOString(),
  });

  if (!claimed) return false;

  const text = [
    `<b>${escapeHtml(input.title)}</b>`,
    '',
    ...input.lines.map((line) => escapeHtml(line)),
    ...(input.url ? ['', escapeHtml(input.url)] : []),
  ]
    .join('\n')
    .slice(0, 4000);

  try {
    const sent = await (deps.send ?? sendTelegramMessage)(owner, text, {
      disableLinkPreview: true,
      timeoutMs: 8000,
    });

    if (!sent) {
      await store.release(key);
      return false;
    }
  } catch {
    await store.release(key);
    return false;
  }

  await store
    .save(key, {
      status: 'sent',
      at: new Date().toISOString(),
    })
    .catch(() => {});

  return true;
}
