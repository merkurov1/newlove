#!/usr/bin/env node
/**
 * Configure the Pierrot Telegram bot through the Bot API.
 *
 * Run locally with server-side env variables. The script never prints or
 * accepts the bot token as a command-line argument, and it never changes a
 * webhook. Webhook re-registration is a separate, explicit owner action.
 *
 * The Bot API can configure the menu button, commands and descriptions. It
 * cannot configure the Main Mini App: that is a BotFather-only setting (name,
 * URL, short name, icon and previews). The script reports this explicitly so it
 * is never mistaken for a Main Mini App deployment.
 */

const TOKEN = process.env.PIERROT_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://www.merkurov.love'
).replace(/\/+$/, '');
const MINI_APP_URL = process.env.TELEGRAM_MINI_APP_URL || `${APP_URL}/lobby`;

const SHORT_DESCRIPTION =
  "Meet Pierrot, Anton Merkurov's digital assistant. Explore art, ideas, projects and Flow on merkurov.love.";

if (!TOKEN) {
  console.error('PIERROT_BOT_TOKEN (or TELEGRAM_BOT_TOKEN) is not set.');
  process.exit(1);
}

function ownerId() {
  const direct = process.env.PIERROT_OWNER_TELEGRAM_ID || process.env.MY_TELEGRAM_ID;

  if (direct && /^\d+$/.test(direct.trim())) return direct.trim();

  return (
    (process.env.TELEGRAM_ALLOWED_USER_IDS || '')
      .split(',')
      .map((value) => value.trim())
      .find((value) => /^\d+$/.test(value)) || null
  );
}

const PUBLIC_COMMANDS = [
  { command: 'start', description: 'Open Pierrot' },
  { command: 'help', description: 'Show help and commands' },
  { command: 'privacy', description: 'Memory and storage in this chat' },
  { command: 'delete', description: 'Delete saved history and memory' },
  { command: 'memory', description: 'What Pierrot remembers here' },
  { command: 'flow', description: 'Publish directly to Flow (owner)' },
  { command: 'cancel', description: 'Leave the current Flow mode' },
];

const OWNER_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: 'status', description: 'Current human conversation' },
  { command: 'end', description: 'End the human conversation' },
  { command: 'human', description: 'Human presence commands' },
  { command: 'settings', description: 'Notification settings' },
];

async function api(method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok !== true) {
    throw new Error(
      `${method} failed: ${
        typeof data?.description === 'string' ? data.description : `HTTP ${response.status}`
      }`
    );
  }

  return data.result;
}

async function main() {
  const owner = ownerId();
  const me = await api('getMe', {});

  // Bot API 9.x settings. This enables inline and guest entry points while
  // explicitly keeping Group Privacy Mode (can_read_all_group_messages=false)
  // and private-chat topics. Settings that the current API server does not
  // support are reported for manual BotFather configuration; they never abort
  // the rest of the setup.
  const settings = {
    supports_inline_queries: true,
    inline_query_placeholder: 'Ask Pierrot…',
    supports_guest_queries: true,
    can_join_groups: true,
    // Never disable privacy mode. The bot only receives commands, mentions and
    // replies in groups and never reads the whole group history.
    can_read_all_group_messages: false,
    has_topics_enabled: true,
    allows_users_to_create_topics: true,
    has_topic_sidebar: true,
  };
  let settingsApplied = false;

  try {
    await api('setMySettings', settings);
    settingsApplied = true;
  } catch (error) {
    console.warn(
      `setMySettings is not available on this Bot API server: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }

  await api('setMyDescription', {
    description: SHORT_DESCRIPTION,
    language_code: 'en',
  });
  await api('setMyShortDescription', {
    short_description: 'Pierrot — art, ideas and the world of Anton Merkurov.',
    language_code: 'en',
  });
  await api('setMyShortDescription', {
    short_description: 'Пьеро — искусство, идеи и мир Антона Меркурова.',
  });

  await api('setMyCommands', {
    commands: PUBLIC_COMMANDS,
    scope: { type: 'default' },
    language_code: 'en',
  });
  await api('setMyCommands', {
    commands: PUBLIC_COMMANDS,
    language_code: 'en',
  });

  if (owner) {
    await api('setMyCommands', {
      commands: OWNER_COMMANDS,
      scope: { type: 'chat', chat_id: Number(owner) },
      language_code: 'en',
    });
  }

  await api('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Open Pierrot',
      web_app: { url: MINI_APP_URL },
    },
  });

  let webhook = null;

  try {
    webhook = await api('getWebhookInfo', {});
  } catch (error) {
    console.warn(
      `getWebhookInfo failed: ${error instanceof Error ? error.message : 'unknown error'}`
    );
  }

  console.log(`Bot: @${me.username}`);
  console.log(
    `Settings: inline=${Boolean(me.supports_inline_queries)} guest=${Boolean(
      me.supports_guest_queries
    )} can_join_groups=${Boolean(me.can_join_groups)} privacy_mode=${
      me.can_read_all_group_messages === true ? 'OFF (WARNING)' : 'ON'
    } topics=${Boolean(me.has_topics_enabled)} topic_sidebar=${Boolean(me.has_topic_sidebar)}`
  );
  console.log(
    settingsApplied
      ? 'Bot API settings applied (inline, guest, groups, private topics, privacy mode preserved).'
      : 'Bot API settings were not applied; configure the same values in BotFather manually.'
  );
  console.log('Menu Button configured. This script does not change the webhook.');

  if (webhook) {
    console.log(`Webhook: ${webhook.url || '(not registered)'}`);
    console.log(`Pending updates: ${webhook.pending_update_count ?? 0}`);
    console.log(
      `Allowed updates: ${
        Array.isArray(webhook.allowed_updates) && webhook.allowed_updates.length > 0
          ? webhook.allowed_updates.join(', ')
          : 'default set (all update types except opt-in ones)'
      }`
    );
    if (webhook.last_error_message) {
      console.warn(`Last webhook error: ${webhook.last_error_message}`);
    }
  }

  const requiredUpdates = ['message', 'inline_query', 'guest_message'];
  const allowed = Array.isArray(webhook?.allowed_updates) ? webhook.allowed_updates : null;
  if (allowed && requiredUpdates.some((type) => !allowed.includes(type))) {
    console.warn(
      `Webhook allowed_updates is missing one of: ${requiredUpdates.join(', ')}. Update it explicitly; this script does not re-register the webhook.`
    );
  }
  console.log(
    'Main Mini App (URL, short name, icon, previews) is a separate BotFather setting and was not changed.'
  );
  console.log(`Menu Button URL: ${MINI_APP_URL}`);
  console.log(
    owner
      ? `Owner commands registered for chat ${owner}.`
      : 'Owner chat id not found; owner-only commands were not registered.'
  );

  if (!settingsApplied) {
    console.log(
      [
        'Manual BotFather checklist:',
        '1. /mybots → @PierrotAi_bot → Bot Settings → Inline Mode → Enable.',
        '2. Bot Settings → Group Privacy → keep enabled.',
        '3. Bot Settings → Topics in private chats → enable and allow users to create topics.',
        '4. Bot Settings → Guest Mode → enable (if the entry is present).',
      ].join('\n')
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Telegram setup failed.');
  process.exit(1);
});
