/** @jest-environment node */

import {
  buildChannelRegistry,
  detectChannelIdentityMismatch,
  parseChannelTarget,
  parseTelegramChatId,
} from '../channels';

function registryRow(overrides: Record<string, unknown> = {}) {
  return {
    channel_key: 'unframed',
    telegram_chat_id: -1001111111111,
    username: 'unframed_am',
    role: 'unframed',
    bot_token_env: 'PIERROT_BOT_TOKEN',
    enabled: true,
    evidence: 'registry_table',
    ...overrides,
  };
}

describe('telegram channel registry', () => {
  it('parses only real numeric chat ids and usernames, never guesses', () => {
    expect(parseTelegramChatId('-1001111111111')).toBe(-1001111111111);
    expect(parseTelegramChatId('123456')).toBe(123456);
    expect(parseTelegramChatId('@unframed_am')).toBeNull();
    expect(parseTelegramChatId('not-an-id')).toBeNull();
    expect(parseChannelTarget('@unframed_am')).toMatchObject({
      chatId: null,
      username: 'unframed_am',
    });
    expect(parseChannelTarget('-1001111111111')).toMatchObject({
      chatId: -1001111111111,
      username: null,
    });
  });

  it('keeps unproven Flow and Vigil mappings explicitly unresolved', () => {
    const registry = buildChannelRegistry({
      env: {
        TELEGRAM_CHANNEL_ID: '-1009999999999',
        TEMPLE_CHANNEL_ID: '@heartandangel',
      } as NodeJS.ProcessEnv,
      rows: [],
      tableAvailable: false,
    });

    expect(registry.entries.main.username).toBe('merkurov_am');
    expect(registry.entries.main.resolution).toBe('username_only');
    expect(registry.entries.unframed.chatId).toBe(-1009999999999);
    expect(registry.entries.unframed.pinned).toBe(false);

    const diagnostic = detectChannelIdentityMismatch(registry);

    expect(diagnostic.status).toBe('unresolved');
    expect(diagnostic.loud).toBe(true);
    expect(diagnostic.message).toContain('NOT labelled UNFRAMED');
  });

  it('uses an independently pinned registry row and reports a matching id', () => {
    const registry = buildChannelRegistry({
      env: { TELEGRAM_CHANNEL_ID: '-1001111111111' } as NodeJS.ProcessEnv,
      rows: [registryRow()],
      tableAvailable: true,
    });

    const diagnostic = detectChannelIdentityMismatch(registry);

    expect(registry.entries.unframed.pinned).toBe(true);
    expect(registry.entries.unframed.chatId).toBe(-1001111111111);
    expect(diagnostic.status).toBe('ok');
    expect(diagnostic.loud).toBe(false);
  });

  it('reports a loud mismatch instead of silently relabelling Telegram', () => {
    const registry = buildChannelRegistry({
      env: { TELEGRAM_CHANNEL_ID: '-1009999999999' } as NodeJS.ProcessEnv,
      rows: [registryRow()],
      tableAvailable: true,
    });

    const diagnostic = detectChannelIdentityMismatch(registry);

    expect(diagnostic.status).toBe('mismatch');
    expect(diagnostic.loud).toBe(true);
    expect(diagnostic.message).toContain('CHANNEL IDENTITY MISMATCH');
    expect(diagnostic.message).toContain('-1009999999999');
    expect(diagnostic.message).toContain('-1001111111111');
  });

  it('compares usernames when both sides are usernames', () => {
    const registry = buildChannelRegistry({
      env: { TELEGRAM_CHANNEL_ID: '@unframed_am' } as NodeJS.ProcessEnv,
      rows: [registryRow({ telegram_chat_id: null, username: 'unframed_am' })],
      tableAvailable: true,
    });

    expect(detectChannelIdentityMismatch(registry).status).toBe('ok');
  });

  it('stores token environment-variable names only', () => {
    const registry = buildChannelRegistry({
      env: {
        PIERROT_BOT_TOKEN: 'secret-value-that-must-never-appear',
        TEMPLE_BOT_TOKEN: 'another-secret',
      } as NodeJS.ProcessEnv,
      rows: [],
    });

    const serialized = JSON.stringify(registry);

    expect(serialized).not.toContain('secret-value');
    expect(serialized).not.toContain('another-secret');
    expect(registry.entries.unframed.tokenEnvName).toBe('PIERROT_BOT_TOKEN');
    expect(registry.entries.heart_and_angel.tokenEnvName).toBe('TEMPLE_BOT_TOKEN');
  });
});
