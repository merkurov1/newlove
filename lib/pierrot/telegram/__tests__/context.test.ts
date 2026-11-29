/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  buildContextualPrompt,
  describeTelegramMessage,
  detectContextualTask,
  readGuestMessage,
  readInlineQuery,
  stripBotMention,
  telegramScopeKey,
  type TelegramMessageLike,
} from '../context';

function message(overrides: Partial<TelegramMessageLike> = {}): TelegramMessageLike {
  return {
    message_id: 10,
    date: 0,
    text: 'Hello',
    from: { id: 111, is_bot: false, first_name: 'Ann' },
    chat: { id: 111, type: 'private' },
    ...overrides,
  } as TelegramMessageLike;
}

describe('Telegram context extraction', () => {
  it('separates DM, topic, group, inline and guest scopes', () => {
    const keys = new Set([
      telegramScopeKey({ surface: 'private', chatId: 111, senderId: 111 }),
      telegramScopeKey({ surface: 'topic', chatId: 111, threadId: 7, senderId: 111 }),
      telegramScopeKey({ surface: 'group', chatId: -100, senderId: 111 }),
      telegramScopeKey({ surface: 'group', chatId: -100, threadId: 3, senderId: 111 }),
      telegramScopeKey({ surface: 'inline', senderId: 111 }),
      telegramScopeKey({ surface: 'guest', chatId: -100, senderId: 111 }),
    ]);

    expect(keys.size).toBe(6);
  });

  it('answers a private message and a reply to the bot, but not an unrelated group message', () => {
    const privateContext = describeTelegramMessage({ message: message(), botUsername: 'PierrotAi_bot' });
    expect(privateContext.addressed).toBe(true);
    expect(privateContext.surface).toBe('private');

    const replyContext = describeTelegramMessage({
      message: message({
        chat: { id: -100, type: 'group' },
        text: 'What does this mean?',
        reply_to_message: {
          message_id: 9,
          text: 'A quoted claim',
          from: { id: 999, is_bot: true, username: 'PierrotAi_bot' },
        },
      }),
      botUsername: 'PierrotAi_bot',
    });
    expect(replyContext.addressed).toBe(true);
    expect(replyContext.reason).toBe('reply_to_bot');
    expect(replyContext.replyToText).toBe('A quoted claim');

    const unrelated = describeTelegramMessage({
      message: message({
        chat: { id: -100, type: 'group' },
        text: 'Ordinary chatter',
        reply_to_message: {
          message_id: 8,
          text: 'Another member',
          from: { id: 222, is_bot: false, first_name: 'Bob' },
        },
      }),
      botUsername: 'PierrotAi_bot',
    });
    expect(unrelated.addressed).toBe(false);
    expect(unrelated.reason).toBe('not_addressed');
  });

  it('recognises an entity mention and removes the bot username from the prompt', () => {
    const text = '@PierrotAi_bot explain this';
    const context = describeTelegramMessage({
      message: message({
        chat: { id: -100, type: 'supergroup' },
        text,
        entities: [{ type: 'mention', offset: 0, length: 14 }],
      }),
      botUsername: 'PierrotAi_bot',
    });

    expect(context.addressed).toBe(true);
    expect(context.reason).toBe('mention');
    expect(context.prompt).toBe('explain this');
    expect(stripBotMention(text, 'PierrotAi_bot')).toBe('explain this');
  });

  it('classifies contextual group requests deterministically', () => {
    expect(detectContextualTask('проверь факт: это правда?')).toBe('fact_check');
    expect(detectContextualTask('найди первоисточник цитаты')).toBe('source');
    expect(detectContextualTask('найди противоречия')).toBe('contradiction');
    expect(detectContextualTask('предложи контраргумент')).toBe('counterargument');
    expect(detectContextualTask('сделай краткое резюме')).toBe('summary');
    expect(detectContextualTask('объясни проще')).toBe('explain');
    expect(detectContextualTask('просто ответь')).toBe('chat');
  });

  it('passes only Telegram-provided reply context, never fetched history', () => {
    const context = describeTelegramMessage({
      message: message({
        chat: { id: -100, type: 'group' },
        text: '@PierrotAi_bot fact-check this',
        reply_to_message: {
          message_id: 5,
          text: 'The referenced claim',
          from: { id: 222, is_bot: false, first_name: 'Bob' },
        },
        entities: [{ type: 'mention', offset: 0, length: 14 }],
      }),
      botUsername: 'PierrotAi_bot',
    });

    const prompt = buildContextualPrompt('', context);
    expect(prompt).toContain('TELEGRAM_REPLY_CONTEXT');
    expect(prompt).toContain('The referenced claim');
    expect(prompt).toContain('fact-check');
    expect(prompt).not.toContain('earlier messages');
  });

  it('reads a guest message with guest_query_id and reply context', () => {
    const guest = readGuestMessage(
      {
        update_id: 1,
        guest_message: {
          message_id: 77,
          guest_query_id: 'gq-123',
          text: '@PierrotAi_bot summarise this',
          from: { id: 111, is_bot: false, first_name: 'Ann' },
          chat: { id: -100, type: 'supergroup' },
          reply_to_message: { message_id: 70, text: 'Original statement' },
          entities: [{ type: 'mention', offset: 0, length: 14 }],
        },
      },
      'PierrotAi_bot'
    );

    expect(guest?.guestQueryId).toBe('gq-123');
    expect(guest?.prompt).toContain('Original statement');
    expect(guest?.context.scopeKey).toBe('guest:-100');
  });

  it('reads an inline query and normalises its text', () => {
    const inline = readInlineQuery({
      update_id: 2,
      inline_query: {
        id: 'iq-1',
        from: { id: 111, is_bot: false, first_name: 'Ann' },
        query: '  what   is\nnew  ',
        offset: '',
        chat_type: 'group',
      },
    });

    expect(inline?.query).toBe('what is new');
    expect(inline?.sourceText).toBe('what   is\nnew');
    expect(inline?.senderId).toBe(111);
    expect(inline?.chatType).toBe('group');
  });
});
