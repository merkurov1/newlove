/**
 * Owner DM review message. This is private-message formatting only: the
 * recipient is always the server-configured owner, and the buttons carry only
 * an action plus the draft UUID.
 *
 * The message body is rendered by the shared editorial presentation module, so
 * Telegram and the admin preview cannot drift apart. Long drafts are split on
 * block boundaries into more than one Telegram message; the keyboard is added
 * to the final part by the caller.
 */

import {
  buildEditorialReviewBlocks,
  renderEditorialBlocksHtml,
  renderEditorialBlocksParts,
  TELEGRAM_MESSAGE_LIMIT,
  type EditorialRenderOptions,
} from './presentation';
import type { EditorialDraft, EditorialReviewAction } from './types';

export const EDITORIAL_REVIEW_BUTTONS: Array<{
  action: EditorialReviewAction;
  text: string;
}> = [
  { action: 'approve', text: '✅ Одобрить' },
  { action: 'edit', text: '✏️ Изменить' },
  { action: 'skip', text: '⏭ Пропустить' },
  { action: 'delay', text: '🕒 Отложить' },
];

export type EditorialReviewKeyboard = {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
};

export function buildEditorialReviewKeyboard(draftId: string): EditorialReviewKeyboard {
  const rows: EditorialReviewKeyboard['inline_keyboard'] = [];

  for (let index = 0; index < EDITORIAL_REVIEW_BUTTONS.length; index += 2) {
    rows.push(
      EDITORIAL_REVIEW_BUTTONS.slice(index, index + 2).map((button) => ({
        text: button.text,
        callback_data: `ed:${button.action}:${draftId}`,
      }))
    );
  }

  return { inline_keyboard: rows };
}

/**
 * Full review text for callers that need one string (for example a preview or a
 * legacy notification). Delivery code should use the parts function so a long
 * draft is split deterministically before it reaches Telegram.
 */
export function buildEditorialReviewText(
  draft: EditorialDraft,
  options: EditorialRenderOptions = {}
): string {
  return renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft), options);
}

export function buildEditorialReviewMessages(
  draft: EditorialDraft,
  options: EditorialRenderOptions = {},
  limit = TELEGRAM_MESSAGE_LIMIT
): string[] {
  return renderEditorialBlocksParts(buildEditorialReviewBlocks(draft), options, limit);
}

export function buildEditInstruction(draftId: string): string {
  return [
    'Отправьте новую версию текста одной командой:',
    '',
    `<code>/editorial_edit ${draftId} новый текст</code>`,
    '',
    'Проверка будет выполнена заново; непрошедшая проверку правка не сохранится.',
  ].join('\n');
}

export function buildReviewOutcomeText(action: string, draft: EditorialDraft): string {
  if (action === 'approve') {
    return [
      '✅ Черновик одобрен.',
      '',
      'Публикация не выполнена: Stage 2 остаётся review-only.',
      `ID: ${draft.id}`,
    ].join('\n');
  }

  if (action === 'skip') {
    return ['⏭ Черновик пропущен.', draft.reason ? `Причина: ${draft.reason}` : ''].join('\n');
  }

  if (action === 'delay') {
    return ['🕒 Черновик отложен.', draft.delayedUntil ? `До: ${draft.delayedUntil}` : ''].join(
      '\n'
    );
  }

  return `Черновик обновлён. ID: ${draft.id}`;
}
