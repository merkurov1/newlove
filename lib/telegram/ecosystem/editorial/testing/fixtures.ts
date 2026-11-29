import { composeDraft } from '../compose';
import { normalizeEvent } from '../events';
import type {
  EditorialDraft,
  EditorialEvent,
  EditorialEventInput,
  EditorialFormat,
} from '../types';
import { hashFingerprint } from '../fingerprint';

export function eventInput(
  input: Omit<EditorialEventInput, 'channelKey'> & { channelKey?: string }
): EditorialEventInput {
  return { channelKey: 'main', verified: true, ...input };
}

export function normalized(input: EditorialEventInput): EditorialEvent {
  const result = normalizeEvent(input);

  if (!result.ok) throw new Error(`Fixture did not normalize: ${result.code} ${result.message}`);

  return result.event;
}

export const FLOW_ONE: EditorialEventInput = eventInput({
  id: 'evt-flow-1',
  source: 'flow',
  sourceId: 'item-flow-1',
  eventKind: 'flow_publication',
  occurredAt: '2026-11-27T10:00:00.000Z',
  payload: {
    itemId: 'item-flow-1',
    title: 'Дорога к храму',
    type: 'article',
    lang: 'ru',
    url: 'https://www.merkurov.love/flow/doroga-k-hramu',
    summary:
      'Эссе о том, зачем строить цифровое святилище: как интерфейс, ритуал и память соединяются в одном пространстве, где у каждого действия есть последствие, а не только кнопка.',
    own: true,
    standalone: true,
    neverPublished: true,
    publishedAt: '2026-11-27T10:00:00.000Z',
  },
});

export const FLOW_TWO: EditorialEventInput = eventInput({
  id: 'evt-flow-2',
  source: 'flow',
  sourceId: 'item-flow-2',
  eventKind: 'flow_publication',
  occurredAt: '2026-11-27T11:00:00.000Z',
  payload: {
    itemId: 'item-flow-2',
    title: 'Фото из мастерской',
    type: 'photo',
    lang: 'ru',
    url: 'https://www.merkurov.love/flow/foto-iz-masterskoy',
    summary:
      'Эскиз витража, который пока не вошёл в мир: свет, стекло и рабочий стол как продолжение разговора о храме.',
    own: true,
    neverPublished: true,
    publishedAt: '2026-11-27T11:00:00.000Z',
  },
});

export const TEMPLE: EditorialEventInput = eventInput({
  id: 'evt-temple-1',
  source: 'temple',
  sourceId: 'temple-week:2026-11-20T00:00:00.000Z',
  eventKind: 'temple_metrics',
  occurredAt: '2026-11-27T00:00:00.000Z',
  topicKey: 'temple:weekly',
  payload: {
    sparks: 31,
    participants: 18,
    returningParticipants: 6,
    sessions: 84,
    telegramSessions: 61,
    rituals: [
      'MEDITATION — 12 завершений',
      'ASH — 5 завершений',
      'CAST — 3 завершений',
      'ABSOLUTION — 1 завершение',
    ],
    observation:
      'Люди приходят вечером чаще, чем утром. Если ритм сохранится, стоит проверить, не влияет ли на него время публикаций в канале.',
    windowStart: '2026-11-20T00:00:00.000Z',
    windowEnd: '2026-11-27T00:00:00.000Z',
    reliableSince: '2026-11-01T00:00:00.000Z',
    neverPublished: true,
    crossEcosystem: true,
    verifiableNumber: true,
  },
});

export const TEMPLE_DAILY: EditorialEventInput = eventInput({
  id: 'evt-temple-daily-1',
  source: 'temple',
  sourceId: 'temple-day:2026-11-27',
  eventKind: 'temple_daily_metrics',
  occurredAt: '2026-11-27T20:00:00.000Z',
  topicKey: 'temple:daily:2026-11-27',
  payload: {
    title: 'Храм сегодня',
    dailyAvailable: true,
    dailyReliable: true,
    dailySparks: 3,
    dailySessions: 5,
    dailyVisitors: 2,
    dailyStableIdentities: 2,
    dailyRituals: ['CALM — 2 завершений', 'VIGIL_SPARK — 1 завершение'],
    cumulativeAvailable: true,
    cumulativeSparks: 124,
    cumulativeParticipants: 56,
    cumulativeReturningParticipants: 18,
    windowStart: '2026-11-27T00:00:00.000Z',
    windowEnd: '2026-11-28T00:00:00.000Z',
    day: '2026-11-27',
    reliableSince: '2026-11-01T00:00:00.000Z',
    lifetimeReliableSince: '2026-11-01T00:00:00.000Z',
    neverPublished: true,
    crossEcosystem: true,
    verifiableNumber: true,
  },
});

export const PROJECT: EditorialEventInput = eventInput({
  id: 'evt-project-1',
  source: 'owner',
  sourceId: 'project-flow-editor',
  eventKind: 'project_milestone',
  occurredAt: '2026-11-27T12:00:00.000Z',
  topicKey: 'project:flow',
  payload: {
    project: 'Flow',
    change: 'В Flow появился новый редактор заметок с проверкой ссылок перед публикацией.',
    why: 'Редактор уменьшает число пустых публикаций и показывает, какие ссылки действительно откроются у читателя. Это меняет ежедневную работу с текстом, а не только внешний вид формы.',
    readerAction: 'Открыть Flow, написать заметку и увидеть предупреждение о ссылке до публикации.',
    url: 'https://www.merkurov.love/flow',
    milestone: true,
    neverPublished: true,
    verifiableNumber: true,
  },
});

export const PIERROT_NOTE: EditorialEventInput = eventInput({
  id: 'evt-note-1',
  source: 'owner',
  sourceId: 'note-weekly-1',
  eventKind: 'pierrot_trigger',
  occurredAt: '2026-11-27T13:00:00.000Z',
  payload: {
    title: 'Тишина как часть интерфейса',
    triggerKind: 'наблюдение за неделей',
    facts: [
      'В Flow за неделю вышли материалы о храме, свете и рабочем столе.',
      'В Temple завершились ритуалы Calm, Let It Go и Cast; приватное содержание не публикуется.',
      'В Journal вышел выпуск с недельной хроникой.',
    ],
    observation:
      'Тишина в интерфейсе не означает отсутствие работы. Иногда она и есть работа: место, где человек может заметить собственное состояние.',
    pierrotNoteTrigger: true,
    neverPublished: true,
    crossEcosystem: true,
    verifiableNumber: true,
  },
});

export const JOURNAL: EditorialEventInput = eventInput({
  id: 'evt-journal-1',
  source: 'journal',
  sourceId: 'issue-1',
  eventKind: 'journal_issue',
  occurredAt: '2026-11-26T09:00:00.000Z',
  payload: {
    issueId: 'issue-1',
    title: 'Недельная хроника',
    summary:
      'Выпуск собрал хронику недели: Flow, Temple и разговор о том, как выглядит ритуал в интерфейсе.',
    url: 'https://www.merkurov.love/journal/issue-1',
    neverPublished: true,
    verifiableNumber: true,
  },
});

export function allSourceEvents(): EditorialEventInput[] {
  return [FLOW_ONE, FLOW_TWO, TEMPLE_DAILY, PROJECT, PIERROT_NOTE, JOURNAL];
}

export const DRAFT_ID = '11111111-1111-4111-8111-111111111111';
export const NOW = '2026-11-27T20:00:00.000Z';

export function composedBody(
  format: EditorialFormat,
  events: EditorialEventInput[] = allSourceEvents()
): string {
  return composeDraft({
    format,
    events: events.map(normalized),
    now: NOW,
  }).body;
}

export function draftFor(
  format: EditorialFormat,
  events: EditorialEventInput[] = allSourceEvents()
): EditorialDraft {
  const composed = composeDraft({
    format,
    events: events.map(normalized),
    now: NOW,
  });
  const body = composed.body;
  const hash = hashFingerprint(body);

  return {
    id: DRAFT_ID,
    channelKey: 'main',
    format,
    status: 'draft',
    body,
    ...(composed.media.length > 0 ? { media: composed.media } : {}),
    bodyHash: hash,
    fingerprint: hash,
    sourceKeys: events.map((event) => normalized(event).identityKey),
    sourceEventIds: events
      .map((event) => normalized(event).id)
      .filter((id): id is string => Boolean(id)),
    topicKeys: [
      ...new Set(
        events
          .map((event) => normalized(event).topicKey)
          .filter((topic): topic is string => Boolean(topic))
      ),
    ],
    mode: 'review',
    reason: null,
    approvedBy: null,
    approvedAt: null,
    delayedUntil: null,
    reviewChatId: null,
    reviewMessageId: null,
    validation: {
      ok: true,
      checkedAt: NOW,
      fingerprint: hash,
      bodyHash: hash,
      violations: [],
    },
    createdAt: NOW,
    updatedAt: NOW,
  };
}
