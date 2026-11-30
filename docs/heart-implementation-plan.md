# Heart profile — проверяемый план реализации

| Поле         | Значение                                                                        |
| ------------ | ------------------------------------------------------------------------------- |
| Task ID      | `6f6259f3-27e9-4433-ae17-1d9f865a13ec`                                          |
| Статус       | Discovery завершён. Feature-код, миграции и изменения `/temple` не добавлялись. |
| Дата         | 2026-11-30                                                                      |
| Репозиторий  | `merkurov1/newlove`                                                             |
| Ветка        | `pierrot/dev/integration`                                                       |
| Спецификация | [`docs/heart-profile-spec.md`](./heart-profile-spec.md)                         |

## 1. Краткое резюме

В репозитории уже есть всё, на что можно опереться для heart-профиля без
переписывания Temple:

- единое каноническое сердце Vigil (`vigil_hearts.id = 1`) с 24-часовым
  cooldown и серверным состоянием;
- `/you/[username]` — публичный профиль, который уже читает `public.users`,
  аватар, Flow и последние `temple_log` события;
- `/profile` — настройки профиля с Supabase Auth;
- `public.users.role` как единственный источник `ADMIN`;
- `temple_session` для Telegram и Supabase Auth для браузера;
- серверные completion-точки Vigil и Cast;
- приватный `temple_log` с публичной allowlist-проекцией;
- i18n для Temple на 5 языках;
- Jest и Playwright инфраструктура.

Чего нет:

- нет сущности «фрагмент сердца»;
- нет наград, ledger-таблицы, счётчика или API;
- нет сердца на профиле;
- нет тестов `/you/[username]` и нет визуальных тестов профиля;
- нет дизайн-ZIP профиля;
- в ТЗ нет правил, сколько фрагментов даёт каждое событие.

Поэтому следующий этап должен начинаться не с UI, а с утверждения дизайна и
таблицы наград. Этот документ фиксирует безопасный план: отдельное сердце
профиля, отдельная приватная ledger-таблица, серверные награды после уже
успешных событий, RLS + service role, никакого изменения `/temple` и
ритуальной механики.

## 2. Метод и границы проверки

Изучены (чтение кода, без запуска production-операций):

- `app/temple/*`, `app/vigil/*`, `app/cast/*`, `app/@modal/(.)cast/*`;
- `app/you/[username]/page.tsx`, `app/profile/*`,
  `components/profile/*`, `components/AuthContext.tsx`;
- `app/users/page.tsx`, `app/api/admin/users/route.ts`,
  `app/api/user/role/route.ts`, `lib/serverAuth.ts`,
  `lib/auth/profile.ts`, `app/admin/actions.ts`;
- `app/api/temple/auth/route.ts`, `app/api/temple/me/route.ts`,
  `lib/session.ts`, `lib/temple/identity.ts`, `lib/vigil/identity.ts`,
  `hooks/useTempleIdentity.ts`, `lib/temple/identityLinks.ts`;
- `app/api/telegram/webhook/route.ts`, `app/api/bot/route.ts`,
  `lib/telegram/*`, `lib/vigil/channel*`, `app/api/cron/vigil-outbox`;
- `app/api/vigil/claim/route.ts`, `lib/vigil/claim.ts`,
  `lib/vigil/flame.ts`, `lib/vigil/publicState.ts`,
  `lib/vigil/supporters.ts`, `app/api/vigil/state/route.ts`;
- `app/api/cast/route.ts`, `app/api/cast/capture/route.ts`,
  `lib/cast/captureToken.ts`, `lib/temple/publicTrace.ts`;
- `app/api/temple_logs/route.ts`, `app/api/temple_logs/chronicles/route.ts`,
  `app/api/temple/log/route.ts`, `lib/temple/feed.ts`,
  `lib/temple/feed.server.ts`, `lib/temple/chronicles.server.ts`;
- `lib/i18n/*`, `components/temple/*`, `components/i18n/*`;
- `migrations/*`, `sql/audit/*`, `docs/temple/*`, `docs/VIGIL_DAILY_RITUAL.md`,
  `docs/architecture/AUTH_IDENTITY_AND_SESSIONS.md`,
  `docs/architecture/ADR-001-telegram-supabase-identity-linking.md`;
- существующие Jest/Playwright тесты Temple, Vigil, Cast, temple_log, auth.

Не проверялось и не утверждается:

- фактическое состояние RLS/grants в production;
- применение миграций в production;
- реальный Telegram-клиент и реальная Supabase-сессия;
- содержимое дизайн-ZIP (его нет в репозитории).

## 3. Текущее состояние: что уже работает

### 3.1. `/temple`: одно каноническое сердце Vigil

**Файлы:** `app/temple/page.tsx`, `app/temple/TemplePageView.tsx`,
`app/temple/TempleClient.tsx`, `app/temple/heartGlow.ts`,
`app/temple/vigilRing.ts`, `app/temple/temple.module.css`,
`hooks/useVigilSupporters.ts`, `lib/vigil/*`.

**Что работает:**

- `/temple` — серверный компонент, передаёт `initialFeed` в клиент.
- Одно сердце на странице; оно связано с `/vigil`.
- Визуал строится из `resolveVigilFlame` (`lib/vigil/flame.ts`) и
  `resolveTempleHeartGlow` (`app/temple/heartGlow.ts`).
- Кольцо — `vigilRingProgress` (`app/temple/vigilRing.ts`), только
  проекция серверного remaining time.
- `useVigilSupporters` читает `/api/vigil/state`, обновляется по Realtime
  `temple_chronicle_signals` и периодическому polling.
- Сердце имеет состояния `lit`, `extinguished`, `unknown` и серверный
  cooldown.
- `VIGIL_CANONICAL_HEART_ID = 1` (`lib/vigil/heart.ts`); отдельного
  per-entry/per-chat сердца нет.
- Cooldown: `vigil_spark_claims` (private, RLS on, no policies, service role).
- Shared flame: `vigil_hearts.last_lit_at`; публично читаются только
  безопасные колонки.
- Есть тесты: `app/temple/__tests__/TempleClient.test.tsx`,
  `app/temple/__tests__/heartGlow.test.ts`,
  `app/temple/__tests__/vigilRing.test.ts`,
  `lib/vigil/__tests__/sharedFlameSurfaces.test.ts`,
  `lib/vigil/__tests__/flame.test.ts`,
  `lib/vigil/__tests__/claim.test.ts`,
  Playwright `tests/temple-sanctuary.spec.ts`.

**Вывод:** это сердце **не трогаем**. Новое сердце профиля — отдельная
презентационная сущность, не связанная с `vigil_hearts.id = 1` как с
хранилищем прогресса.

### 3.2. `/you/[username]`: публичный профиль

**Файл:** `app/you/[username]/page.tsx`.

Что уже есть:

- `dynamic = 'force-dynamic'`;
- lookup `public.users` по UUID или username через service role;
- аватар из Supabase Auth `user_metadata`;
- Flow-элементы из `items` (публичные, `metadata.flow.author_id`);
- последние 10 `temple_log` событий по `user_id`;
- `redactPublicTempleTrace` для legacy-сообщений;
- метаданные с canonical URL и `robots: noindex`;
- Tailwind-верстка `max-w-3xl`, адаптивные `sm:` классы.

Чего нет:

- сердца и фрагментов;
- отдельного профильного API;
- тестов страницы;
- пагинации Temple-событий и защиты от очень старых приватных сообщений
  (сейчас есть только redaction allowlist);
- i18n — строки захардкожены на английском.

### 3.3. `/profile`: настройки профиля

**Файлы:** `app/profile/page.tsx`, `app/profile/actions.ts`,
`components/profile/ProfileForm.js`, `components/profile/SubscriptionToggle.js`,
`components/profile/ProfileGuest.tsx`.

Что уже есть:

- Supabase Auth session; гость видит `ProfileGuest`;
- чтение `public.users` по `authUser.id`;
- форма username/name/bio/website;
- серверная валидация username, длины полей, website;
- upsert `public.users` с `onConflict: 'id'`;
- `revalidatePath('/profile')` и `revalidatePath('/you/<username>')`;
- `SubscriptionToggle` для `is_subscribed`.

Чего нет:

- сердца;
- отображения фрагментов;
- отдельного API для прогресса;
- i18n.

### 3.4. users / roles

**Файлы:** `lib/serverAuth.ts`, `lib/auth/profile.ts`,
`app/api/user/role/route.ts`, `app/api/auth/me/route.ts`,
`app/api/admin/users/route.ts`, `app/admin/actions.ts`,
`app/users/page.tsx`, `migrations/2025-11-09_add_role_column.sql`,
`migrations/2026-10-30_security_hardening_private_data.sql`,
`migrations/2026-11-03_auth_role_consolidation.sql`,
`migrations/2026-11-20_auth_role_source_and_rpc_hardening.sql`.

Что уже работает:

- `public.users` — canonical profile; `public.profiles` — legacy fallback;
- `public.users.role` — canonical role, `ADMIN` / `USER`;
- `requireAdmin`, `/api/auth/me`, `/api/user/role`, `/api/admin/users` читают
  роль из `public.users`;
- RLS-предикат `public.is_current_user_admin()` выровнен на `users.role`;
- `adminUpdateUserRole` пишет `ADMIN`/`USER` в `public.users` и зеркалит
  metadata только для UI;
- `AuthContext` читает `public.users`, при отсутствии — `public.profiles`, и
  вызывает `/api/auth/upsert`.

Риски:

- legacy `migrations/2025-11-09_add_role_column.sql` использует default
  `'user'`, а код сравнивает с `'ADMIN'`; это уже нормализуется
  `toUpperCase()`/`requireAdmin`, но новые SQL-предикаты должны использовать
  `upper(coalesce(role,''))`.
- нельзя добавлять fragment-поля в `users` без RLS/grants review; лучше
  отдельная таблица.
- `ADMIN` не должен получать bypass на cap/награды.

### 3.5. `temple_session`, Telegram и Supabase Auth

**Файлы:** `app/api/temple/auth/route.ts`, `app/api/temple/me/route.ts`,
`lib/session.ts`, `lib/temple/identity.ts`, `lib/vigil/identity.ts`,
`lib/temple/identityLinks.ts`, `hooks/useTempleIdentity.ts`,
`app/api/temple/identity/link/route.ts`.

Что уже работает:

- `/api/temple/auth` принимает только HMAC-verified Telegram `initData`,
  upsert-ит `temple_users`, подписывает JWT `temple_session` на 30 дней,
  ставит HttpOnly cookie (`SameSite=None`, Secure в production).
- `NEXT_JWT_SECRET`/`NEXTAUTH_SECRET` обязателен, минимум 32 символа.
- `/api/temple/me` игнорирует legacy `temple_user` и принимает только
  verified Supabase session или signed `temple_session`.
- `resolveTempleIdentity` precedence: bearer → signed temple token → Supabase
  bearer; namespace `tg:` / `sb:`.
- `resolveVigilIdentity` после проверки credentials может заменить ключ на
  `lnk:<link id>` при активной explicit link.
- `temple_identity_links` — additive, RLS on, service role only; link
  создаётся только при proof of both sessions.
- `useTempleIdentity` не доверяет `initDataUnsafe`, sessionStorage или
  клиентскому имени.

Вывод: награды должны использовать эти же проверенные identity. Нельзя
вводить новый способ аутентификации и нельзя добавлять fragment state в JWT.

### 3.6. Telegram bot handlers

**Файлы:** `app/api/bot/route.ts`, `app/api/telegram/webhook/route.ts`,
`lib/telegram/*`, `app/api/cron/vigil-outbox/route.ts`,
`lib/vigil/channelNotification.ts`, `lib/vigil/channelOutbox.ts`.

Что уже работает:

- `/api/bot` — grammy, owner-only, команды `/research`, `/check`, фото/чат,
  публикация в канал; не является ритуальным completion.
- `/api/telegram/webhook` — принимает Telegram update только с secret,
  создаёт private Flow draft, idempotency через `ingest_log`.
- Vigil channel announcement идёт через `notifyVigilChannelSpark` + outbox,
  не через bot handler.
- Mini App auth идёт через `/api/temple/auth`, не через bot handler.

Вывод: **не начислять фрагменты из bot handler**. Bot не должен становиться
новым доверенным источником наград. Если позже понадобится показать прогресс
в боте, читать только серверный агрегат.

### 3.7. Vigil claim

**Файлы:** `app/api/vigil/claim/route.ts`, `lib/vigil/claim.ts`,
`lib/vigil/cooldown.ts`, `migrations/2026-11-16_vigil_spark_cooldown.sql`,
`migrations/2026-11-26_vigil_lifetime_metrics.sql`,
`migrations/2026-11-27_vigil_spark_metrics_reconcile.sql`,
`migrations/2026-11-28_temple_identity_links.sql`.

Что уже работает:

- `POST /api/vigil/claim`:
  - rate limit 20/min/IP;
  - только verified identity;
  - legacy `id` принимается, но никогда не выбирает heart;
  - canonical heart id 1;
  - `claimVigilSpark` делает upsert cooldown row + conditional UPDATE
    `last_spark_at <= now - 24h` как атомарный lock;
  - после успеха обновляет `vigil_hearts`, пишет `temple_log`
    `VIGIL_SPARK`, вызывает channel notification и analytics;
  - ошибка `temple_log`/notification не отменяет spark.
- `GET /api/vigil/claim` возвращает cooldown status.
- `GET /api/vigil/state` — публичный агрегат `supporterCount`, flame,
  lifetime metrics.
- Тесты: `app/api/vigil/claim/__tests__/route.test.ts`,
  `lib/vigil/__tests__/claim.test.ts`,
  `lib/vigil/__tests__/cooldown.test.ts`,
  `lib/vigil/__tests__/publicState.test.ts`.

**Точка награды:** после `result.allowed === true`, с
`result.lastSparkAt` и уже проверенной identity. Ошибка награды не должна
менять ответ spark.

### 3.8. Cast completion

**Файлы:** `app/api/cast/route.ts`, `app/api/cast/capture/route.ts`,
`lib/cast/captureToken.ts`, `lib/temple/publicTrace.ts`,
`app/cast/CastClient.tsx`, `app/@modal/(.)cast/page.tsx`.

Что уже работает:

- `POST /api/cast` принимает ровно 10 ответов, 9 диагностических + 1
  ритуальный threshold;
- проверяет language `en/ru/de/fr/es`, длины, общий размер;
- вызывает DeepSeek/OpenRouter, нормализует JSON, проверяет archetype,
  agency_index, scores, текстовые поля;
- вставляет `casts` с `answers` только для Supabase user, для анонима —
  пустой массив;
- пишет `temple_log` `CAST` с фиксированным сообщением
  `Completed the Cast ritual.`; archetype/answers туда не попадают;
- возвращает `analysis`, `recordId`, `captureToken`;
- `/api/cast/capture` — 10/hour/IP, HMAC token, привязка к record id +
  created_at; обновляет email/status.

Чего нет / риски:

- у основного `POST /api/cast` нет per-user/per-IP rate limit и нет
  idempotency key; повторный запрос создаёт новый `casts` record;
- `captureToken` нельзя логировать/публиковать;
- `casts.answers`, `analysis`, `archetype` приватны;
- награда за Cast должна быть только после успешной вставки `record.id` и
  не должна вызывать повторный AI-запрос.

**Точка награды:** после `record.id` и успешной `temple_log` вставки, с
`event_key = cast:<record.id>`. Не начислять при ошибке AI, невалидном JSON,
ошибке `casts` insert, capture-only запросе или повторном использовании
capture token.

### 3.9. `temple_log`

**Файлы:** `app/api/temple_logs/route.ts`,
`app/api/temple_logs/chronicles/route.ts`, `app/api/temple/log/route.ts`,
`lib/temple/feed.ts`, `lib/temple/feed.server.ts`,
`lib/temple/chronicles.server.ts`, `lib/temple/publicTrace.ts`,
`migrations/2026-11-25_temple_chronicles_public_memory.sql`,
`migrations/2026-11-27_temple_privacy_hardening.sql`,
`migrations/2026-11-27_temple_analytics.sql`,
`docs/temple/CHRONICLES_MODEL.md`.

Что уже работает:

- `temple_log` — private operational log, RLS on, no anon/authenticated
  grants, service role only;
- публичная проекция только через серверные routes;
- `projectPublicTempleEvent` возвращает allowlist: id, ritual, label,
  description, occurredAt, opt-in visitor;
- `VIGIL`, `VIGIL_SPARK`, `CAST`, `TRIBUTE` не принимаются через публичный
  `/api/temple_logs` POST;
- `MODAL_OPEN`/`INTENSITY` — incomplete, не completion;
- `ABSOLUTION` всегда anonymous;
- `CAST` message фиксированный, без archetype/answers;
- `temple_chronicle_signals` — public-safe Realtime hint;
- analytics — отдельные private tables, `ritual_complete` только с trusted
  server routes.

**Вывод:** `temple_log` не должен быть единственным источником наград.
Публичный `/api/temple_logs` POST может быть вызван клиентом с валидной
сессией, поэтому начислять из него фрагменты нельзя без отдельного
server-verified completion.

### 3.10. i18n

**Файлы:** `lib/i18n/config.ts`, `lib/i18n/temple.ts`,
`lib/i18n/templeFr.ts`, `lib/i18n/templeEs.ts`,
`components/temple/TempleLocaleProvider.tsx`,
`components/i18n/TempleLanguageSwitcher.tsx`.

Что уже работает:

- 5 языков Temple: `en`, `ru`, `de`, `fr`, `es`;
- locale routes `/ru/temple`, `/de/temple`, `/fr/temple`, `/es/temple`;
- копирайт Vigil/cooldown/supporters/heartAria;
- тесты `lib/i18n/__tests__/temple.test.ts`,
  `components/i18n/__tests__/TempleLanguageSwitcher.test.tsx`.

Чего нет:

- профиль `/you/[username]` и `/profile` не локализованы;
- нет строк для «сердце», «фрагмент», «0 из 100», «собрано»;
- нет решения, должен ли профиль следовать Temple locale.

**План:** не выдумывать переводы. Добавить `lib/i18n/heart.ts` только после
утверждения текстов; до этого — English fallback и явная пометка. Если
профиль должен следовать Temple locale, переиспользовать `TempleLanguage` и
`TEMPLE_LANGUAGE` без создания нового locale router.

### 3.11. Миграции

Релевантные существующие миграции:

- `2025-11-08_sync_subscribers_users.sql` — базовая `public.users`;
- `2025-11-09_add_role_column.sql` — `users.role` default `'user'`;
- `2026-10-30_security_hardening_private_data.sql` — RLS/grants для
  `users`, `casts`, `temple_log` и др.;
- `2026-11-16_vigil_spark_cooldown.sql` — `vigil_spark_claims`;
- `2026-11-25_temple_chronicles_public_memory.sql` — public-safe signals;
- `2026-11-26_vigil_lifetime_metrics.sql` — lifetime metrics;
- `2026-11-27_temple_privacy_hardening.sql` — temple_log/hearts privacy;
- `2026-11-27_vigil_spark_metrics_reconcile.sql` — идемпотентный reconcile;
- `2026-11-28_temple_identity_links.sql` — explicit links;
- `2026-12-20_pierrot_dev_execution_modes.sql` — текущий верхний
  репозиторный filename (не означает production max).

Правила из `migrations/README.md`:

- новый version должен быть strictly greater `max(supabase_migrations.version)`
  и всех репозиторных версий;
- filename = `YYYY-MM-DD_<snake_case>.sql`;
- не переписывать историю;
- не применять к production в этой задаче;
- миграция должна быть additive/idempotent.

**Риск:** базовые `users`, `casts`, `temple_log` создавались вне managed
миграций (часть — manual SQL). Новая миграция не должна предполагать, что
она может пересоздать эти таблицы. Только `create table if not exists` для
новой ledger-таблицы и `create or replace view`.

### 3.12. Тесты

Существующие релевантные тесты:

| Область      | Файлы                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Temple heart | `app/temple/__tests__/*.test.ts(x)`                                                                                           |
| Vigil        | `lib/vigil/__tests__/*.test.ts`, `app/api/vigil/claim/__tests__/route.test.ts`, `app/api/vigil/state/__tests__/route.test.ts` |
| Cast         | `app/api/cast/__tests__/route.test.ts`, `app/api/cast/capture/__tests__/route.test.ts`, `app/cast/__tests__/*.test.ts(x)`     |
| temple_log   | `app/api/temple_logs/__tests__/route.test.ts`, `.../chronicles/__tests__/route.test.ts`, `lib/temple/__tests__/*.test.ts`     |
| auth/roles   | `lib/auth/__tests__/profile.test.ts`, `lib/temple/__tests__/identity.test.ts`                                                 |
| Playwright   | `tests/temple-sanctuary.spec.ts` (desktop/tablet/mobile 390×844/Telegram)                                                     |

Чего нет:

- тестов `/you/[username]`;
- тестов `/profile`;
- тестов сердца профиля;
- visual regression для профиля;
- тестов ledger/наград.

## 4. Сопоставление требований с реальными файлами и таблицами

| Требование                          | Реальные файлы / таблицы / API                          | Статус                     | Что делать                                                                 |
| ----------------------------------- | ------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| Сердце из 100 фрагментов на профиле | `app/you/[username]/page.tsx`, `app/profile/page.tsx`   | Нет                        | Добавить отдельный heart-компонент и серверный агрегат.                    |
| Состояния 0/3/38/100                | Новый `components/heart/*`; фикстуры                    | Нет                        | Чистая функция + детерминированный SVG; тесты 0/3/38/100.                  |
| Публичный профиль                   | `app/you/[username]/page.tsx`, `public.users`           | Есть база                  | Добавить `loadHeartSummary(profile.id)`; не ломать Flow/Temple/метаданные. |
| Настройки профиля                   | `app/profile/page.tsx`, `app/profile/actions.ts`        | Есть база                  | Добавить read-only heart card; не добавлять запись фрагментов в action.    |
| Desktop                             | Tailwind в `/you`                                       | Частично                   | Проверить desktop; точная сетка — из дизайна.                              |
| Telegram 390px                      | Playwright `390×844` в `tests/temple-sanctuary.spec.ts` | Инфраструктура есть        | Добавить профильный visual/e2e тест на 390px.                              |
| `app/temple`                        | `app/temple/*`, `lib/vigil/*`                           | Работает                   | Не переписывать; переиспользовать только идеи/токены, не состояние.        |
| Vigil claim                         | `app/api/vigil/claim/route.ts`, `lib/vigil/claim.ts`    | Работает                   | Добавить best-effort award после `allowed`.                                |
| Cast completion                     | `app/api/cast/route.ts`, `casts`                        | Работает                   | Добавить best-effort award после `record.id`; не менять AI/лимиты.         |
| `temple_log`                        | `app/api/temple_logs/*`, `lib/temple/feed.ts`           | Работает                   | Не менять схему; не использовать как ledger; public projection не трогать. |
| users/roles                         | `public.users`, `lib/serverAuth.ts`, `/api/user/role`   | Работает                   | Не менять; `ADMIN` без bypass.                                             |
| `temple_session`                    | `/api/temple/auth`, `lib/temple/identity.ts`            | Работает                   | Не менять; награды только после verified identity.                         |
| Telegram bot                        | `app/api/bot`, `app/api/telegram/webhook`               | Работает                   | Не добавлять награды; бот не completion.                                   |
| i18n                                | `lib/i18n/*`                                            | Temple есть, профиль нет   | Добавить строки только после утверждения; 5 языков Temple.                 |
| Миграции                            | `migrations/*`, `migrations/README.md`                  | Есть процесс               | Новая additive ledger-миграция; не применять в production.                 |
| Тесты                               | Jest + Playwright                                       | Есть для Temple/Vigil/Cast | Добавить heart/profile/award тесты.                                        |

## 5. Что уже работает, что переиспользуем, что добавляем

### 5.1. Уже работает (не переписывать)

- `/temple` и все ритуалы;
- общий Vigil heart и cooldown;
- `/you/[username]` базовый профиль;
- `/profile` настройки;
- users/roles;
- temple_session / Supabase Auth;
- `temple_log` privacy projection;
- Cast AI flow и capture token;
- Telegram bot/webhook/outbox.

### 5.2. Переиспользуем

- `resolveTempleIdentity` / `resolveVigilIdentity` для identity;
- `findActiveIdentityLink` для `lnk:` → Supabase user;
- `public.users.id` как ключ публичного профиля;
- `lib/serverAuth` service-role client;
- `lib/temple/publicTrace` для redaction;
- `TempleLanguage` и i18n паттерн;
- Playwright `390×844` и desktop viewports;
- Jest `/** @jest-environment node */` для route/helper tests;
- `assertServerOnly` для server-only модулей.

### 5.3. Добавляем (следующая feature-фаза)

- `lib/heart/constants.ts` — `HEART_FRAGMENT_TOTAL = 100`, типы;
- `lib/heart/state.ts` — чистая функция `buildHeartSummary`;
- `lib/heart/fragments.server.ts` — `awardHeartFragment`,
  `loadHeartSummary` (server-only);
- `components/heart/HeartMosaic.tsx` + CSS module;
- `components/profile/HeartCard.tsx`;
- `lib/i18n/heart.ts` (после утверждения текстов);
- `app/you/[username]/page.tsx` — read-only heart;
- `app/profile/page.tsx` — read-only heart;
- `migrations/<version>_heart_fragment_awards.sql`;
- тесты `lib/heart/__tests__/*`, `components/heart/__tests__/*`,
  `app/you/[username]/__tests__/*`, `tests/heart-profile.spec.ts`;
- точечные award-вызовы в `app/api/vigil/claim/route.ts` и
  `app/api/cast/route.ts`.

## 6. Предлагаемая схема данных (не применена в этом этапе)

Ниже — **проект**, а не миграция. В этом этапе SQL не добавляется.

```sql
-- Иллюстративный проект. Не применять без review и staging.
begin;

create table if not exists public.heart_fragment_awards (
  id bigint generated always as identity primary key,
  -- tg:<id> | sb:<uuid> | lnk:<link id>
  subject_key text not null,
  -- только проверенный Supabase user id; null для Telegram-only
  supabase_user_id text,
  -- allowlist источников; не принимать произвольную строку от клиента
  source text not null check (
    source in ('VIGIL_SPARK', 'CAST')
  ),
  -- серверный idempotency key, например vigil:<identity>:<timestamp>
  -- или cast:<record id>
  event_key text not null unique,
  -- 1..100; в первой фазе всегда 1
  fragment_delta smallint not null default 1
    check (fragment_delta > 0 and fragment_delta <= 100),
  awarded_at timestamptz not null default now(),
  -- только безопасные служебные поля; никогда answers/archetype/analysis
  metadata jsonb not null default '{}'::jsonb
);

comment on table public.heart_fragment_awards is
  'Private server-only ledger of heart fragments. Never stores Cast answers, archetype or analysis.';

create index if not exists heart_fragment_awards_user_idx
  on public.heart_fragment_awards (supabase_user_id, awarded_at desc);

create index if not exists heart_fragment_awards_subject_idx
  on public.heart_fragment_awards (subject_key, awarded_at desc);

alter table public.heart_fragment_awards enable row level security;

-- Никаких policies для anon/authenticated: доступ только service role.
revoke all on table public.heart_fragment_awards from public, anon, authenticated;
grant all on table public.heart_fragment_awards to service_role;

create or replace view public.heart_fragment_totals as
select
  supabase_user_id as user_id,
  least(coalesce(sum(fragment_delta), 0), 100)::int as fragments,
  min(awarded_at) as first_award_at,
  max(awarded_at) as last_award_at
from public.heart_fragment_awards
where supabase_user_id is not null
group by supabase_user_id;

comment on view public.heart_fragment_totals is
  'Aggregate-only heart progress. Capped at 100. Service-role only.';

revoke all on public.heart_fragment_totals from public, anon, authenticated;
grant select on public.heart_fragment_totals to service_role;

commit;
```

### 6.1. Почему отдельная таблица, а не `users` или `temple_log`

- `users` уже публично читается в ограниченном виде и защищён RLS; добавление
  счётчика в `users` расширяет публичную поверхность и усложняет grants.
- `temple_log` — операционный лог, не ledger; он допускает legacy-строки,
  отсутствие `user_id` у Telegram и повторные completion-события.
- отдельная ledger-таблица даёт атомарную идемпотентность по `event_key` и
  позволяет не раскрывать приватные события.
- `least(sum(...), 100)` гарантирует cap 100 на чтении и не требует
  destructive update.

### 6.2. Telegram-only и `lnk:`

`resolveVigilIdentity` уже умеет вернуть `lnk:<link id>` для явно
привязанной пары. В ledger:

- `subject_key` = canonical key из resolver;
- `supabase_user_id` = `link.supabaseUserId` при активной link, иначе
  `identity.userId` только если `identity.source === 'supabase'`;
- для Telegram-only `supabase_user_id = null`.

Публичный профиль агрегирует только `supabase_user_id`. Старые Telegram-only
награды **не переносятся** при привязке (соответствует ADR: no history
transfer). Это допущение A-07; если владелец хочет retroactive merge, нужна
отдельная операция и audit.

### 6.3. Ограничение размера и приватность

- `metadata` не должен содержать `answers`, `analysis`, `archetype`,
  `agency_index`, `scores`, `email`, `telegram_id`.
- Лучше вообще не заполнять `metadata` в первой фазе; поле оставлено для
  будущего audit, но не для UI.
- Публичный профиль не должен читать ledger напрямую; только view/aggregate
  через server helper.
- Realtime на ledger не включать.

## 7. Серверная модель наград

### 7.1. Чистые функции

`lib/heart/constants.ts`:

```ts
export const HEART_FRAGMENT_TOTAL = 100;

export type HeartState = 'empty' | 'partial' | 'complete';

export type HeartSummary = {
  fragments: number;
  total: typeof HEART_FRAGMENT_TOTAL;
  state: HeartState;
};
```

`lib/heart/state.ts`:

```ts
export function clampHeartFragments(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(HEART_FRAGMENT_TOTAL, Math.floor(numeric)));
}

export function buildHeartSummary(value: unknown): HeartSummary {
  const fragments = clampHeartFragments(value);
  return {
    fragments,
    total: HEART_FRAGMENT_TOTAL,
    state: fragments === 0 ? 'empty' : fragments >= HEART_FRAGMENT_TOTAL ? 'complete' : 'partial',
  };
}
```

Это позволяет протестировать 0/3/38/100 без БД.

### 7.2. Server-only helper

`lib/heart/fragments.server.ts`:

- `assertServerOnly('lib/heart/fragments.server')`;
- `loadHeartSummary(supabaseAdmin, userId): Promise<HeartSummary | null>`;
- `awardHeartFragment({ supabaseAdmin, identity, source, eventKey, delta = 1 })`;
- использует `findActiveIdentityLink` для `supabase_user_id`;
- `insert` с `onConflict: 'event_key', ignoreDuplicates: true`;
- `event_key` обязателен, генерируется только сервером;
- ошибки логируются через `console.warn`, не пробрасываются в ритуал;
- при отсутствии таблицы (миграция не применена) возвращает
  `{ awarded: false, reason: 'unavailable' }`;
- не читает `casts.answers`, `casts.analysis`, `casts.archetype`.

Псевдокод:

```ts
const link = await findActiveIdentityLink(supabaseAdmin, identity);
const supabaseUserId =
  link?.supabaseUserId ?? (identity.source === 'supabase' ? identity.userId : null);

if (!supabaseUserId && identity.source !== 'telegram') {
  return { awarded: false, reason: 'anonymous' };
}

const { error } = await supabaseAdmin.from('heart_fragment_awards').insert(
  {
    subject_key: identity.key,
    supabase_user_id: supabaseUserId,
    source,
    event_key: eventKey,
    fragment_delta: Math.max(1, Math.min(100, Math.floor(delta))),
  },
  { onConflict: 'event_key', ignoreDuplicates: true }
);
```

### 7.3. Контракт наград по событиям

| Событие                     | `source`       | `event_key`                            | Когда вызывать                                         | Когда не вызывать                                                                |
| --------------------------- | -------------- | -------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Vigil spark                 | `VIGIL_SPARK`  | `vigil:${identity.key}:${lastSparkAt}` | После `claimVigilSpark` вернул `allowed: true`         | 401, 429 cooldown, ошибка claim, ошибка identity                                 |
| Cast                        | `CAST`         | `cast:${record.id}`                    | После успешной вставки `casts` и получения `record.id` | ошибка AI, невалидный JSON, ошибка insert, capture-only, повторный capture token |
| Calm/Ash/Absolution/Whisper | не входит в v1 | —                                      | —                                                      | публичный `/api/temple_logs` не является доверенным completion                   |
| Tribute                     | не входит в v1 | —                                      | —                                                      | до отдельного решения по Stripe verified payment                                 |

### 7.4. Ошибки и наблюдаемость

- Награда — best-effort: не менять HTTP-статус ритуала.
- Логировать только `source`, `eventKey`-hash/короткий вид, `reason`;
  не логировать identity key, email, Cast answers.
- Если ledger недоступен, ритуал продолжает работать.
- Если награда не создана, публичный профиль показывает текущий агрегат,
  а не выдуманное число.

## 8. Точки интеграции (точные файлы)

### 8.1. Чтение профиля

| Файл                                      | Изменение                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/you/[username]/page.tsx`             | Импортировать `loadHeartSummary`; вызвать параллельно с `getAuthAvatar`/`getFlowItems`/`getTempleEvents`; передать результат в `HeartCard`. |
| `app/profile/page.tsx`                    | Загрузить `loadHeartSummary` для `authUser.id`; показать read-only heart card.                                                              |
| `components/profile/HeartCard.tsx`        | Новый компонент: `HeartMosaic` + число + состояние + accessible label.                                                                      |
| `components/heart/HeartMosaic.tsx`        | Новый SVG-компонент; принимает `fragments`, `total`, `state`, `label`.                                                                      |
| `components/heart/HeartMosaic.module.css` | Новый CSS module; responsive, reduced motion.                                                                                               |

### 8.2. Запись наград

| Файл                                             | Изменение                                                                                     |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `app/api/vigil/claim/route.ts`                   | После успешного claim и analytics вызвать `awardHeartFragment`; не менять response shape.     |
| `app/api/cast/route.ts`                          | После `casts` insert и `temple_log` вызвать `awardHeartFragment`; не менять AI-вызов и ответ. |
| `lib/heart/fragments.server.ts`                  | Новый helper; service role.                                                                   |
| `migrations/<version>_heart_fragment_awards.sql` | Новая additive-таблица/view; не применять локально к production.                              |

### 8.3. Что не трогать

- `app/temple/*` — не переписывать;
- `lib/vigil/claim.ts` — не менять cooldown;
- `lib/vigil/heart.ts` — canonical heart id 1;
- `app/api/temple_logs/route.ts` — не добавлять награды;
- `app/api/bot/route.ts`, `app/api/telegram/webhook/route.ts` — не добавлять
  награды;
- `app/profile/actions.ts` — не добавлять fragment writes;
- `public.users` — не добавлять fragment-колонки;
- `temple_log` — не менять схему;
- `casts` — не менять схему и не читать analysis в профиле.

## 9. Визуальный план

### 9.1. Компонент

`HeartMosaic` должен быть детерминированным и SSR-стабильным:

- `viewBox="0 0 100 100"` или эквивалент;
- 100 фрагментов с фиксированными индексами (не случайный порядок);
- заполнение первых `fragments` фрагментов или маска, заданная дизайном;
- `aria-label`: «Heart: 38 of 100 fragments» (текст — после утверждения);
- `role="img"`; при необходимости `aria-live="polite"` только на числовом
  статусе, не на каждом фрагменте;
- `prefers-reduced-motion: reduce` отключает pulse/мерцание;
- никаких тяжёлых canvas/WebGL — только SVG/CSS, чтобы работало в Telegram
  WebView.

### 9.2. Состояния

| `fragments` | `state`    | Визуальная проверка                            |
| ----------- | ---------- | ---------------------------------------------- |
| `0`         | `empty`    | пустая рамка/контур, ни одного filled fragment |
| `3`         | `partial`  | ровно 3 filled                                 |
| `38`        | `partial`  | ровно 38 filled                                |
| `100`       | `complete` | 100 filled, целое сердце                       |

### 9.3. Desktop и 390px

- Desktop: сердце не должно вытеснять Flow/Temple-секции; ширина профиля
  остаётся в существующем `max-w-3xl` или согласованной сетке.
- 390px: одна колонка, сердце не шире контейнера, нет горизонтального
  overflow, safe-area не перекрывает контент.
- Точные breakpoint/размеры — из дизайна; текущее предложение:
  mobile-first, `max-width: 320px` для сердца, `width: 100%`.

### 9.4. Дизайн-ZIP

Не найден. Не выдумывать форму, палитру, шрифт и анимации. Если макет
появится, обновить `docs/heart-profile-spec.md` §5 и этот раздел.

## 10. i18n план

- Не добавлять переводы без утверждённых строк.
- Если профиль должен следовать Temple locale — использовать
  `TempleLanguage` и `lib/i18n/config.ts`, не создавать новый router.
- Новый модуль `lib/i18n/heart.ts` с `en/ru/de/fr/es` и типом
  `HeartCopy`:
  - `heartLabel(fragments, total)`;
  - `empty`, `partial`, `complete`;
  - `unavailable`.
- Пока строки не утверждены, использовать English fallback и явно указать
  это в UI-тестах.
- `hreflang`/canonical для `/you` не менять без отдельного решения: профиль
  сейчас `noindex` и не имеет языковых URL.

## 11. Риски совместимости и миграций

| Риск                      | Влияние                                                                                                    | Митигация                                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users` vs `profiles`     | Награда привязана к `users.id`, а legacy-аккаунт может существовать только в `profiles`.                   | Перед наградой/чтением убедиться, что canonical `users` row существует; `AuthContext` уже вызывает `/api/auth/upsert`, но server route должен fail closed/показать 0, не создавать фейк. |
| Telegram-only             | Нет `public.users` row → нет публичного `/you` профиля.                                                    | Хранить `subject_key`, `supabase_user_id = null`; после explicit link новые награды идут в Supabase; старые не переносить (A-07).                                                        |
| `lnk:` и Cast             | `POST /api/cast` использует `resolveTempleIdentity`, не `resolveVigilIdentity`; linked key не применяется. | В award helper вызывать `findActiveIdentityLink` и использовать `link.supabaseUserId`; не менять Cast identity contract.                                                                 |
| Дубли Cast                | Основной `POST /api/cast` не имеет idempotency/лимита; повтор создаёт новый record.                        | `event_key = cast:<record.id>` защищает только один record; добавить award-лимит 1/UTC-сутки на пользователя (A-08) или отдельный idempotency слой. Не менять AI guardrails.             |
| `temple_log` как источник | Лог допускает legacy, анонимные и повторные события.                                                       | Не считать фрагменты по логу; ledger — источник истины.                                                                                                                                  |
| RLS/grants                | Ошибка в grants может открыть ledger.                                                                      | RLS on, no policies, revoke all from anon/authenticated, grant service_role; тест на миграцию.                                                                                           |
| Public Realtime           | Сырые награды могут утечь.                                                                                 | Не добавлять ledger в `supabase_realtime`.                                                                                                                                               |
| Role casing               | `'user'` vs `'USER'`, `'admin'` vs `'ADMIN'`.                                                              | Использовать `upper(coalesce(role,''))`; не менять существующие проверки.                                                                                                                |
| Migration version         | Репозиторий содержит future-dated версии до `2026-12-20`; production max неизвестен.                       | Выделить version > `max(schema_migrations)` и > всех repo-версий; проверить `scripts/audit-migration-history.mjs`.                                                                       |
| Base tables manual        | `users`/`casts`/`temple_log` создавались вне managed migrations.                                           | Новая миграция не пересоздаёт их; только `create table if not exists` для ledger.                                                                                                        |
| `/temple` coupling        | Соблазн переиспользовать `vigil_hearts` для профиля.                                                       | Профиль хранит фрагменты отдельно; `/temple` не трогать.                                                                                                                                 |
| Design ZIP отсутствует    | Нельзя финализировать визуал.                                                                              | Явный блокер; временная композиция только по письменному согласованию.                                                                                                                   |
| i18n                      | Профиль сейчас English-only.                                                                               | Не выдумывать переводы; English fallback до утверждения.                                                                                                                                 |
| Privacy                   | Публичный профиль может случайно показать Cast archetype.                                                  | Публичный контракт только `fragments/total/state`; тест на отсутствие `archetype`/answers.                                                                                               |

## 12. План тестов

### 12.1. Unit

`lib/heart/__tests__/fragments.test.ts`:

- `0 → empty`, `3 → partial`, `38 → partial`, `100 → complete`;
- `-1`, `101`, `NaN`, `'38'`, `null` → clamp/0;
- `total` всегда 100;
- детерминированный порядок фрагментов.

`lib/heart/__tests__/fragments.server.test.ts`:

- `awardHeartFragment` создаёт запись для Supabase identity;
- `event_key` duplicate → не создаёт вторую;
- Telegram-only → `supabase_user_id = null`;
- linked identity → `supabase_user_id` из link;
- anonymous → отказ;
- ошибка БД/отсутствие таблицы → `{ awarded:false }`, не throw;
- metadata не содержит Cast answers/archetype;
- cap 100 на чтении.

### 12.2. Route integration

`app/api/vigil/claim/__tests__/route.test.ts`:

- allowed → award вызван с `event_key` от серверного timestamp;
- cooldown 429 → award не вызван;
- 401 → award не вызван;
- ошибка award не меняет 200;
- существующий response shape не изменён.

`app/api/cast/__tests__/route.test.ts`:

- success → award вызван с `cast:<record.id>`;
- AI error/invalid JSON/DB error → award не вызван;
- anonymous success → award либо не вызван, либо `supabase_user_id = null`
  (по утверждённому правилу);
- публичный payload не содержит `answers`/`archetype` в новых полях;
- Cast limits/guardrails не изменены.

### 12.3. Page/component

- `components/heart/__tests__/HeartMosaic.test.tsx` — 0/3/38/100,
  aria-label, reduced motion class.
- `components/profile/__tests__/HeartCard.test.tsx` — available/unavailable,
  no private text.
- `app/you/[username]/__tests__/page.test.tsx` — mock service client:
  profile + heart; no heart for missing; no Cast fields; metadata unchanged.
- `app/profile/__tests__/page.test.tsx` — auth required; heart read-only.

### 12.4. Playwright

`tests/heart-profile.spec.ts`:

- desktop `1440×900`;
- Telegram `390×844`;
- fixtures/route mock for `0/3/38/100`;
- assert 0/3/38/100 filled fragments via `data-fragment-filled`;
- assert no horizontal overflow;
- assert accessible label;
- assert no `archetype`, `answers`, `captureToken` in DOM;
- no production Supabase/Telegram required.

### 12.5. Команды

```bash
pnpm typecheck
pnpm test --runInBand lib/heart app/api/vigil/claim/__tests__/route.test.ts app/api/cast/__tests__/route.test.ts
pnpm exec prettier --check docs/heart-profile-spec.md docs/heart-implementation-plan.md
pnpm exec playwright test --config=tests/pierrot.playwright.config.ts heart-profile.spec.ts
```

Playwright запускать только после появления feature-кода и локального/stub
сервера. Не запускать production build и не деплоить.

## 13. Поэтапный план следующих этапов

### Этап 0 — этот документ (выполнен)

- Только `docs/heart-profile-spec.md` и `docs/heart-implementation-plan.md`.
- Feature-код, миграции, `/temple` не изменяются.
- Проверки: typecheck, существующие релевантные Jest-тесты, prettier для
  документов.

### Этап 1 — утверждение продукта и дизайна (блокер)

Точные артефакты:

- дизайн-ZIP / макет профиля desktop и Telegram 390px;
- таблица наград: событие → фрагменты → лимит;
- решение по 3/38 (контрольные точки или вехи);
- решение по Telegram-only и backfill;
- утверждённые тексты `en/ru/de/fr/es`.

Без этого нельзя финализировать `HeartMosaic` и award policy.

### Этап 2 — чистая модель и компонент без БД

Файлы:

- `lib/heart/constants.ts`
- `lib/heart/state.ts`
- `components/heart/HeartMosaic.tsx`
- `components/heart/HeartMosaic.module.css`
- `lib/heart/__tests__/fragments.test.ts`
- `components/heart/__tests__/HeartMosaic.test.tsx`

Тесты: 0/3/38/100, clamp, aria, reduced motion.

### Этап 3 — миграция и server helper

Файлы:

- `migrations/<version>_heart_fragment_awards.sql`
- `lib/heart/fragments.server.ts`
- `lib/heart/__tests__/fragments.server.test.ts`
- `sql/audit/heart_fragments_schema.sql` (read-only audit)

Действия:

- создать ledger + view;
- RLS on, no policies, revoke anon/authenticated, grant service_role;
- не применять к production;
- проверить `max(schema_migrations)` и `scripts/audit-migration-history.mjs`.

### Этап 4 — read-only профиль

Файлы:

- `components/profile/HeartCard.tsx`
- `app/you/[username]/page.tsx`
- `app/profile/page.tsx`
- `app/you/[username]/__tests__/page.test.tsx`
- `app/profile/__tests__/page.test.tsx`

Действия:

- `loadHeartSummary` в server component;
- `available:false` не показывать как 0;
- не менять Flow/Temple/метаданные;
- не раскрывать Cast.

### Этап 5 — серверные награды и feature flag

Файлы:

- `app/api/vigil/claim/route.ts`
- `app/api/cast/route.ts`
- `lib/heart/fragments.server.ts`
- route tests

Действия:

- award после успешного события;
- feature flag/kill switch (например, env
  `HEART_FRAGMENTS_AWARDS_ENABLED`, значение по умолчанию `false`);
- при выключенном флаге поведение ритуалов идентично текущему;
- award failure не меняет успех ритуала;
- Cast award limit/anti-abuse по утверждённому решению.

### Этап 6 — визуальные и e2e проверки

Файлы:

- `tests/heart-profile.spec.ts`
- при необходимости `artifacts/heart-profile/*.png`

Проверки:

- desktop 1440×900;
- Telegram 390×844;
- 0/3/38/100;
- no overflow;
- no private Cast fields;
- `ADMIN` и auth smoke.

### Потенциальные блокеры следующих этапов

1. Нет дизайна → нельзя финализировать SVG/сетку.
2. Нет таблицы наград → нельзя кодировать экономику 100 фрагментов.
3. Нет решения по Cast anti-abuse → риск фарма.
4. Нет решения по Telegram-only → нельзя обещать сердце в Mini App без
   Supabase.
5. Нет утверждённых переводов → нельзя добавить i18n.
6. Production max migration version неизвестен → нельзя назначить filename.
7. Реальные RLS/grants не проверены в production → деплой отдельным решением.

## 14. Verification evidence этого этапа

Выполнено локально в рабочем дереве после установки зависимостей:

| Команда                                                                                                                                                                                                                                                                                                                                                                               | Результат                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `pnpm typecheck`                                                                                                                                                                                                                                                                                                                                                                      | passed, exit 0             |
| `pnpm test --runInBand app/temple/__tests__/heartGlow.test.ts app/temple/__tests__/vigilRing.test.ts lib/vigil/__tests__/claim.test.ts lib/vigil/__tests__/publicState.test.ts app/api/vigil/claim/__tests__/route.test.ts app/api/cast/__tests__/route.test.ts app/api/temple_logs/__tests__/route.test.ts lib/temple/__tests__/identity.test.ts lib/auth/__tests__/profile.test.ts` | 9 suites / 61 tests passed |
| `pnpm exec prettier --check docs/heart-profile-spec.md docs/heart-implementation-plan.md`                                                                                                                                                                                                                                                                                             | passed, exit 0             |

Не выполнялось:

- production deploy;
- merge в `main`;
- production build;
- Supabase/Vercel management API;
- применение миграций;
- реальный Telegram 390px E2E с production credentials.

## 15. Definition of Done для этого этапа

- [x] Изучены перечисленные области репозитория.
- [x] Создан `docs/heart-profile-spec.md` с полным ТЗ, разделами, значениями
      по умолчанию, допущениями и статусом дизайн-ZIP.
- [x] Создан `docs/heart-implementation-plan.md` с точными путями, схемой
      данных, точками интеграции, тестами, рисками и блокерами.
- [x] Зафиксировано, что feature-код и миграции не добавлялись.
- [x] Зафиксировано, что `/temple` и механика ритуалов не менялись.
- [x] Записаны результаты проверок.
- [x] Изменены только документы; production release/merge не выполнялись.
