# Telegram Mini App integration (Temple + Flow)

This pass reuses the existing Telegram shell (`components/TelegramMiniApp.tsx`),
the shared initData verifier (`lib/telegram/initData.ts`) and the existing
Temple/Flow APIs. No second Telegram layer, editor or publishing pipeline was
added.

## Prerequisites

| Capability | Requirement | Fallback when missing |
| --- | --- | --- |
| Native primary button | Telegram client with `WebApp.MainButton` (legacy `WebApp.BottomButton` is accepted as a fallback) | Temple keeps its inline controls; Flow adds no duplicate in-page writer/header row |
| Haptics | `WebApp.HapticFeedback`; skipped for reduced-motion users | Silent no-op |
| Stories | `WebApp.shareToStory` + HTTPS media (Temple heart asset or published Flow card) | Prepared message → Telegram share link → `navigator.share` → copy |
| `shareMessage` | Bot API 8.0+ `savePreparedInlineMessage` and a server bot token (`PIERROT_BOT_TOKEN`, `OSIRIS_BOT_TOKEN` or `TELEGRAM_BOT_TOKEN`) | Telegram share deep link, native share, copy canonical URL |
| Add to Home Screen | `checkHomeScreenStatus` + `addToHomeScreen` | Prompt is not shown |

`savePreparedInlineMessage` must be allowed for the production bot. If the bot
or token cannot call it, `/api/telegram/share/prepared` returns 503 and the
client falls back; no prepared id is fabricated.

## Security notes

- Raw `initData` is HMAC-verified server-side with a 24h freshness window.
- `initDataUnsafe` is only used for the `start_param` hint and Telegram display
  name. `start_param` is resolved through a typed allowlist in
  `lib/telegram/miniAppRoutes.ts`.
- `chat_instance` / `chat_type` are parsed only as general Telegram context for
  authentication/presentation. They are never a Vigil identity, scope or
  counter. A client-supplied chat context is never trusted for a mutation.
- There is no Shared/group Vigil: no join/leave/status route, no
  `telegram_group_vigil_*` tables and no group-scoped supporter count. All
  entry points use the one canonical Temple heart and `/api/vigil/state`.
- Share payloads contain only published canonical URLs and public titles.

## Before / after

- Before: the Telegram shell forced a dark `#141210` header/background/bottom
  bar on every route and the Temple homepage had no native primary action.
- After: Temple/Flow routes use the existing light `#f6f1e8` Temple palette;
  `/temple` exposes `KEEP THE VIGIL`, `/flow` exposes owner-only `WRITE`, and
  other routes keep their previous chrome.
- Before: the global Header (and its `ComposerTrigger`) was hidden in Telegram,
  so owners could not publish from `/flow`, and `/flow` still reserved the web
  header's `pt-20` space.
- After: the native MainButton opens the existing `NewPostModal`; Telegram
  Flow keeps its pre-existing Telegram navigation and adds no extra top
  header row; Telegram Flow padding is safe-area aware.

## Verification

Automated Telegram WebApp mocks are covered by Jest tests in
`lib/telegram/__tests__` and `app/api/telegram/**/__tests__`. Physical iOS or
Android Telegram clients were not available in this environment and were not
tested.
