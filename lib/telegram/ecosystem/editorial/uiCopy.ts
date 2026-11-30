/**
 * Bilingual copy for the owner-only Telegram Editorial workspace.
 *
 * The rest of the admin is Russian-first. A `?lang=en` toggle is a deliberate
 * opt-in for the same page rather than a second route or a duplicate panel.
 */

import type { EditorialFormat, EditorialSourceKey } from './types';

export type EditorialLang = 'ru' | 'en';

type Bilingual = { ru: string; en: string };

function pick(value: Bilingual, lang: EditorialLang): string {
  return value[lang];
}

export const FORMAT_LABELS: Record<EditorialFormat, Bilingual> = {
  daily_summary: { ru: 'Сводка дня', en: 'Daily summary' },
  project_update: { ru: 'Обновление проекта', en: 'Project update' },
  flow_selection: { ru: 'Подборка Flow', en: 'Flow selection' },
  temple_report: { ru: 'Отчёт Temple', en: 'Temple report' },
  personal_activity: { ru: 'Личная активность', en: 'Personal activity' },
  pierrot_note: { ru: 'Заметка Пьеро', en: 'Pierrot note' },
};

export const FORMAT_GATES: Record<EditorialFormat, Bilingual> = {
  daily_summary: {
    ru: 'значимое событие ≥ 55, проверенный источник, не чаще 1 раза в 24 ч',
    en: 'significant event ≥ 55, verified source, at most once per 24h',
  },
  project_update: {
    ru: 'именной milestone с конкретным фактом, один на проект в 48 ч',
    en: 'named milestone with a concrete fact, one per project per 48h',
  },
  flow_selection: {
    ru: 'минимум 2 подходящие публикации Flow, не чаще 1 раза в 24 ч',
    en: 'at least 2 eligible Flow items, at most once per 24h',
  },
  temple_report: {
    ru: 'встроен в блок «Храм сегодня» сводки дня и подборки Flow; отдельный черновик не создаётся',
    en: 'built into the “Temple today” block of the Daily Summary and Flow Selection; no separate draft',
  },
  personal_activity: {
    ru: 'проверенная самостоятельная активность, не чаще 1 раза в 24 ч',
    en: 'verified standalone activity, at most once per 24h',
  },
  pierrot_note: {
    ru: 'реальный триггер, 3 раза в 7 дней, не два дня подряд',
    en: 'real trigger, 3 per 7 days, never consecutive days',
  },
};

export const SOURCE_LABELS: Record<EditorialSourceKey, Bilingual> = {
  flow: { ru: 'Flow', en: 'Flow' },
  journal: { ru: 'Journal', en: 'Journal' },
  temple: { ru: 'Temple', en: 'Temple' },
};

const SKIP_REASONS: Record<string, Bilingual> = {
  editorial_disabled: {
    ru: 'редакционный цикл выключен',
    en: 'editorial cycle is off',
  },
  manual_day: {
    ru: 'включён ручной режим дня',
    en: 'manual day is on',
  },
  cadence_already_drafted_today: {
    ru: 'этот формат уже создан в последние 24 часа',
    en: 'this format was already drafted in the last 24h',
  },
  cadence_already_drafted_this_week: {
    ru: 'этот формат уже создан в последние 7 дней',
    en: 'this format was already drafted in the last 7 days',
  },
  no_significant_event: {
    ru: 'нет нового значимого события за 24 часа',
    en: 'no new significant event in the last 24h',
  },
  no_verified_source: {
    ru: 'у события нет проверенного источника',
    en: 'the event has no verified source',
  },
  topic_repeated_without_new_fact: {
    ru: 'тема уже была в сводке и нового факта нет',
    en: 'the topic was already summarized and has no new fact',
  },
  no_project_milestone: {
    ru: 'нет milestone или видимого изменения проекта',
    en: 'no milestone or visible project change',
  },
  project_cadence_48h: {
    ru: 'проект уже обновлялся в последние 48 часов',
    en: 'the project was already updated in the last 48h',
  },
  fewer_than_two_eligible_items: {
    ru: 'меньше двух подходящих публикаций Flow',
    en: 'fewer than two eligible Flow items',
  },
  no_reliable_week_window: {
    ru: 'нет надёжного семидневного окна Temple',
    en: 'no reliable seven-day Temple window',
  },
  integrated_into_daily_summary: {
    ru: 'метрики Temple встроены в «Сегодня в Храме» внутри сводки дня',
    en: 'Temple metrics are built into the Daily Summary’s “Today in the Temple” block',
  },
  no_verified_standalone_activity: {
    ru: 'нет проверенной самостоятельной активности',
    en: 'no verified standalone activity',
  },
  weekly_cap_reached: {
    ru: 'достигнут лимит 3 заметки в неделю',
    en: 'the weekly cap of 3 notes is reached',
  },
  consecutive_day_blocked: {
    ru: 'заметка уже была вчера или сегодня',
    en: 'a note was already created yesterday or today',
  },
  no_real_trigger: {
    ru: 'нет реального триггера для заметки',
    en: 'no real trigger for a note',
  },
  source_event_used_within_14_days: {
    ru: 'событие уже использовано за последние 14 дней',
    en: 'the event was already used in the last 14 days',
  },
  manual_covered: {
    ru: 'владелец отметил событие как уже освещённое',
    en: 'the owner marked the event as already covered',
  },
  storage_unavailable: {
    ru: 'хранилище редакционных данных недоступно',
    en: 'editorial storage is unavailable',
  },
  validation_failed: {
    ru: 'детерминированная проверка не пройдена',
    en: 'deterministic validation failed',
  },
  compose_failed: {
    ru: 'не удалось собрать текст из источника',
    en: 'the draft could not be composed from its source',
  },
  topic_repeated: {
    ru: 'тема повторяется без нового факта',
    en: 'the topic repeats without a new fact',
  },
  format_label_missing: {
    ru: 'в тексте нет обязательной метки формата',
    en: 'the required format label is missing',
  },
  empty_body: {
    ru: 'текст пустой',
    en: 'the body is empty',
  },
  invalid_channel: {
    ru: 'недопустимый канал назначения',
    en: 'the target channel is not allowed',
  },
  stale_version: {
    ru: 'версия черновика изменилась после проверки',
    en: 'the draft changed after the reviewed version',
  },
  signature_missing: {
    ru: 'нет подписи Пьеро',
    en: 'the Pierrot signature is missing',
  },
  too_short: {
    ru: 'текст короче допустимого',
    en: 'the text is shorter than allowed',
  },
  too_long: {
    ru: 'текст длиннее допустимого',
    en: 'the text is longer than allowed',
  },
  number_not_in_source: {
    ru: 'число не подтверждается источником',
    en: 'a number is not supported by the source',
  },
  url_not_allowed: {
    ru: 'ссылка не входит в разрешённый список',
    en: 'the link is not on the allowlist',
  },
  too_many_links: {
    ru: 'слишком много ссылок',
    en: 'too many links',
  },
  source_missing: {
    ru: 'источник черновика не найден',
    en: 'the draft source is missing',
  },
  source_event_missing: {
    ru: 'событие источника отсутствует в пакете',
    en: 'the source event is absent from the batch',
  },
  source_channel_mismatch: {
    ru: 'источник относится к другому каналу',
    en: 'the source belongs to another channel',
  },
  unverified_source: {
    ru: 'источник не подтверждён',
    en: 'the source is not verified',
  },
  duplicate_recent: {
    ru: 'слишком похожий текст уже создавался за 14 дней',
    en: 'a similar text was created in the last 14 days',
  },
  forbidden_anton_signature: {
    ru: 'подпись Антона недопустима в этом формате',
    en: 'the Anton signature is not allowed in this format',
  },
  forbidden_first_person_anton: {
    ru: 'первое лицо Антона недопустимо',
    en: 'first-person Anton voice is not allowed',
  },
  forbidden_private_store: {
    ru: 'в тексте есть ссылка на приватное хранилище',
    en: 'the text references a private store',
  },
  forbidden_secret: {
    ru: 'в тексте есть похожее на секрет значение',
    en: 'the text contains a secret-like value',
  },
  forbidden_email: {
    ru: 'в тексте есть e-mail',
    en: 'the text contains an e-mail address',
  },
  forbidden_internal_path: {
    ru: 'в тексте есть внутренний путь',
    en: 'the text contains an internal path',
  },
  forbidden_metric_claim: {
    ru: 'неподтверждённое утверждение о метрике',
    en: 'an unsupported metric claim',
  },
  forbidden_private_content: {
    ru: 'в тексте есть приватный контент',
    en: 'the text contains private content',
  },
  forbidden_webhook: {
    ru: 'в тексте есть webhook',
    en: 'the text contains a webhook',
  },
};

const DRAFT_STATUSES: Record<string, Bilingual> = {
  draft: { ru: 'черновик', en: 'draft' },
  edit_requested: { ru: 'запрошена правка', en: 'edit requested' },
  approved: { ru: 'одобрен · ожидает публикации', en: 'approved · awaiting publication' },
  rejected: { ru: 'отклонён', en: 'rejected' },
  skipped: { ru: 'пропущен', en: 'skipped' },
  delayed: { ru: 'отложен', en: 'delayed' },
  cancelled: { ru: 'отменён', en: 'cancelled' },
};

const JOURNAL_ACTIONS: Record<string, Bilingual> = {
  draft_created: { ru: 'черновик создан', en: 'draft created' },
  validation_blocked: { ru: 'проверка заблокировала', en: 'validation blocked' },
  approve: { ru: 'одобрено', en: 'approved' },
  edit_requested: { ru: 'запрошена правка', en: 'edit requested' },
  edit_applied: { ru: 'правка сохранена', en: 'edit saved' },
  skip: { ru: 'пропущено', en: 'skipped' },
  delay: { ru: 'отложено', en: 'delayed' },
  reject: { ru: 'отклонено', en: 'rejected' },
  manual_covered: { ru: 'отмечено как освещённое', en: 'marked as covered' },
  owner_already_covered: { ru: 'уже освещено', en: 'already covered' },
  duplicate_event: { ru: 'событие-дубликат', en: 'duplicate event' },
  format_skipped: { ru: 'формат пропущен', en: 'format skipped' },
};

export const formatLabel = (format: EditorialFormat, lang: EditorialLang): string =>
  pick(FORMAT_LABELS[format], lang);
export const formatGate = (format: EditorialFormat, lang: EditorialLang): string =>
  pick(FORMAT_GATES[format], lang);
export const sourceLabel = (source: EditorialSourceKey, lang: EditorialLang): string =>
  pick(SOURCE_LABELS[source], lang);
export const statusLabel = (status: string, lang: EditorialLang): string =>
  pick(DRAFT_STATUSES[status] ?? { ru: status, en: status }, lang);
export const journalActionLabel = (action: string, lang: EditorialLang): string =>
  pick(JOURNAL_ACTIONS[action] ?? { ru: action, en: action }, lang);
export const skipReasonLabel = (reason: string, lang: EditorialLang): string =>
  pick(SKIP_REASONS[reason] ?? { ru: reason, en: reason }, lang);
export const violationLabel = (code: string, lang: EditorialLang): string =>
  pick(SKIP_REASONS[code] ?? { ru: code, en: code }, lang);

export type EditorialCopy = ReturnType<typeof copy>;

export function copy(lang: EditorialLang) {
  const ru = lang === 'ru';

  return {
    kicker: ru ? 'TELEGRAM EDITORIAL · STAGE 3' : 'TELEGRAM EDITORIAL · STAGE 3',
    title: ru ? 'Редакционная комната.' : 'The editorial room.',
    lede: ru
      ? 'Один owner-only раздел: состояние цикла, сбор публичных событий, черновики и личная проверка в Telegram. Публикация в канал выполняется только отдельной кнопкой владельца в боте.'
      : 'One owner-only room for cycle state, public-source ingestion, drafts and private Telegram review. The channel is reached only by a separate owner button in the bot.',
    langRu: 'RU',
    langEn: 'EN',
    reviewBadge: ru ? 'ручная публикация · только владелец' : 'manual publish · owner only',
    ownerBadge: ru ? 'только владелец' : 'owner only',
    live: ru ? 'Статус' : 'Status',
    settingsTitle: ru ? 'Редакционный цикл' : 'Editorial cycle',
    settingsHint: ru
      ? 'Оба переключателя сохраняются в telegram_editorial_settings. Выключение останавливает генерацию без деплоя.'
      : 'Both switches persist in telegram_editorial_settings. Turning them off stops generation without a deploy.',
    editorialEnabled: ru ? 'Цикл включён' : 'Cycle enabled',
    manualDay: ru ? 'Ручной режим дня' : 'Manual day',
    editorialEnabledHint: ru
      ? 'Разрешает сбор и создание черновиков.'
      : 'Allows ingestion and draft creation.',
    manualDayHint: ru
      ? 'Подавляет автоматическую генерацию, пока владелец ведёт канал вручную.'
      : 'Suppresses generation while the owner runs the channel manually.',
    on: ru ? 'включено' : 'on',
    off: ru ? 'выключено' : 'off',
    saving: ru ? 'сохраняем…' : 'saving…',
    saved: ru ? 'Сохранено.' : 'Saved.',
    saveFailed: ru ? 'Не удалось сохранить настройку.' : 'The setting could not be saved.',
    lastRunTitle: ru ? 'Последняя генерация' : 'Last generation',
    lastRunNever: ru ? 'Генераций ещё не было.' : 'No generations yet.',
    lastRunHint: ru
      ? 'Результат последней генерации черновиков. Обновление источников — отдельная операция.'
      : 'Result of the latest draft generation. Source refresh is a separate operation.',
    runningNow: ru ? 'Генерация выполняется' : 'A generation is in progress',
    started: ru ? 'начат' : 'started',
    finished: ru ? 'завершён' : 'finished',
    completed: ru ? 'завершён' : 'completed',
    statusFailed: ru ? 'ошибка' : 'failed',
    draftsCount: ru ? 'черновиков' : 'drafts',
    blockedCount: ru ? 'заблокировано' : 'blocked',
    skippedCount: ru ? 'пропущено' : 'skipped',
    deliveredCount: ru ? 'доставлено в личный Telegram' : 'delivered to private Telegram',
    deliveryFailed: ru ? 'ошибок доставки' : 'delivery failures',
    refreshFailed: ru ? 'Не удалось обновить статус.' : 'Status could not be refreshed.',
    sourcesTitle: ru ? 'Источники' : 'Sources',
    sourcesHint: ru
      ? 'Разрешены только публичные Flow, Journal и Temple. Личные переписки, группы и DM не читаются.'
      : 'Only public Flow, Journal and Temple are allowed. Private chats, groups and DMs are never read.',
    sourceCount: ru ? 'событий за 14 дней' : 'events in 14 days',
    sourceLast: ru ? 'последнее событие' : 'last event',
    sourceNoEvents: ru ? 'нет событий в окне' : 'no events in the window',
    sourceLastRunFound: ru ? 'последний запуск нашёл события' : 'last run found events',
    sourceLastRunEmpty: ru ? 'последний запуск не нашёл событий' : 'last run found no events',
    sourceHasEvents: ru ? 'есть сохранённые события' : 'stored events are available',
    sourceNotRun: ru ? 'ещё не обновлялся' : 'not refreshed yet',
    sourceStatusSuccess: ru ? 'успешно' : 'success',
    sourceStatusEmpty: ru ? 'успешно · 0 событий' : 'success · 0 events',
    sourceStatusError: ru ? 'ошибка' : 'error',
    sourceFetchedAt: ru ? 'обновлено' : 'fetched',
    sourceLastSuccessAt: ru ? 'последняя успешная загрузка' : 'last successful fetch',
    sourceError: ru ? 'ошибка источника' : 'source error',
    refreshTitle: ru ? 'Обновить статус' : 'Refresh status',
    refreshHint: ru
      ? 'Одна операция: читает Flow, Journal и Temple, сохраняет новые события и пересчитывает комнату. Черновики не создаются, сообщения не отправляются.'
      : 'One operation: reads Flow, Journal and Temple, stores new events and recalculates the room. No drafts are created and no messages are sent.',
    refreshSuccess: ru ? 'Статус обновлён.' : 'Status refreshed.',
    refreshPartial: ru
      ? 'Статус обновлён частично: один или несколько источников недоступны, сохранённые события не удалены.'
      : 'Status refreshed partially: one or more sources are unavailable; stored events were kept.',
    refreshFailedStatus: ru
      ? 'Статус не обновлён: все источники вернули ошибку. Сохранённые события не изменены.'
      : 'Status was not refreshed: every source failed. Stored events were not changed.',
    refreshResultTitle: ru ? 'Результат обновления' : 'Refresh result',
    refreshedAt: ru ? 'время обновления' : 'refreshed at',
    storedEvents: ru ? 'сохранено событий' : 'stored events',
    events: ru ? 'событий' : 'events',
    formatsTitle: ru ? 'Форматы и причины пропуска' : 'Formats and skip reasons',
    formatsHint: ru
      ? 'Состояние рассчитано по сохранённым событиям. Переключателей форматов нет: backend не поддерживает отдельные настройки. Часовой пояс и периодичность заданы кодом.'
      : 'State is derived from stored events. There are no format switches because the backend has no per-format settings. Timezone and cadence are fixed in code.',
    formatReady: ru ? 'готов к сбору' : 'ready to compose',
    formatSkipped: ru ? 'пропущен' : 'skipped',
    formatBlocked: ru ? 'заблокирован проверкой' : 'blocked by validation',
    gate: ru ? 'условие' : 'gate',
    runTitle: ru ? 'Создать черновик' : 'Create a draft',
    runHint: ru
      ? 'Создаёт материалы только из уже сохранённых событий. Источники не обновляются, сообщения в Telegram не отправляются.'
      : 'Creates materials only from already stored events. Sources are not refreshed and no Telegram messages are sent.',
    runButton: ru ? 'Создать черновик' : 'Create draft',
    runningButton: ru ? 'Создаём…' : 'Creating…',
    previewButton: ru ? 'Предпросмотр (GET)' : 'Preview (GET)',
    previewingButton: ru ? 'Предпросматриваем…' : 'Previewing…',
    previewHint: ru
      ? 'Предпросмотр ничего не создаёт, не сохраняет и не отправляет.'
      : 'Preview creates, saves and sends nothing.',
    runDisabled: ru
      ? 'Сначала включите цикл и выключите ручной режим дня.'
      : 'Enable the cycle and turn off manual day first.',
    runSuccess: ru ? 'Генерация черновиков завершена.' : 'Draft generation completed.',
    runConflict: ru
      ? 'Запуск уже выполняется. Дождитесь завершения и повторите.'
      : 'A run is already in progress. Wait for it to finish and try again.',
    runFailed: ru ? 'Генерация не выполнена.' : 'Generation failed.',
    previewDone: ru
      ? 'Предпросмотр готов. Это не запуск: черновики не сохранены.'
      : 'Preview ready. This is not a run: no drafts were saved.',
    previewFailed: ru ? 'Предпросмотр недоступен.' : 'Preview is unavailable.',
    previewTitle: ru ? 'Предпросмотр (GET)' : 'Preview (GET)',
    previewNote: ru
      ? 'Только чтение. Ничего не создано, не отправлено и не опубликовано.'
      : 'Read-only. Nothing was created, sent or published.',
    runResultTitle: ru ? 'Результат генерации' : 'Generation result',
    draftsTitle: ru ? 'Черновики' : 'Drafts',
    draftsHint: ru
      ? 'Одобрение отправляет точный финальный предпросмотр в личный Telegram. Публикация — только отдельной кнопкой «Опубликовать в канал» в боте.'
      : 'Approval sends the exact final preview to the owner’s private Telegram. Publishing requires the separate “Publish to channel” button in the bot.',
    destination: ru
      ? 'Куда: личный Telegram владельца → канал только по отдельному подтверждению'
      : 'Destination: owner’s private Telegram → channel only after separate confirmation',
    noDrafts: ru ? 'Черновиков пока нет.' : 'No drafts yet.',
    noDraftsHint: ru
      ? 'Нажмите «Создать черновик», чтобы собрать материалы из сохранённых событий.'
      : 'Use “Create draft” to compose materials from stored events.',
    noPreviewDrafts: ru
      ? 'Предпросмотр не нашёл новых значимых событий.'
      : 'The preview found no new significant events.',
    inspect: ru ? 'Просмотреть итоговый текст' : 'Inspect final text',
    createdAt: ru ? 'создан' : 'created',
    sources: ru ? 'источники' : 'sources',
    audit: ru ? 'Аудит' : 'Audit',
    noAudit: ru ? 'Записей аудита пока нет.' : 'No audit entries yet.',
    approve: ru ? 'Одобрить' : 'Approve',
    edit: ru ? 'Изменить' : 'Edit',
    skip: ru ? 'Пропустить' : 'Skip',
    delay: ru ? 'Отложить на 24 ч' : 'Delay 24h',
    saveEdit: ru ? 'Сохранить правку' : 'Save edit',
    cancelEdit: ru ? 'Отмена' : 'Cancel',
    editLabel: ru ? 'Новая версия текста' : 'New draft text',
    testSend: ru ? '🧪 Тест в личный чат' : '🧪 Test to private chat',
    testSending: ru ? 'Отправляем тест…' : 'Sending test…',
    testSent: ru
      ? 'Тест отправлен в личный чат владельца. Черновик не одобрен и не опубликован.'
      : 'Test sent to the owner private chat. The draft was not approved or published.',
    testFailed: ru ? 'Тест не отправлен.' : 'The test was not sent.',
    actionDone: ru ? 'Действие записано в аудит.' : 'Action recorded in the audit journal.',
    actionFailed: ru ? 'Действие не выполнено.' : 'The action was not completed.',
    blockedTitle: ru ? 'Заблокированные форматы' : 'Blocked formats',
    skippedTitle: ru ? 'Пропущенные причины' : 'Skip reasons',
    violations: ru ? 'Нарушения проверки' : 'Validation violations',
    approvalWarnings: ru ? 'Некритичные замечания' : 'Non-blocking notes',
    draftsCreated: ru ? 'Создано черновиков' : 'Drafts created',
    notPersisted: ru ? 'не сохранено' : 'not saved',
    persisted: ru ? 'сохранено' : 'saved',
    storageUnavailable: ru
      ? 'Хранилище редакционных данных недоступно. Проверьте, применены ли редакционные миграции, и повторите.'
      : 'Editorial storage is unavailable. Check whether the editorial migrations are applied and try again.',
    refresh: ru ? 'Обновить статус' : 'Refresh status',
    refreshing: ru ? 'Обновляем…' : 'Refreshing…',
    lastEventNever: ru ? '—' : '—',
    ownerIdMissing: ru
      ? 'Telegram id владельца не настроен на сервере.'
      : 'The owner Telegram id is not configured on the server.',
    formatStateUnavailable: ru ? 'состояние неизвестно' : 'state unknown',
    manualDayOn: ru
      ? 'Ручной режим дня включён: генерация пропускается.'
      : 'Manual day is on: generation is skipped.',
    cycleOff: ru
      ? 'Цикл выключен: генерация пропускается.'
      : 'The cycle is off: generation is skipped.',
  };
}
