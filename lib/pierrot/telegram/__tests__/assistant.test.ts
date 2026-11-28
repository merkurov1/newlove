/** @jest-environment node */

import { describe, expect, it, jest } from '@jest/globals';
import type { PierrotModelResult } from '@/lib/pierrot/model';
import { runTelegramAssistantTurn } from '../assistant';
import type {
  TelegramAssistantMessage,
  TelegramAssistantProfile,
  TelegramAssistantStore,
} from '../store';

function modelResult(reply: string): PierrotModelResult {
  return {
    reply,
    provider: 'deepseek',
    model: 'deepseek-chat',
    latencyMs: 10,
    fallbackUsed: false,
    finishReason: 'stop',
    usage: null,
    attempts: [],
  };
}

function createStore() {
  const histories = new Map<string, TelegramAssistantMessage[]>();
  const memories = new Map<string, string[]>();
  const enabled = new Map<string, boolean>();

  const store: TelegramAssistantStore = {
    async ensureProfile(input): Promise<TelegramAssistantProfile> {
      return {
        id: input.scopeKey === 'private' ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222',
        telegramUserId: input.telegramUserId,
        scopeKey: input.scopeKey,
        displayName: null,
        memoryEnabled: enabled.get(input.scopeKey) ?? true,
        historyEnabled: true,
      };
    },
    async loadHistory(profileId) {
      return [...(histories.get(profileId) ?? [])];
    },
    async appendMessage(input) {
      const list = histories.get(input.profileId) ?? [];
      list.push({ role: input.role, content: input.content });
      histories.set(input.profileId, list);
    },
    async setMemoryEnabled(profileId, value) {
      enabled.set(profileId, value);
    },
    async setHistoryEnabled() {
      // History consent is exercised by the route-level /privacy command.
    },
    async listMemories(profileId) {
      return (memories.get(profileId) ?? []).map((content, index) => ({
        id: String(index + 1),
        content,
        updatedAt: null,
      }));
    },
    async rememberMemory(profileId, content) {
      const list = memories.get(profileId) ?? [];
      list.push(content);
      memories.set(profileId, list);
    },
    async updateLatestMemory() {
      return false;
    },
    async forgetMemory(profileId) {
      memories.set(profileId, []);
      return 1;
    },
    async buildMemoryContext(profileId) {
      const list = memories.get(profileId) ?? [];
      return list.length ? `PERSONAL_MEMORY\n1. ${list[0]}` : null;
    },
    async clearProfileData(profileId) {
      histories.delete(profileId);
      memories.delete(profileId);
    },
  };

  return { store, histories, memories };
}

const DM_PROFILE: TelegramAssistantProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  telegramUserId: 111,
  scopeKey: 'private',
  displayName: null,
  memoryEnabled: true,
  historyEnabled: true,
};

const GROUP_PROFILE: TelegramAssistantProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  telegramUserId: 111,
  scopeKey: 'group:-100',
  displayName: null,
  memoryEnabled: true,
  historyEnabled: true,
};

describe('multi-user Telegram assistant turn', () => {
  it('loads only the explicit profile history and sends the contextual prompt', async () => {
    const { store, histories } = createStore();
    histories.set(DM_PROFILE.id, [{ role: 'user', content: 'DM secret' }]);
    histories.set(GROUP_PROFILE.id, [{ role: 'user', content: 'Group message' }]);

    const generate = jest.fn(async (systemPrompt: string) => {
      expect(systemPrompt).toContain('TELEGRAM_REPLY_CONTEXT');
      expect(systemPrompt).toContain('fact-check');
      expect(systemPrompt).toContain('Referenced claim');
      expect(systemPrompt).toContain('This is a group chat');
      return modelResult('Answer');
    });

    const result = await runTelegramAssistantTurn({
      profile: GROUP_PROFILE,
      message: 'is this true?',
      messageId: 'tgu_12345678',
      store,
      contextPrompt:
        'TELEGRAM_REPLY_CONTEXT\nTASK: fact-check the referenced message\nMESSAGE:\nReferenced claim',
      groupContext: true,
      dependencies: { generate },
    });

    expect(result.reply).toBe('Answer');
    expect(histories.get(GROUP_PROFILE.id)?.map((turn) => turn.content)).toEqual([
      'Group message',
      'is this true?',
      'Answer',
    ]);
    expect(histories.get(DM_PROFILE.id)).toEqual([{ role: 'user', content: 'DM secret' }]);
  });

  it('writes explicit memory commands to the current scope only', async () => {
    const { store, memories } = createStore();

    const result = await runTelegramAssistantTurn({
      profile: DM_PROFILE,
      message: 'Запомни, что меня зовут Анна',
      messageId: 'tgu_memory1',
      store,
      dependencies: {
        generate: async () => modelResult('should not be called'),
      },
    });

    expect(result.provider).toBe('system');
    expect(memories.get(DM_PROFILE.id)).toEqual(['меня зовут Анна']);
    expect(memories.get(GROUP_PROFILE.id)).toBeUndefined();
  });

  it('never reads another user memory when building the prompt', async () => {
    const { store, memories } = createStore();
    memories.set(GROUP_PROFILE.id, ['group-only fact']);
    memories.set(DM_PROFILE.id, ['private fact']);

    let prompt = '';
    await runTelegramAssistantTurn({
      profile: DM_PROFILE,
      message: 'what do you know?',
      messageId: 'tgu_memory2',
      store,
      dependencies: {
        generate: async (systemPrompt) => {
          prompt = systemPrompt;
          return modelResult('ok');
        },
      },
    });

    expect(prompt).toContain('private fact');
    expect(prompt).not.toContain('group-only fact');
  });

  it('does not write transcript rows when privacy consent is off', async () => {
    const { store, histories } = createStore();
    const disabledProfile = { ...DM_PROFILE, historyEnabled: false };

    await runTelegramAssistantTurn({
      profile: disabledProfile,
      message: 'do not store this',
      messageId: 'tgu_private_off',
      store,
      dependencies: { generate: async () => modelResult('Not stored') },
    });

    expect(histories.get(DM_PROFILE.id)).toBeUndefined();
  });
});
