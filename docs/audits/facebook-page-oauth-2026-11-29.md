# Аудит и реализация: подключение Facebook Page из админки Flow

Дата: 2026-11-29
Задача: `5505274e-a0df-419f-81e4-33383db09af1`

## 1. Что уже было в Flow (аудит до изменений)

| Компонент                          | Состояние до задачи                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `lib/meta/facebook.ts`             | Рабочий адаптер публикации на Page через `/{page-id}/feed` и `/{page-id}/photos`. Конфигурация только из env.                     |
| `lib/flow/crosspost.ts`            | Facebook включён в кросспост, но канал добавлялся только при наличии `META_FACEBOOK_PAGE_ID` + `META_FACEBOOK_PAGE_ACCESS_TOKEN`. |
| Админка `/admin/pierrot/analytics` | Не было ни подключения, ни статуса Facebook Page.                                                                                 |
| OAuth                              | Отсутствовал. Токен нужно было получать вручную через Graph API Explorer.                                                         |

Вывод: параллельная интеграция не создавалась. Существующий адаптер публикации
расширен: он читает зашифрованный Page token из `analytics_connections`
(provider = `facebook`) и использует env-токен только как legacy-fallback.

## 2. Пользовательский сценарий

1. Владелец открывает `/admin/pierrot/analytics` и нажимает «Подключить Facebook».
2. `GET /api/meta/facebook/authorize` проверяет админскую сессию, создаёт
   подписанный state и HttpOnly cookie, затем перенаправляет в официальный
   диалог Meta `https://www.facebook.com/{version}/dialog/oauth`.
3. Запрашиваются только Page-scopes:
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`.
4. Meta возвращает `code` на `/api/meta/facebook/callback`.
5. Сервер проверяет state и cookie, обменивает `code` на short-lived User token,
   затем на long-lived User token (`grant_type=fb_exchange_token`).
6. Через `/{user-id}/accounts` (фактически `me/accounts`) получает Page tokens.
   Page token, выданный по long-lived User token, не имеет даты истечения.
7. `debug_token` подтверждает, что токен действительно `PAGE` и `is_valid`.
   `expires_at: 0` сохраняется как «без даты истечения»; положительное значение
   сохраняется честно как реальная дата.
8. Если у аккаунта несколько Page, токены временно шифруются в HttpOnly cookie,
   а админка показывает выбор. `POST /api/meta/facebook/select` сохраняет только
   выбранную Page.
9. Page token шифруется AES-256-GCM (`tokenCrypto`) и сохраняется в
   `analytics_connections`. Long-lived User token **не сохраняется**.
10. Повторное подключение перезаписывает соединение. «Отключить» стирает
    ciphertext и ставит `status = disabled`, поэтому legacy env-токен не
    включается сам.

## 3. Безопасность

- App secret, authorization code и токены не попадают в URL: обмен кода и
  `debug_token` выполняются POST-формами, токены — в `Authorization`.
- Ошибки Meta проходят через `sanitizeMetaError` / `redactOAuthError`.
- В БД лежит только ciphertext Page token. `external_meta` содержит Page ID,
  имя, scopes, время получения и identity Meta-пользователя без секретов.
- State подписан HMAC-SHA256, ограничен по времени (10 минут), привязан к
  HttpOnly cookie с `SameSite=Lax` и `Path=/api/meta/facebook`.
- `connected_by` пишется только если это UUID: `ADMIN_API_SECRET` и Telegram
  admin-identity не ломают вставку в uuid-колонку.
- Диагностика `/api/meta/facebook/status` доступна только админу и не содержит
  токенов/ciphertext.

## 4. Ограничения и честные предупреждения

- Meta может отозвать Page token при изменении разрешений, роли, пароля или
  настроек приложения. Даты истечения при этом нет; Flow покажет ошибку
  публикации, и Page нужно переподключить.
- Refresh token для Facebook не используется: долгоживущий Page token
  переиспользуется до отзыва.
- Автоматическое продление/ротация токена не выполняется.
- Приложение Meta должно иметь включённый Facebook Login и
  зарегистрированный Valid OAuth Redirect URI:
  `https://<домен>/api/meta/facebook/callback`.
- Миграция `migrations/2026-12-17_facebook_page_oauth.sql` подготовлена, но не
  применяется автоматически. Без неё UI покажет `storage_failed`.

## 5. Переменные окружения

```env
META_FACEBOOK_APP_ID=
META_FACEBOOK_APP_SECRET=
META_GRAPH_API_VERSION=v26.0

# legacy fallback, необязательно после OAuth-подключения
META_FACEBOOK_PAGE_ID=
META_FACEBOOK_PAGE_ACCESS_TOKEN=
```

Секреты остаются server-side; `NEXT_PUBLIC_*` для них не используется.
