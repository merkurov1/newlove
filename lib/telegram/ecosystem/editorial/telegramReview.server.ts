/**
 * Telegram DM review callbacks and the edit command.
 *
 * The callback payload carries only an action and a draft UUID. Identity is
 * always the server-derived Telegram sender plus the server-configured owner.
 * Every path here writes only the private owner DM; there is no channel send.
 */

import type { Context } from 'grammy';

import { assertServerOnly } from '@/lib/serverOnly';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { getNotificationOwnerId } from '@/lib/telegram/notifications';
import { createEditorialStore } from './store.server';
import { reviewStoredDraft } from './service.server';
import {
  authorizeEditorialReviewer,
  parseEditorialReviewCallback,
  type ReviewAction,
} from './review';
import {
  buildEditInstruction,
  buildEditorialReviewKeyboard,
  buildEditorialReviewMessages,
  buildReviewOutcomeText,
} from './reviewMessage';
import { resolveEditorialReviewHref } from './reviewLinks.server';
import type { EditorialDraft, EditorialReviewAction } from './types';

assertServerOnly('lib/telegram/ecosystem/editorial/telegramReview.server');

function isPrivateOwnerContext(ctx: Context): boolean {
  return ctx.chat?.type === 'private';
}

function failureSummary(draft: EditorialDraft | null): string {
  const violations = draft?.validation.violations ?? [];

  if (violations.length === 0) return 'Проверка не пройдена. Черновик не изменён.';

  return [
    'Проверка не пройдена. Черновик не изменён.',
    '',
    ...violations.slice(0, 6).map((violation) => `— ${violation.code}: ${violation.message}`),
  ].join('\n');
}

const VALIDATION_FAILURE_CODES = new Set([
  'validation_failed',
  'empty_body',
  'invalid_channel',
  'stale_version',
]);

async function replyReviewFailure(
  ctx: Context,
  result: { code: string | null; draft: EditorialDraft | null }
): Promise<void> {
  const text =
    result.code && VALIDATION_FAILURE_CODES.has(result.code)
      ? failureSummary(result.draft)
      : `Действие не выполнено. ${result.code ?? 'review_failed'}: черновик не изменён`;

  await ctx.reply(text).catch(() => undefined);
}

async function sendReviewMessage(ctx: Context, draft: EditorialDraft): Promise<void> {
  const parts = buildEditorialReviewMessages(draft, {
    resolveHref: resolveEditorialReviewHref,
  });

  for (let index = 0; index < parts.length; index += 1) {
    const isLast = index === parts.length - 1;

    await ctx
      .reply(parts[index], {
        parse_mode: 'HTML',
        ...(isLast ? { reply_markup: buildEditorialReviewKeyboard(draft.id) } : {}),
      })
      .catch(() => undefined);
  }
}

export async function handleEditorialReviewCallback(
  ctx: Context,
  action: EditorialReviewAction,
  draftId: string
): Promise<void> {
  const parsed = parseEditorialReviewCallback(`ed:${action}:${draftId}`);
  const ownerId = getNotificationOwnerId();
  const fromUserId = ctx.from?.id;

  if (!parsed || !authorizeEditorialReviewer({ fromUserId, ownerId })) {
    await ctx.answerCallbackQuery({ text: 'Unauthorized' }).catch(() => undefined);
    return;
  }

  if (!isPrivateOwnerContext(ctx)) {
    await ctx.answerCallbackQuery({ text: 'Owner DM only' }).catch(() => undefined);
    return;
  }

  let store: ReturnType<typeof createEditorialStore>;

  try {
    store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
  } catch {
    await ctx.answerCallbackQuery({ text: 'Storage unavailable' }).catch(() => undefined);
    return;
  }

  const reviewAction: ReviewAction = parsed.action === 'edit' ? 'edit_requested' : parsed.action;

  try {
    const result = await reviewStoredDraft(store, {
      draftId: parsed.draftId,
      action: reviewAction,
      ownerId,
      actorUserId: fromUserId,
    });

    if (!result) {
      await ctx.answerCallbackQuery({ text: 'Draft not found' }).catch(() => undefined);
      return;
    }

    if (!result.ok) {
      await ctx.answerCallbackQuery({ text: 'Blocked' }).catch(() => undefined);
      await replyReviewFailure(ctx, result);
      return;
    }

    if (reviewAction === 'edit_requested') {
      await ctx.answerCallbackQuery({ text: 'Send the edited text' }).catch(() => undefined);
      await ctx
        .reply(buildEditInstruction(parsed.draftId), { parse_mode: 'HTML' })
        .catch(() => undefined);
      return;
    }

    if (!result.draft) {
      await ctx.answerCallbackQuery({ text: 'Draft not found' }).catch(() => undefined);
      return;
    }

    await ctx.answerCallbackQuery({ text: 'Recorded' }).catch(() => undefined);

    const outcome = buildReviewOutcomeText(parsed.action, result.draft);

    try {
      await ctx.editMessageText(outcome, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [] },
      });
    } catch {
      await ctx.reply(outcome, { parse_mode: 'HTML' }).catch(() => undefined);
    }
  } catch {
    await ctx.answerCallbackQuery({ text: 'Storage unavailable' }).catch(() => undefined);
  }
}

const EDIT_COMMAND =
  /^\/editorial_edit(?:@[A-Za-z0-9_]+)?\s+([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\s+([\s\S]+)$/;

export async function handleEditorialEditCommand(ctx: Context): Promise<void> {
  const ownerId = getNotificationOwnerId();
  const fromUserId = ctx.from?.id;
  const text = ctx.message?.text ?? '';

  if (!authorizeEditorialReviewer({ fromUserId, ownerId }) || !isPrivateOwnerContext(ctx)) {
    await ctx.reply('Unauthorized').catch(() => undefined);
    return;
  }

  const match = EDIT_COMMAND.exec(text.trim());

  if (!match) {
    await ctx
      .reply('Использование: /editorial_edit <draft-uuid> <новый текст>')
      .catch(() => undefined);
    return;
  }

  let store: ReturnType<typeof createEditorialStore>;

  try {
    store = createEditorialStore(getServerSupabaseClient({ useServiceRole: true }));
  } catch {
    await ctx.reply('Storage unavailable').catch(() => undefined);
    return;
  }

  try {
    const result = await reviewStoredDraft(store, {
      draftId: match[1],
      action: 'edit',
      ownerId,
      actorUserId: fromUserId,
      editedBody: match[2],
    });

    if (!result) {
      await ctx.reply('Draft not found').catch(() => undefined);
      return;
    }

    if (!result.ok || !result.draft) {
      await ctx.reply(failureSummary(result.draft)).catch(() => undefined);
      return;
    }

    await sendReviewMessage(ctx, result.draft);
  } catch {
    await ctx.reply('Storage unavailable').catch(() => undefined);
  }
}
