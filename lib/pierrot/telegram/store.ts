import { assertServerOnly } from '@/lib/serverOnly';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

assertServerOnly('lib/pierrot/telegram/store');

import { buildPersonalAssistantMemoryContext } from '@/lib/pierrot/personalAssistant/prompt';

/**
 * Profile-scoped store for the multi-user Telegram assistant.
 *
 * One Telegram user id may have several independent profiles, one per context
 * (private DM, private topic, group, group topic). Every query filters on the
 * opaque profile UUID; there is no method that lists or joins profiles, and no
 * link to owner history, Brain, projects, analytics or the isolated
 * personal-assistant tables.
 */

export type TelegramAssistantProfile = {
  id: string;
  telegramUserId: number;
  scopeKey: string;
  displayName: string | null;
  memoryEnabled: boolean;
  historyEnabled: boolean;
};

export type TelegramAssistantMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type TelegramAssistantMemory = {
  id: string;
  content: string;
  updatedAt: string | null;
};

export type AppendMessageInput = {
  profileId: string;
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  language?: string | null;
  metadata?: Record<string, unknown>;
};

export type TelegramAssistantStore = {
  ensureProfile(input: {
    telegramUserId: number;
    scopeKey: string;
    displayName?: string | null;
  }): Promise<TelegramAssistantProfile>;
  loadHistory(profileId: string, limit: number): Promise<TelegramAssistantMessage[]>;
  appendMessage(input: AppendMessageInput): Promise<void>;
  setMemoryEnabled(profileId: string, enabled: boolean): Promise<void>;
  setHistoryEnabled(profileId: string, enabled: boolean): Promise<void>;
  listMemories(profileId: string): Promise<TelegramAssistantMemory[]>;
  rememberMemory(profileId: string, content: string, sourceMessageId: string): Promise<void>;
  updateLatestMemory(profileId: string, content: string): Promise<boolean>;
  forgetMemory(profileId: string, query: string | null): Promise<number>;
  buildMemoryContext(profileId: string): Promise<string | null>;
  clearProfileData(profileId: string): Promise<void>;
};

const PROFILE_TABLE = 'pierrot_tg_profiles';
const MESSAGE_TABLE = 'pierrot_tg_messages';
const MEMORY_TABLE = 'pierrot_tg_memories';

const MAX_MESSAGE_CHARS = 12_000;
const MAX_SCOPE_KEY_CHARS = 160;

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function requireProfileId(profileId: string): string {
  if (!isUuid(profileId)) throw new Error('Invalid Telegram assistant profile id.');
  return profileId;
}

function sanitizeTelegramUserId(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error('Invalid Telegram user id.');
  }
  return parsed;
}

function sanitizeScopeKey(value: unknown): string {
  const text = String(value || '').trim();
  const pattern =
    /^(?:private(?::t\d{1,16})?|group:-?\d{1,16}(?::t\d{1,16})?|inline:\d{1,16}|guest:-?\d{1,16})$/;

  if (!text || text.length > MAX_SCOPE_KEY_CHARS || !pattern.test(text) || text.includes('\u0000')) {
    throw new Error('Invalid Telegram assistant scope.');
  }
  return text;
}

function sanitizeMessageId(value: string): string {
  const trimmed = String(value || '')
    .trim()
    .slice(0, 160);
  if (!/^[A-Za-z0-9_.:-]{1,160}$/.test(trimmed)) {
    throw new Error('Invalid Telegram assistant message id.');
  }
  return trimmed;
}

function normalizeRole(value: unknown): 'user' | 'assistant' {
  return value === 'assistant' ? 'assistant' : 'user';
}

function normalizeContent(value: unknown): string {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, MAX_MESSAGE_CHARS);
}

function profileFromRow(row: Record<string, unknown>): TelegramAssistantProfile {
  return {
    id: String(row.id),
    telegramUserId: Number(row.telegram_user_id),
    scopeKey: String(row.scope_key),
    displayName: typeof row.display_name === 'string' ? row.display_name : null,
    memoryEnabled: row.memory_enabled !== false,
    historyEnabled: row.history_enabled !== false,
  };
}

export function createTelegramAssistantStore(client: SupabaseClient): TelegramAssistantStore {
  return {
    async ensureProfile(input): Promise<TelegramAssistantProfile> {
      const telegramUserId = sanitizeTelegramUserId(input.telegramUserId);
      const scopeKey = sanitizeScopeKey(input.scopeKey);
      const displayName = input.displayName
        ? String(input.displayName).replace(/\s+/g, ' ').trim().slice(0, 120)
        : null;

      const existing = await client
        .from(PROFILE_TABLE)
        .select('id, telegram_user_id, scope_key, display_name, memory_enabled, history_enabled')
        .eq('telegram_user_id', telegramUserId)
        .eq('scope_key', scopeKey)
        .maybeSingle();

      if (existing.error) throw existing.error;
      if (existing.data) return profileFromRow(existing.data as Record<string, unknown>);

      const inserted = await client
        .from(PROFILE_TABLE)
        .insert({
          telegram_user_id: telegramUserId,
          scope_key: scopeKey,
          display_name: displayName,
        })
        .select('id, telegram_user_id, scope_key, display_name, memory_enabled, history_enabled')
        .single();

      if (!inserted.error && inserted.data) {
        return profileFromRow(inserted.data as Record<string, unknown>);
      }

      // A concurrent first message may have created the row between the lookup
      // and the insert. Re-read instead of failing the turn.
      const raced = await client
        .from(PROFILE_TABLE)
        .select('id, telegram_user_id, scope_key, display_name, memory_enabled, history_enabled')
        .eq('telegram_user_id', telegramUserId)
        .eq('scope_key', scopeKey)
        .maybeSingle();

      if (raced.error) throw raced.error;
      if (raced.data) return profileFromRow(raced.data as Record<string, unknown>);

      throw inserted.error || new Error('Could not create Telegram assistant profile.');
    },

    async loadHistory(profileId: string, limit: number): Promise<TelegramAssistantMessage[]> {
      const id = requireProfileId(profileId);
      const bounded = Math.max(1, Math.min(50, Math.trunc(limit)));

      const { data, error } = await client
        .from(MESSAGE_TABLE)
        .select('role, content, created_at')
        .eq('profile_id', id)
        .order('created_at', { ascending: false })
        .limit(bounded);

      if (error) throw error;

      return (Array.isArray(data) ? data : [])
        .reverse()
        .map((row) => {
          const record = row as Record<string, unknown>;
          return {
            role: normalizeRole(record.role),
            content: normalizeContent(record.content),
          };
        })
        .filter((message) => Boolean(message.content));
    },

    async appendMessage(input: AppendMessageInput): Promise<void> {
      const profileId = requireProfileId(input.profileId);
      const content = normalizeContent(input.content);
      if (!content) return;

      const { error } = await client.from(MESSAGE_TABLE).upsert(
        {
          profile_id: profileId,
          message_id: sanitizeMessageId(input.messageId),
          role: normalizeRole(input.role),
          content,
          language: input.language || null,
          metadata: input.metadata || {},
        },
        { onConflict: 'profile_id,message_id', ignoreDuplicates: true }
      );

      if (error) throw error;
    },

    async setMemoryEnabled(profileId: string, enabled: boolean): Promise<void> {
      const id = requireProfileId(profileId);
      const { error } = await client
        .from(PROFILE_TABLE)
        .update({ memory_enabled: enabled, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
    },

    async setHistoryEnabled(profileId: string, enabled: boolean): Promise<void> {
      const id = requireProfileId(profileId);
      const { error } = await client
        .from(PROFILE_TABLE)
        .update({ history_enabled: enabled, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
    },

    async listMemories(profileId: string): Promise<TelegramAssistantMemory[]> {
      const id = requireProfileId(profileId);

      const { data, error } = await client
        .from(MEMORY_TABLE)
        .select('id, content, updated_at, created_at')
        .eq('profile_id', id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      return (Array.isArray(data) ? data : [])
        .map((row) => {
          const record = row as Record<string, unknown>;
          return {
            id: String(record.id),
            content: normalizeContent(record.content),
            updatedAt:
              typeof record.updated_at === 'string'
                ? record.updated_at
                : typeof record.created_at === 'string'
                  ? record.created_at
                  : null,
          };
        })
        .filter((memory) => Boolean(memory.content));
    },

    async rememberMemory(
      profileId: string,
      content: string,
      sourceMessageId: string
    ): Promise<void> {
      const id = requireProfileId(profileId);
      const normalized = normalizeContent(content);
      if (!normalized) return;

      const { error } = await client.from(MEMORY_TABLE).insert({
        profile_id: id,
        content: normalized,
        status: 'active',
        source_message_id: sanitizeMessageId(sourceMessageId),
      });

      if (error) throw error;
    },

    async updateLatestMemory(profileId: string, content: string): Promise<boolean> {
      const id = requireProfileId(profileId);
      const normalized = normalizeContent(content);
      if (!normalized) return false;

      const { data, error } = await client
        .from(MEMORY_TABLE)
        .select('id')
        .eq('profile_id', id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (!data || typeof (data as Record<string, unknown>).id !== 'string') return false;

      const memoryId = String((data as Record<string, unknown>).id);
      const { error: updateError } = await client
        .from(MEMORY_TABLE)
        .update({ content: normalized, updated_at: new Date().toISOString() })
        .eq('id', memoryId)
        .eq('profile_id', id);

      if (updateError) throw updateError;
      return true;
    },

    async forgetMemory(profileId: string, query: string | null): Promise<number> {
      const id = requireProfileId(profileId);
      const active = await client
        .from(MEMORY_TABLE)
        .select('id, content, created_at')
        .eq('profile_id', id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(200);

      if (active.error) throw active.error;

      const rows = (Array.isArray(active.data) ? active.data : []).map(
        (row) => row as Record<string, unknown>
      );
      const normalizedQuery = (query || '').replace(/\s+/g, ' ').trim().toLowerCase();

      const targets = normalizedQuery
        ? rows.filter((row) =>
            String(row.content || '')
              .toLowerCase()
              .includes(normalizedQuery)
          )
        : rows.slice(0, 1);

      if (targets.length === 0) return 0;

      const ids = targets.map((row) => String(row.id)).filter(Boolean);
      if (ids.length === 0) return 0;

      const { error } = await client
        .from(MEMORY_TABLE)
        .update({ status: 'forgotten', updated_at: new Date().toISOString() })
        .eq('profile_id', id)
        .in('id', ids);

      if (error) throw error;
      return ids.length;
    },

    async buildMemoryContext(profileId: string): Promise<string | null> {
      const id = requireProfileId(profileId);
      const { data, error } = await client
        .from(MEMORY_TABLE)
        .select('content, updated_at, created_at')
        .eq('profile_id', id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      const memories = (Array.isArray(data) ? data : [])
        .map((row) => {
          const record = row as Record<string, unknown>;
          return {
            content: normalizeContent(record.content),
            updatedAt:
              typeof record.updated_at === 'string'
                ? record.updated_at
                : typeof record.created_at === 'string'
                  ? record.created_at
                  : null,
          };
        })
        .filter((memory) => Boolean(memory.content));

      return buildPersonalAssistantMemoryContext(memories);
    },

    async clearProfileData(profileId: string): Promise<void> {
      const id = requireProfileId(profileId);

      const messages = await client.from(MESSAGE_TABLE).delete().eq('profile_id', id);
      if (messages.error) throw messages.error;

      const memories = await client.from(MEMORY_TABLE).delete().eq('profile_id', id);
      if (memories.error) throw memories.error;
    },
  };
}

export function createServiceRoleTelegramAssistantStore(): TelegramAssistantStore | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  const client = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return createTelegramAssistantStore(client);
}
