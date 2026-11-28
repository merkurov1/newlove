/**
 * Channel registry for the Telegram ecosystem.
 *
 * The registry stores chat identity only:
 * - a numeric Telegram chat id when it is independently proven;
 * - a public username when that is all the evidence supports;
 * - the *name* of the bot token environment variable, never its value.
 *
 * The code never guesses a numeric id. A missing or unverifiable mapping stays
 * explicitly `unresolved`, and consumers must not relabel generic Telegram
 * delivery as UNFRAMED or Heart & Angel.
 */

export const TELEGRAM_CHANNELS_TABLE = 'telegram_channels';

export const ECOSYSTEM_CHANNEL_KEYS = ['main', 'unframed', 'heart_and_angel'] as const;

export type EcosystemChannelKey = (typeof ECOSYSTEM_CHANNEL_KEYS)[number];
export type EcosystemChannelRole = EcosystemChannelKey | 'group';

export type ChannelEvidence =
  | 'registry_table'
  | 'env_config'
  | 'code_default'
  | 'public_preview'
  | 'none';

export type ChannelResolution = 'resolved' | 'username_only' | 'unresolved';

export type ChannelRegistryEntry = {
  key: EcosystemChannelKey;
  label: string;
  role: EcosystemChannelRole;
  /** Numeric Telegram chat id, or null when not proven. */
  chatId: number | null;
  /** Public username without the leading @, or null. */
  username: string | null;
  /** Raw configured target (numeric id or username) from the source. */
  target: string | null;
  /** Environment variable *name* only. It never contains a token value. */
  tokenEnvName: string | null;
  resolution: ChannelResolution;
  evidence: ChannelEvidence;
  /** True only when the identity comes from the independent registry table. */
  pinned: boolean;
  note: string | null;
};

export type ChannelRegistry = {
  entries: Record<EcosystemChannelKey, ChannelRegistryEntry>;
  configuredFlowTarget: string | null;
  tableAvailable: boolean;
};

export type ChannelRegistryRow = {
  channel_key?: unknown;
  telegram_chat_id?: unknown;
  username?: unknown;
  role?: unknown;
  bot_token_env?: unknown;
  enabled?: unknown;
  evidence?: unknown;
};

export type ChannelIdentityDiagnostic = {
  status: 'ok' | 'mismatch' | 'unresolved';
  loud: boolean;
  message: string;
  configured: string | null;
  registered: string | null;
  registeredEvidence: ChannelEvidence;
};

export const MAIN_CHANNEL_USERNAME = 'merkurov_am';
export const DEFAULT_VIGIL_CHANNEL_USERNAME = 'heartandangel';

export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value
    .trim()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/t\.me\//i, '');

  if (!trimmed || trimmed.includes('/') || /\s/.test(trimmed)) return null;

  return /^[a-z][a-z0-9_]{2,63}$/i.test(trimmed) ? trimmed : null;
}

export function parseTelegramChatId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value !== 0 ? value : null;
  }

  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  if (!/^-?\d+$/.test(trimmed)) return null;

  const parsed = Number(trimmed);

  if (!Number.isSafeInteger(parsed) || parsed === 0) return null;

  return parsed;
}

export function parseChannelTarget(value: unknown): {
  raw: string | null;
  chatId: number | null;
  username: string | null;
} {
  if (typeof value !== 'string' || !value.trim()) {
    return { raw: null, chatId: null, username: null };
  }

  const raw = value.trim();
  const chatId = parseTelegramChatId(raw);

  if (chatId !== null) return { raw, chatId, username: null };

  const username = normalizeUsername(raw);

  return { raw, chatId: null, username };
}

export function readFlowChannelTarget(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env.TELEGRAM_CHANNEL_ID || env.PIERROT_CHANNEL_ID || env.OSIRIS_CHANNEL_ID;

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function readVigilChannelTarget(env: NodeJS.ProcessEnv = process.env): string | null {
  const value =
    env.TEMPLE_CHANNEL_ID || env.HEART_AND_ANGEL_CHANNEL_ID || `@${DEFAULT_VIGIL_CHANNEL_USERNAME}`;

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Environment variable name only. */
export function readFlowTokenEnvName(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PIERROT_BOT_TOKEN) return 'PIERROT_BOT_TOKEN';
  if (env.OSIRIS_BOT_TOKEN) return 'OSIRIS_BOT_TOKEN';
  if (env.TELEGRAM_BOT_TOKEN) return 'TELEGRAM_BOT_TOKEN';

  return 'PIERROT_BOT_TOKEN';
}

function entryFor(
  key: EcosystemChannelKey,
  label: string,
  input: {
    target: string | null;
    tokenEnvName: string;
    evidence: ChannelEvidence;
    pinned: boolean;
    note: string | null;
    allowUsernameResolution?: boolean;
  }
): ChannelRegistryEntry {
  const parsed = parseChannelTarget(input.target);
  const resolution: ChannelResolution =
    parsed.chatId !== null
      ? 'resolved'
      : parsed.username !== null && input.allowUsernameResolution !== false
        ? 'username_only'
        : 'unresolved';

  return {
    key,
    label,
    role: key,
    chatId: parsed.chatId,
    username: parsed.username,
    target: parsed.raw,
    tokenEnvName: input.tokenEnvName,
    resolution,
    evidence: parsed.raw ? input.evidence : 'none',
    pinned: input.pinned,
    note: input.note,
  };
}

function registryRowFor(
  rows: readonly ChannelRegistryRow[],
  key: EcosystemChannelKey
): ChannelRegistryRow | null {
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (row.channel_key !== key) continue;
    if (row.enabled === false) continue;
    return row;
  }

  return null;
}

function targetFromRegistryRow(row: ChannelRegistryRow | null): string | null {
  if (!row) return null;

  const numeric = parseTelegramChatId(row.telegram_chat_id);
  if (numeric !== null) return String(numeric);

  const username = normalizeUsername(row.username);
  return username ? `@${username}` : null;
}

/**
 * Builds the registry from the independent DB table when present, with the
 * existing environment contract as a fallback. The fallback proves what the
 * code is configured to use; it does not prove which channel the id points at.
 */
export function buildChannelRegistry(
  input: {
    env?: NodeJS.ProcessEnv;
    rows?: readonly ChannelRegistryRow[] | null;
    tableAvailable?: boolean;
  } = {}
): ChannelRegistry {
  const env = input.env ?? process.env;
  const rows = input.rows ?? [];
  const tableAvailable = input.tableAvailable === true;
  const flowTarget = readFlowChannelTarget(env);
  const vigilTarget = readVigilChannelTarget(env);

  const mainRow = registryRowFor(rows, 'main');
  const unframedRow = registryRowFor(rows, 'unframed');
  const heartRow = registryRowFor(rows, 'heart_and_angel');

  const mainTarget = targetFromRegistryRow(mainRow) || `@${MAIN_CHANNEL_USERNAME}`;
  const unframedTarget = targetFromRegistryRow(unframedRow) || flowTarget;
  const heartTarget = targetFromRegistryRow(heartRow) || vigilTarget;

  const entries: Record<EcosystemChannelKey, ChannelRegistryEntry> = {
    main: entryFor('main', 'Art x Love x Money', {
      target: mainTarget,
      tokenEnvName: 'PIERROT_BOT_TOKEN',
      evidence: mainRow ? 'registry_table' : 'public_preview',
      pinned: Boolean(mainRow),
      note: mainRow
        ? null
        : 'Public preview evidence (@merkurov_am). Numeric chat id is not proven and is not needed for Stage 1.',
      allowUsernameResolution: true,
    }),
    unframed: entryFor('unframed', 'UNFRAMED', {
      target: unframedTarget,
      tokenEnvName: readFlowTokenEnvName(env),
      evidence: unframedRow ? 'registry_table' : flowTarget ? 'env_config' : 'none',
      pinned: Boolean(unframedRow),
      note: unframedRow
        ? null
        : 'Flow delivery target comes from TELEGRAM_CHANNEL_ID | PIERROT_CHANNEL_ID | OSIRIS_CHANNEL_ID. Without an independent registry row, it cannot be proven to be UNFRAMED.',
      allowUsernameResolution: Boolean(unframedRow),
    }),
    heart_and_angel: entryFor('heart_and_angel', 'Heart & Angel', {
      target: heartTarget,
      tokenEnvName: 'TEMPLE_BOT_TOKEN',
      evidence: heartRow
        ? 'registry_table'
        : vigilTarget
          ? env.TEMPLE_CHANNEL_ID || env.HEART_AND_ANGEL_CHANNEL_ID
            ? 'env_config'
            : 'code_default'
          : 'none',
      pinned: Boolean(heartRow),
      note: heartRow
        ? null
        : 'Vigil target comes from TEMPLE_CHANNEL_ID | HEART_AND_ANGEL_CHANNEL_ID | @heartandangel. A numeric id is only proven when the registry pins it.',
      allowUsernameResolution: Boolean(heartRow),
    }),
  };

  return {
    entries,
    configuredFlowTarget: flowTarget,
    tableAvailable,
  };
}

function sameUsername(left: string | null, right: string | null): boolean {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
}

/**
 * Compares the configured Flow target with the independently pinned registry
 * entry. This diagnostic never changes behaviour: a mismatch makes delivery
 * metrics unavailable instead of silently labelling them UNFRAMED.
 */
export function detectChannelIdentityMismatch(
  registry: ChannelRegistry
): ChannelIdentityDiagnostic {
  const configured = registry.configuredFlowTarget;
  const registered = registry.entries.unframed;

  if (!registered.pinned) {
    return {
      status: 'unresolved',
      loud: true,
      message:
        'CHANNEL IDENTITY UNVERIFIED: the configured Flow channel is not independently pinned in telegram_channels. Telegram delivery is NOT labelled UNFRAMED.',
      configured,
      registered: registered.target,
      registeredEvidence: registered.evidence,
    };
  }

  if (!configured) {
    return {
      status: 'unresolved',
      loud: true,
      message:
        'CHANNEL IDENTITY UNVERIFIED: no Flow channel is configured (TELEGRAM_CHANNEL_ID | PIERROT_CHANNEL_ID | OSIRIS_CHANNEL_ID is empty).',
      configured,
      registered: registered.target,
      registeredEvidence: registered.evidence,
    };
  }

  const configuredParsed = parseChannelTarget(configured);

  if (configuredParsed.chatId !== null && registered.chatId !== null) {
    if (configuredParsed.chatId === registered.chatId) {
      return {
        status: 'ok',
        loud: false,
        message: 'Channel identity verified: configured Flow chat id matches the registry.',
        configured,
        registered: registered.target,
        registeredEvidence: registered.evidence,
      };
    }

    return {
      status: 'mismatch',
      loud: true,
      message: `CHANNEL IDENTITY MISMATCH: configured Flow chat id ${configuredParsed.chatId} does not match registered UNFRAMED chat id ${registered.chatId}. Telegram delivery is NOT relabelled UNFRAMED.`,
      configured,
      registered: registered.target,
      registeredEvidence: registered.evidence,
    };
  }

  if (
    configuredParsed.username !== null &&
    registered.username !== null &&
    sameUsername(configuredParsed.username, registered.username)
  ) {
    return {
      status: 'ok',
      loud: false,
      message: 'Channel identity verified: configured Flow username matches the registry.',
      configured,
      registered: registered.target,
      registeredEvidence: registered.evidence,
    };
  }

  return {
    status: 'unresolved',
    loud: true,
    message:
      'CHANNEL IDENTITY UNVERIFIED: the configured Flow target and the registry use different identifier forms, so they cannot be compared without a Telegram lookup. Telegram delivery is NOT labelled UNFRAMED.',
    configured,
    registered: registered.target,
    registeredEvidence: registered.evidence,
  };
}
