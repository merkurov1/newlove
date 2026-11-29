/**
 * Pure Telegram context extraction for the Pierrot assistant.
 *
 * Invariants:
 * - Only the update payload supplied by Telegram is read. Nothing here fetches
 *   group history, chats or members.
 * - A group turn is answered only when the bot is addressed: a mention, a
 *   reply to the bot, or a command. Group Privacy Mode therefore stays intact.
 * - Every surface gets its own scope key so DM, group, topic, inline and guest
 *   contexts can never share a history or memory profile.
 */

export type TelegramSurface = 'private' | 'group' | 'topic' | 'inline' | 'guest' | 'channel';

export type TelegramContextualTask =
  | 'fact_check'
  | 'source'
  | 'explain'
  | 'argument'
  | 'contradiction'
  | 'counterargument'
  | 'summary'
  | 'chat';

export type TelegramUserLike = {
  id?: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

export type TelegramChatLike = {
  id?: number;
  type?: string;
  title?: string;
  username?: string;
};

export type TelegramMessageEntityLike = {
  type?: string;
  offset?: number;
  length?: number;
};

export type TelegramMessageLike = {
  message_id?: number;
  message_thread_id?: number;
  text?: string;
  caption?: string;
  from?: TelegramUserLike;
  chat?: TelegramChatLike;
  reply_to_message?: TelegramMessageLike;
  quote?: { text?: string };
  entities?: TelegramMessageEntityLike[];
  caption_entities?: TelegramMessageEntityLike[];
};

export type TelegramAssistantContext = {
  surface: TelegramSurface;
  scopeKey: string;
  senderId: number | null;
  chatId: number | null;
  threadId: number | null;
  isPrivate: boolean;
  isGroup: boolean;
  addressed: boolean;
  /** True when the Telegram sender is a bot. Such messages are never answered. */
  fromBot: boolean;
  /** The user's own words with a leading @bot mention removed. */
  prompt: string;
  /** Only Telegram-supplied reply/quote context, never fetched history. */
  replyToText: string | null;
  replyToIsBot: boolean;
  replyToSender: string | null;
  quoteText: string | null;
  task: TelegramContextualTask;
  reason: 'private' | 'mention' | 'reply_to_bot' | 'command' | 'not_addressed';
};

export const MAX_CONTEXT_MESSAGE_CHARS = 4_000;
export const MAX_ASSISTANT_PROMPT_CHARS = 8_000;

function asPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const integer = Math.trunc(value);
    return integer > 0 ? integer : null;
  }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const integer = Number(value.trim());
    return Number.isSafeInteger(integer) && integer > 0 ? integer : null;
  }

  return null;
}

function asSignedInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const integer = Number(value.trim());
    return Number.isSafeInteger(integer) ? integer : null;
  }
  return null;
}

export function normalizeTelegramText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, MAX_CONTEXT_MESSAGE_CHARS);
}

export function stripBotMention(text: string, botUsername?: string | null): string {
  if (!botUsername) return normalizeTelegramText(text);

  const escaped = botUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return normalizeTelegramText(text.replace(new RegExp(`@${escaped}\\b`, 'gi'), ' '));
}

function senderLabel(user: TelegramUserLike | undefined): string | null {
  if (!user) return null;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  if (name) return name;
  if (user.username) return `@${user.username}`;
  return typeof user.id === 'number' ? `user ${user.id}` : null;
}

function messageText(message: TelegramMessageLike | undefined): string {
  if (!message) return '';
  return normalizeTelegramText(message.text || message.caption || '');
}

/**
 * Deterministic intent classifier for contextual group replies. It only picks
 * the shape of the request; the model still decides the content.
 */
export function detectContextualTask(text: string): TelegramContextualTask {
  const value = normalizeTelegramText(text).toLowerCase();

  if (!value) return 'chat';

  if (
    /(?:факт[- ]?чек|проверь\s+(?:факт|утверждение|правда)|правда\s+ли|это\s+правда|fact[- ]?check|is\s+(?:it|this)\s+true|verify)/i.test(
      value
    )
  ) {
    return 'fact_check';
  }

  if (
    /(?:первоисточник|источник|откуда\s+(?:это|цитата|данные)|ссылк[ау]|source|where\s+(?:is|does)\s+this\s+come\s+from)/i.test(
      value
    )
  ) {
    return 'source';
  }

  if (
    /(?:противореч|несостыков|contradict|inconsisten|conflict(?:s|ing)?\s+with)/i.test(value)
  ) {
    return 'contradiction';
  }

  if (
    /(?:контраргумент|counterargument|возрази|опровергни|rebut|what\s+would\s+you\s+say\s+against)/i.test(
      value
    )
  ) {
    return 'counterargument';
  }

  if (/(?:резюме|кратко\s+перескажи|суммируй|summary|summari[sz]e|tl;?dr)/i.test(value)) {
    return 'summary';
  }

  if (
    /(?:аргумент|argument|докажи|обоснуй|reasoning|логик[аи]|premise|посылк)/i.test(value)
  ) {
    return 'argument';
  }

  if (/(?:объясни|explain|что\s+значит|what\s+does\s+.*mean|разъясни)/i.test(value)) {
    return 'explain';
  }

  return 'chat';
}

function entityIsMentionOfBot(
  text: string,
  entities: TelegramMessageEntityLike[] | undefined,
  botUsername?: string | null
): boolean {
  if (!botUsername || !Array.isArray(entities)) return false;
  const expected = `@${botUsername}`.toLowerCase();

  for (const entity of entities) {
    if (entity?.type !== 'mention') continue;
    if (typeof entity.offset !== 'number' || typeof entity.length !== 'number') continue;
    const value = text.slice(entity.offset, entity.offset + entity.length).toLowerCase();
    if (value === expected) return true;
  }

  return false;
}

export function telegramScopeKey(input: {
  surface: TelegramSurface;
  chatId?: number | null;
  threadId?: number | null;
  senderId?: number | null;
}): string {
  const chatId = asSignedInt(input.chatId);
  const threadId = asPositiveInt(input.threadId);
  const senderId = asPositiveInt(input.senderId);
  const chat = chatId === null ? 'unknown' : String(chatId);
  const thread = threadId === null ? '' : `:t${threadId}`;

  switch (input.surface) {
    case 'private':
    case 'topic':
      return `private${thread}`;
    case 'group':
      return `group:${chat}${thread}`;
    case 'inline':
      return `inline:${senderId ?? 'anonymous'}`;
    case 'guest':
      return `guest:${chat}`;
    case 'channel':
      return `channel:${chat}`;
    default:
      return `unknown:${chat}`;
  }
}

export function describeTelegramMessage(input: {
  message: TelegramMessageLike;
  botUsername?: string | null;
  botId?: number | null;
}): TelegramAssistantContext {
  const message = input.message;
  const chatType = String(message.chat?.type || 'private');
  const chatId = asSignedInt(message.chat?.id);
  const senderId = asPositiveInt(message.from?.id);
  const threadId = asPositiveInt(message.message_thread_id);
  const rawText = messageText(message);
  const botUsername = input.botUsername?.replace(/^@/, '') || null;
  const botId = typeof input.botId === 'number' ? input.botId : null;

  const isPrivate = chatType === 'private';
  const isGroup = chatType === 'group' || chatType === 'supergroup';
  const surface: TelegramSurface = isPrivate
    ? threadId
      ? 'topic'
      : 'private'
    : chatType === 'channel'
      ? 'channel'
      : 'group';

  const repliedTo = message.reply_to_message;
  const replyToIsBot = Boolean(
    repliedTo?.from?.is_bot &&
      ((botId !== null && repliedTo.from.id === botId) ||
        (botUsername && repliedTo.from.username?.toLowerCase() === botUsername.toLowerCase()))
  );
  const startedWithCommand = /^\/(?:[a-z0-9_]{1,32})(?:@[a-z0-9_]{1,64})?(?:\s|$)/i.test(rawText);
  const mentioned = entityIsMentionOfBot(rawText, message.entities ?? message.caption_entities, botUsername);
  const textMention = botUsername
    ? new RegExp(`@${botUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(rawText)
    : false;

  let reason: TelegramAssistantContext['reason'] = 'not_addressed';
  if (isPrivate) reason = 'private';
  else if (startedWithCommand) reason = 'command';
  else if (replyToIsBot) reason = 'reply_to_bot';
  else if (mentioned || textMention) reason = 'mention';

  const replyToText = repliedTo ? messageText(repliedTo) : '';
  const quoteText = normalizeTelegramText(message.quote?.text);

  return {
    surface,
    scopeKey: telegramScopeKey({ surface, chatId, threadId, senderId }),
    senderId,
    chatId,
    threadId,
    isPrivate,
    isGroup,
    addressed: reason !== 'not_addressed',
    fromBot: Boolean(message.from?.is_bot),
    prompt: stripBotMention(rawText, botUsername),
    replyToText: replyToText ? replyToText.slice(0, MAX_CONTEXT_MESSAGE_CHARS) : null,
    replyToIsBot,
    replyToSender: senderLabel(repliedTo?.from),
    quoteText: quoteText ? quoteText.slice(0, MAX_CONTEXT_MESSAGE_CHARS) : null,
    task: detectContextualTask(rawText),
    reason,
  };
}

const TASK_LABEL: Record<TelegramContextualTask, string> = {
  fact_check: 'fact-check the referenced message',
  source: 'find the primary source of the referenced message',
  explain: 'explain the referenced message',
  argument: 'analyse the argument in the referenced message',
  contradiction: 'find contradictions in the referenced message',
  counterargument: 'offer a fair counterargument to the referenced message',
  summary: 'summarise the referenced message',
  chat: 'answer the request using the referenced message as context',
};

export function buildContextualPrompt(
  prompt: string,
  context: TelegramAssistantContext | null
): string {
  const main = normalizeTelegramText(prompt);
  if (!context) return main;

  const parts = [main];
  const reply = context.replyToText || context.quoteText;

  if (reply) {
    parts.push(
      [
        'TELEGRAM_REPLY_CONTEXT',
        'This is the only group context supplied by Telegram. Do not claim to know any other messages.',
        `TASK: ${TASK_LABEL[context.task]}`,
        context.replyToSender ? `AUTHOR: ${context.replyToSender}` : null,
        'MESSAGE:',
        reply,
      ]
        .filter(Boolean)
        .join('\n')
    );
  } else if (context.isGroup) {
    parts.push(
      [
        'TELEGRAM_GROUP_CONTEXT',
        `TASK: ${TASK_LABEL[context.task]}`,
        'No message was supplied for reply. Answer only the user request and do not invent group history.',
      ].join('\n')
    );
  }

  return parts.join('\n\n').slice(0, MAX_ASSISTANT_PROMPT_CHARS);
}

export type GuestMessageContext = {
  guestQueryId: string;
  message: TelegramMessageLike;
  context: TelegramAssistantContext;
  prompt: string;
  chatId: number | null;
};

export function readGuestMessage(
  update: unknown,
  botUsername?: string | null,
  botId?: number | null
): GuestMessageContext | null {
  if (!update || typeof update !== 'object') return null;
  const record = update as Record<string, unknown>;
  const rawMessage = record.guest_message;
  if (!rawMessage || typeof rawMessage !== 'object') return null;

  const message = rawMessage as TelegramMessageLike & { guest_query_id?: unknown };
  const guestQueryId =
    typeof message.guest_query_id === 'string' ? message.guest_query_id.trim() : '';

  if (!guestQueryId || guestQueryId.length > 256) return null;

  const context = describeTelegramMessage({ message, botUsername, botId });
  const guestContext: TelegramAssistantContext = {
    ...context,
    surface: 'guest',
    scopeKey: telegramScopeKey({
      surface: 'guest',
      chatId: context.chatId,
      senderId: context.senderId,
    }),
  };

  return {
    guestQueryId,
    message,
    context: guestContext,
    prompt: buildContextualPrompt(guestContext.prompt, guestContext),
    chatId: guestContext.chatId,
  };
}

export type InlineQueryContext = {
  inlineQueryId: string;
  senderId: number | null;
  query: string;
  /**
   * The user's original inline text with line breaks preserved. `query` is
   * deliberately compacted for routing and generation; this field is only for
   * showing the question inside the resulting message.
   */
  sourceText: string;
  offset: string;
  chatType: string | null;
};

export function readInlineQuery(update: unknown): InlineQueryContext | null {
  if (!update || typeof update !== 'object') return null;
  const record = update as Record<string, unknown>;
  const raw = record.inline_query;
  if (!raw || typeof raw !== 'object') return null;

  const inline = raw as Record<string, unknown>;
  const id = typeof inline.id === 'string' ? inline.id.trim() : '';
  if (!id || id.length > 256) return null;

  const from = inline.from as TelegramUserLike | undefined;
  const chatType = typeof inline.chat_type === 'string' ? inline.chat_type : null;
  const sourceText = normalizeTelegramText(inline.query);

  return {
    inlineQueryId: id,
    senderId: asPositiveInt(from?.id),
    query: Array.from(sourceText.replace(/\s+/g, ' '))
      .slice(0, 512)
      .join(''),
    sourceText: Array.from(sourceText).slice(0, 512).join(''),
    offset: typeof inline.offset === 'string' ? inline.offset.slice(0, 64) : '',
    chatType,
  };
}
