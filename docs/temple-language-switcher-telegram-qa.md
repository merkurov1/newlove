# Temple language switcher — Telegram Mini App QA

Task: `e6d57312-fa09-4def-bde7-5d27f1c31896`, attempt 1  
Base ref: `main`  
Date: 2026-11-29

## Defect

`app/temple/TempleClient.tsx` rendered `TempleLanguageSwitcher` only inside
`{!isTelegramApp && (…)}`. In a Telegram Mini App the EN/RU/DE control was
therefore absent from the Sanctuary header, even though the RU/DE routes and
dictionaries already existed and the ritual headers (`TempleTopBar`) already
included the switcher.

## Fix

- The language control now lives in the shared Sanctuary header action group and
  renders in both browser and Telegram Mini App.
- The browser-only `SoundToggle` stays in the same group as before; no second
  navigation row, no re-designed header and no new route was added.
- The header keeps the existing three-part composition (back/locale-aware
  identity block + right-side actions) and the existing safe-area padding from
  `.topbar` (`env(safe-area-inset-*)` and `--tg-safe-area-*`).
- `data-testid="temple-topbar"` was added to make the omission regression
  explicitly testable.

## Telegram WebView behaviour

The language control remains a real same-origin anchor, not a client-side
`Link`, because a soft navigation across locale trees can be captured by the
ritual modal interceptors and leave the old document language in place.

A full document load is required for the server to emit the correct
`<html lang>`. To keep that safe in Telegram:

- `lib/telegram/launchContext.ts` carries the current ordinary query string and
  the signed Telegram launch fragment (`tgWebAppData`, `tgWebAppVersion`,
  `tgWebAppPlatform`) to the target URL. If a previous soft navigation already
  removed the fragment, it is reconstructed from `Telegram.WebApp.initData`.
- Entry-only `startapp` / `tgWebAppStartParam` keys are deliberately not
  replayed: replaying them would route a visitor who chose `/de/temple` back to
  `/temple`.
- `TelegramMiniApp` consumes a one-shot session marker written by the language
  control and does not re-run the entry deep-link redirect on the language
  document load.
- As a second safety net, a launch deep link that names the Temple section
  already open in another locale (`/vigil` → `/ru/vigil`, etc.) is ignored.
- Every target is a root-relative URL with no `target`, `rel` or `openLink`
  call, so Telegram keeps it inside the existing Mini App WebView.

## Route coverage

English keeps the existing unprefixed URL; RU and DE reuse the same real slugs.

| Section | EN | RU | DE |
| --- | --- | --- | --- |
| Sanctuary | `/temple` | `/ru/temple` | `/de/temple` |
| Keep Calm | `/heartandangel/calm` | `/ru/heartandangel/calm` | `/de/heartandangel/calm` |
| Let It Go | `/heartandangel/letitgo` | `/ru/heartandangel/letitgo` | `/de/heartandangel/letitgo` |
| Absolution | `/absolution` | `/ru/absolution` | `/de/absolution` |
| Cast | `/cast` | `/ru/cast` | `/de/cast` |
| Vigil | `/vigil` | `/ru/vigil` | `/de/vigil` |
| Tribute | `/tribute` | `/ru/tribute` | `/de/tribute` |
| Support (legacy) | `/temple/support` → `/tribute` | `/ru/temple/support` → `/ru/tribute` | `/de/temple/support` → `/de/tribute` |

The tests also assert that each canonical ritual URL has a real `page.tsx`
behind it, so the switcher cannot emit a 404 target. Legacy support aliases are
route handlers that answer with a permanent redirect.

## Automated evidence

| Command | Result |
| --- | --- |
| `pnpm typecheck` | passed, exit 0 |
| `pnpm lint` | passed, exit 0; 0 errors, existing warnings only |
| `pnpm test --runInBand` | 719 suites passed / 1 skipped; 5581 tests passed / 10 skipped |
| `pnpm build` | passed, exit 0, with build-only dummy Supabase/Stripe values |

Added or extended tests:

- `app/temple/__tests__/TempleClient.test.tsx` — browser header contains the
  switcher; Telegram header contains it too; the Telegram branch still omits the
  browser-only World link; the switcher remains present with the identity badge.
- `components/i18n/__tests__/TempleLanguageSwitcher.test.tsx` — every Temple
  route × current language maps to all three real targets; EN/RU/DE only;
  same-origin anchors; Telegram launch context and query preservation; startapp
  stripping; one-shot language-switch marker.
- `lib/telegram/__tests__/launchContext.test.ts` — launch fragment/query
  reconstruction, startapp removal, marker lifecycle, same-section detection.
- `components/i18n/__tests__/HtmlLocaleSync.test.tsx` — `<html lang>` follows
  every localized Temple route after a pathname change (internal navigation and
  back/forward behaviour).
- `lib/i18n/__tests__/temple.test.ts` — filesystem existence of every EN/RU/DE
  Temple page.

## Local production HTML matrix

A local production server (`pnpm start`, port 3187) returned HTTP 200 with the
expected first-byte `<html lang>` for all 24 routes:

```
/temple                   200 lang=en     /ru/temple                   200 lang=ru     /de/temple                   200 lang=de
/heartandangel/calm       200 lang=en     /ru/heartandangel/calm       200 lang=ru     /de/heartandangel/calm       200 lang=de
/heartandangel/letitgo    200 lang=en     /ru/heartandangel/letitgo    200 lang=ru     /de/heartandangel/letitgo    200 lang=de
/vigil                    200 lang=en     /ru/vigil                    200 lang=ru     /de/vigil                    200 lang=de
/absolution               200 lang=en     /ru/absolution               200 lang=ru     /de/absolution               200 lang=de
/tribute                  200 lang=en     /ru/tribute                  200 lang=ru     /de/tribute                  200 lang=de
/cast                     200 lang=en     /ru/cast                     200 lang=ru     /de/cast                     200 lang=de
/temple/support           308 → /tribute  /ru/temple/support           308 → /ru/tribute  /de/temple/support           308 → /de/tribute
```

The server-rendered `/ru/temple` header contains exactly three same-origin
anchors (`/temple`, `/ru/temple`, `/de/temple`) with `hrefLang` and the active
`aria-current="page"` on RU.

## Scope preserved

No changes were made to ritual mechanics, identity/auth, Stripe checkout or
payment semantics, Vigil backend, Telegram bot endpoints, database schema, or the
Sanctuary visual composition. No language beyond EN/RU/DE was added and no
runtime translation service is used.

## Limitations

- A physical iPhone/Android Telegram client was not available in this runner.
  Telegram-specific behavior was verified through component tests plus a local
  production build served with a Telegram-sized runtime, not through signed
  production `initData`.
- The local production server used dummy Supabase/Stripe values and contacted no
  external service.
