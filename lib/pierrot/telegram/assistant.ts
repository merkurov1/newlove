import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/pierrot/telegram/assistant');

import type OpenAI from 'openai';
import {
  buildWebEvidencePrompt,
  buildWebStatusPrompt,
  composeReplyWithWebSources,
} from '@/lib/knowledge/web/webContext';
import { decideWebSearch } from '@/lib/knowledge/web/searchDecision';
import { searchWebEvidence } from '@/lib/knowledge/web/exaSearch';
import type { WebSearchResult } from '@/lib/knowledge/web/types';
import { callPierrotModel, type PierrotModelResult } from '@/lib/pierrot/model';
import {
  PIERROT_RESPONSE_VERSION,
  type PierrotResponse,
  type PierrotSourceBlock,
} from '@/lib/pierrot/response/types';
import { parsePierrotResponse } from '@/lib/pierrot/response/schema';
import { buildPresentationResponseFromMarkdown } from '@/lib/pierrot/response/fromMarkdown';
import { detectAssistantLanguage, type AssistantLanguage } from '@/lib/pierrot/personalAssistant/language';
import { parsePersonalAssistantMemoryCommand } from '@/lib/pierrot/personalAssistant/memoryCommands';
import { buildPersonalAssistantSystemPrompt } from '@/lib/pierrot/personalAssistant/prompt';
import {
  memoryDisabled,
  memoryEnabled,
  memoryForgotten,
  memoryList,
  memoryRemembered,
  memoryUnavailable,
  memoryUpdated,
  privacyExplanation,
} from '@/lib/pierrot/personalAssistant/replies';
import type {
  TelegramAssistantMessage,
  TelegramAssistantProfile,
  TelegramAssistantStore,
} from './store';

export type TelegramAssistantDependencies = {
  searchWeb?: (input: { query: string }) => Promise<WebSearchResult>;
  generate?: (
    systemPrompt: string,
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[]
  ) => Promise<PierrotModelResult>;
};

export type TelegramAssistantTurnInput = {
  profile: TelegramAssistantProfile | null;
  message: string;
  messageId: string;
  store: TelegramAssistantStore | null;
  contextPrompt?: string | null;
  /** Group chats never write memory automatically; explicit commands still work. */
  groupContext?: boolean;
  dependencies?: TelegramAssistantDependencies;
};

export type TelegramAssistantTurnResult = {
  reply: string;
  provider: string;
  model: string | null;
  language: AssistantLanguage;
  searchedWeb: boolean;
  rich: PierrotResponse | null;
};

const MAX_HISTORY_TURNS = 20;
const MAX_REPLY_CHARS = 12_000;

function toModelMessages(
  history: TelegramAssistantMessage[],
  message: string
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  return [
    ...history.slice(-MAX_HISTORY_TURNS).map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    { role: 'user' as const, content: message },
  ];
}

async function safeAppend(
  store: TelegramAssistantStore | null,
  input: Parameters<TelegramAssistantStore['appendMessage']>[0]
): Promise<void> {
  if (!store) return;
  try {
    await store.appendMessage(input);
  } catch {
    // A transcript write must never turn a delivered answer into an error.
  }
}

async function handleMemoryCommand(input: {
  command: NonNullable<ReturnType<typeof parsePersonalAssistantMemoryCommand>>;
  profile: TelegramAssistantProfile;
  store: TelegramAssistantStore;
  language: AssistantLanguage;
  messageId: string;
}): Promise<string> {
  const { command, profile, store, language, messageId } = input;

  if (command.kind === 'privacy') return privacyExplanation(language);

  if (!profile.memoryEnabled && (command.kind === 'remember' || command.kind === 'update')) {
    return memoryDisabled(language);
  }

  try {
    if (command.kind === 'remember') {
      await store.rememberMemory(profile.id, command.content, messageId);
      return memoryRemembered(language);
    }
    if (command.kind === 'update') {
      const updated = await store.updateLatestMemory(profile.id, command.content);
      return memoryUpdated(language, updated);
    }
    if (command.kind === 'forget') {
      const count = await store.forgetMemory(profile.id, command.query);
      return memoryForgotten(language, count);
    }
    if (command.kind === 'disable') {
      await store.setMemoryEnabled(profile.id, false);
      profile.memoryEnabled = false;
      return memoryDisabled(language);
    }
    if (command.kind === 'enable') {
      await store.setMemoryEnabled(profile.id, true);
      profile.memoryEnabled = true;
      return memoryEnabled(language);
    }
    const memories = await store.listMemories(profile.id);
    return memoryList(language, memories, profile.memoryEnabled);
  } catch {
    return memoryUnavailable(language);
  }
}

/**
 * Compose the optional Rich Message payload. It is derived only from the final
 * Markdown answer and validated source URLs; it never invents content.
 */
export function composeTelegramRichResponse(input: {
  reply: string;
  language: AssistantLanguage;
  webSources?: Array<{ title?: string; url?: string | null; publishedAt?: string | null }>;
}): PierrotResponse | null {
  const base = buildPresentationResponseFromMarkdown(input.reply, {
    language: input.language === 'ru' ? 'ru' : 'en',
  });
  if (!base) return null;

  const sources = (input.webSources || [])
    .filter((source) => typeof source.url === 'string' && /^https?:\/\//i.test(source.url))
    .slice(0, 8)
    .map((source) => ({
      label: String(source.title || source.url).slice(0, 400),
      url: source.url as string,
      date: source.publishedAt ? String(source.publishedAt).slice(0, 40) : null,
    }));

  if (sources.length === 0) return base;
  if (base.blocks.length >= 24) return base;

  const sourceBlock: PierrotSourceBlock = {
    type: 'source',
    title: 'Sources',
    sources,
  };

  return parsePierrotResponse({
    ...base,
    version: PIERROT_RESPONSE_VERSION,
    blocks: [...base.blocks, sourceBlock],
  });
}

export async function runTelegramAssistantTurn(
  input: TelegramAssistantTurnInput
): Promise<TelegramAssistantTurnResult> {
  const message = String(input.message || '').trim();
  const language = detectAssistantLanguage(message);
  const store = input.store;
  const profile = input.profile;
  const dependencies = input.dependencies || {};

  let history: TelegramAssistantMessage[] = [];

  if (store && profile && profile.historyEnabled) {
    try {
      history = await store.loadHistory(profile.id, MAX_HISTORY_TURNS);
    } catch {
      history = [];
    }
  }

  const command = parsePersonalAssistantMemoryCommand(message);

  if (command && store && profile) {
    if (profile.historyEnabled) {
      await safeAppend(store, {
        profileId: profile.id,
        messageId: input.messageId,
        role: 'user',
        content: message,
        language,
      });
    }

    const reply = await handleMemoryCommand({
      command,
      profile,
      store,
      language,
      messageId: input.messageId,
    });

    if (profile.historyEnabled) {
      await safeAppend(store, {
        profileId: profile.id,
        messageId: `${input.messageId}:assistant`,
        role: 'assistant',
        content: reply,
        language,
      });
    }

    return {
      reply,
      provider: 'system',
      model: null,
      language,
      searchedWeb: false,
      rich: composeTelegramRichResponse({ reply, language }),
    };
  }

  let memoryContext: string | null = null;

  if (store && profile && profile.memoryEnabled) {
    try {
      memoryContext = await store.buildMemoryContext(profile.id);
    } catch {
      memoryContext = null;
    }
  }

  const webDecision = decideWebSearch({ message, history, ownerMode: false });
  const webRequested = Boolean(webDecision.shouldSearch);
  let webResult: WebSearchResult | null = null;

  if (webRequested) {
    const search = dependencies.searchWeb || searchWebEvidence;
    try {
      webResult = await search({ query: webDecision.query || message });
    } catch {
      webResult = null;
    }
  }

  const systemPrompt = [
    buildPersonalAssistantSystemPrompt({
      language,
      memoryContext,
      webEvidencePrompt: buildWebEvidencePrompt(webResult),
      webStatusPrompt: webRequested ? buildWebStatusPrompt(webResult) : null,
      historyLength: history.length,
    }),
    input.contextPrompt || '',
    input.groupContext
      ? 'SURFACE: This is a group chat. Use only TELEGRAM_REPLY_CONTEXT supplied in this request. Never claim to read earlier group messages, members or other chats. Do not include personal DM memory unless it is present in PERSONAL_MEMORY for this group profile.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (store && profile && profile.historyEnabled) {
    await safeAppend(store, {
      profileId: profile.id,
      messageId: input.messageId,
      role: 'user',
      content: message,
      language,
    });
  }

  const generate = dependencies.generate || callPierrotModel;
  const generated = await generate(systemPrompt, toModelMessages(history, message));

  const reply =
    webResult?.outcome === 'relevant_results'
      ? composeReplyWithWebSources(generated.reply, webResult.sources, MAX_REPLY_CHARS)
      : generated.reply.slice(0, MAX_REPLY_CHARS);

  if (store && profile && profile.historyEnabled) {
    await safeAppend(store, {
      profileId: profile.id,
      messageId: `${input.messageId}:assistant`,
      role: 'assistant',
      content: reply,
      language,
      metadata: {
        provider: generated.provider,
        model: generated.model,
        web: webResult?.outcome || (webRequested ? 'unavailable' : 'not_requested'),
      },
    });
  }

  return {
    reply,
    provider: generated.provider,
    model: generated.model,
    language,
    searchedWeb: webRequested,
    rich: composeTelegramRichResponse({
      reply,
      language,
      webSources:
        webResult?.outcome === 'relevant_results'
          ? webResult.sources.map((source) => ({
              title: source.title,
              url: source.url,
              publishedAt: source.publishedAt ?? null,
            }))
          : undefined,
    }),
  };
}
