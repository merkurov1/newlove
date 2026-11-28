/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createTelegramAssistantStore } from '../store';

const PROFILE_ID = '11111111-1111-4111-8111-111111111111';

function fakeClient(row: Record<string, unknown> | null) {
  const filters: Array<[string, unknown]> = [];
  const deleted: Array<{ table: string; filters: Array<[string, unknown]> }> = [];

  const selectChain = () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = (column: string, value: unknown) => {
      filters.push([column, value]);
      return chain;
    };
    chain.maybeSingle = async () => ({ data: row, error: null });
    chain.single = async () => ({ data: row, error: null });
    chain.order = () => chain;
    chain.limit = () => chain;
    return chain;
  };

  const client = {
    from: (table: string) => ({
      select: () => selectChain(),
      insert: () => ({
        select: () => selectChain(),
        single: async () => ({ data: row, error: null }),
      }),
      update: () => ({ eq: async () => ({ error: null }) }),
      delete: () => {
        const record = { table, filters };
        deleted.push(record);
        const chain: Record<string, unknown> = {};
        chain.eq = (column: string, value: unknown) => {
          filters.push([column, value]);
          return Promise.resolve({ error: null });
        };
        return chain;
      },
    }),
  } as unknown as SupabaseClient;

  return { client, filters, deleted };
}

describe('multi-user Telegram assistant store isolation', () => {
  it('resolves a profile by both Telegram user id and context scope', async () => {
    const { client, filters } = fakeClient({
      id: PROFILE_ID,
      telegram_user_id: 111,
      scope_key: 'group:-100',
      display_name: null,
      memory_enabled: true,
    });

    const store = createTelegramAssistantStore(client);
    const profile = await store.ensureProfile({ telegramUserId: 111, scopeKey: 'group:-100' });

    expect(profile.id).toBe(PROFILE_ID);
    expect(profile.scopeKey).toBe('group:-100');
    expect(filters).toContainEqual(['telegram_user_id', 111]);
    expect(filters).toContainEqual(['scope_key', 'group:-100']);
  });

  it('rejects malformed scopes and Telegram ids before any query', async () => {
    const { client } = fakeClient(null);
    const store = createTelegramAssistantStore(client);

    await expect(
      store.ensureProfile({ telegramUserId: 111, scopeKey: 'owner:all' })
    ).rejects.toThrow('Invalid Telegram assistant scope.');
    await expect(
      store.ensureProfile({ telegramUserId: -1, scopeKey: 'private' })
    ).rejects.toThrow('Invalid Telegram user id.');
  });

  it('deletes history and memory only for the explicit profile id', async () => {
    const { client, deleted } = fakeClient(null);
    const store = createTelegramAssistantStore(client);

    await store.clearProfileData(PROFILE_ID);

    expect(deleted.map((entry) => entry.table).sort()).toEqual([
      'pierrot_tg_memories',
      'pierrot_tg_messages',
    ]);
    for (const entry of deleted) {
      expect(entry.filters).toContainEqual(['profile_id', PROFILE_ID]);
    }
  });

  it('does not expose a cross-profile read method', () => {
    const { client } = fakeClient(null);
    const store = createTelegramAssistantStore(client);
    const prototypeKeys = Object.keys(store);

    expect(prototypeKeys).not.toContain('listProfiles');
    expect(prototypeKeys).not.toContain('readAll');
    expect(prototypeKeys).not.toContain('getOwner');
  });
});
