# Temple localisation QA report (EN / RU / DE)

## Source

- Repository: `merkurov1/newlove`
- Base ref: `main`
- Base commit at start: `243dae43` (merge of PR #226)
- Working branch: `pierrot/dev/625010b1-5958-43d2-9e79-baaa3aa9e4e5/1`
- Task: `625010b1-5958-43d2-9e79-baaa3aa9e4e5`, attempt 1

## What was actually wrong before this attempt

The previous Temple localisation work existed only on unmerged branches. Current
`main` had no `app/ru/temple` or `app/de/temple`, no Temple entries in
`lib/i18n/config.ts`, and `/html lang` was hard-coded to English in the root
layout. In production, `https://www.merkurov.love/temple` was English and
`https://www.merkurov.love/ru/temple` returned **404**. PR #209 (head
`pierrot/dev/1e440da7-…`) was still open, and the newer `acc6d52d` attempt branch
had never been merged at all.

This attempt did not copy the old branch blindly. The old dictionaries were used
as a starting point, then audited against the real route tree and fixed:

- the heart accessible name stayed English on RU/DE;
- `Vigil` rendered the 24h unit twice (`0 хранителей · 24 ч · 24h`);
- Cast always rendered a second Russian-only consent paragraph on EN/DE;
- Tribute / Temple support / Vigil / Cast server errors could appear in English
  on RU/DE;
- Temple trace wording and Chronicles event wording came from the English server
  projection even on RU/DE;
- the lifetime "sparks offered" label and flame/cooldown durations kept English
  units on RU/DE;
- the language switcher used `next/link`, so switching from a localized ritual
  to an unprefixed ritual triggered the root intercepted modal, kept the old
  document language and stacked two layouts;
- client-side navigation between localized and unprefixed pages did not restore
  `<html lang>`.

## Route matrix

English keeps the existing unprefixed URLs. RU and DE reuse the same real slugs
with one locale prefix, matching the existing Lobby / Advising convention. No
new slug was invented.

| Section | EN | RU | DE |
| --- | --- | --- | --- |
| Sanctuary | `/temple` | `/ru/temple` | `/de/temple` |
| Keep Calm | `/heartandangel/calm` | `/ru/heartandangel/calm` | `/de/heartandangel/calm` |
| Let It Go | `/heartandangel/letitgo` | `/ru/heartandangel/letitgo` | `/de/heartandangel/letitgo` |
| Absolution | `/absolution` | `/ru/absolution` | `/de/absolution` |
| Cast | `/cast` | `/ru/cast` | `/de/cast` |
| Vigil | `/vigil` | `/ru/vigil` | `/de/vigil` |
| Tribute | `/tribute` | `/ru/tribute` | `/de/tribute` |
| Support / checkout step | `/temple/support` → `/tribute` | `/ru/temple/support` → `/ru/tribute` | `/de/temple/support` → `/de/tribute` |

`/temple/support` and its localized variants are permanent redirects (HTTP 308)
to the localized `/tribute` page. Only the optional `amount` and opaque
`pierrot` query parameters survive; Stripe `session_id`/`status` are dropped.
The alias has no page, metadata or sitemap entry.

`/temple/whispers` remains a private, noindex admin surface and is intentionally
not localized. The global site footer is intentionally English and was not
changed. `/fr/...` and `/ar/...` were not added for the Temple.

## Implementation notes

- One typed dictionary (`lib/i18n/temple.ts`, `lib/i18n/cast.ts`) provides every
  locale. No runtime machine translation and no external translation API.
- `TempleLocaleProvider` carries the locale through every ritual, its modal and
  nested state. English pages keep the provider default.
- RU/DE Temple routes use intercepting modal routes (`app/ru/@modal`,
  `app/de/@modal`) so ritual modals behave like the English tree.
- `proxy.ts` resolves the locale from the real URL prefix and passes it as a
  request header. The root layout renders `<html lang>` (and `dir` for the
  Temple locales) in the first server response, before hydration.
- `HtmlLocaleSync` keeps `lang`/`dir` correct after client-side navigation, and
  restores English when leaving a localized tree.
- `TempleLanguageSwitcher` maps the current real route to its equivalent and
  falls back to `/xx/temple` when no equivalent exists. It never guesses a slug.
  It deliberately uses a plain anchor, so a language change is a real document
  load with the correct server HTML and cannot be captured by ritual modal
  interceptors.
- CANONICAL, hreflang and sitemap entries are generated from the same real route
  table. No FR/AR Temple URL is emitted. `/tribute` is the only indexed support
  page; `/temple/support` redirects and is absent from the sitemap.
- `/tribute` is the single payment page. Its preset amounts open Stripe
  Checkout immediately, the custom amount is optional, and no login, name,
  email or message is required before checkout. Checkout accepts an optional
  `locale` (`en` / `ru` / `de` / `fr` / `es`) and returns Stripe success/cancel
  to the same localized `/tribute` page. Payment semantics and verification are
  unchanged.
- Temple trace and Chronicles wording is translated on RU/DE; visitor names,
  confessions, answers, private records and other user-generated content are
  never translated or altered. The shared footer is untouched.

## Commands and results

| Command | Result |
| --- | --- |
| `pnpm typecheck` | passed (exit 0) |
| `pnpm lint` | passed (exit 0; 0 errors, pre-existing warnings only) |
| `pnpm test --runInBand` | passed: 713 suites passed, 1 skipped; 5501 tests passed, 10 skipped |
| `pnpm build` | passed (exit 0) with build-only Supabase/Stripe placeholders; see limitations |
| Playwright overflow sweep (390px / 320px) | passed for 24 EN/RU/DE Temple URLs, no horizontal overflow |
| Playwright locale flow | passed: RU→DE switch, ritual open, back, forward, reload, deep link, EN/RU switch |
| Production HTML matrix | passed for 8 sections × 3 locales |

### Server HTML evidence (local production build)

```
/temple          <html lang="en">  canonical /temple
/ru/temple       <html lang="ru">  canonical /ru/temple
/de/temple       <html lang="de">  canonical /de/temple
/ru/cast         <html lang="ru">  canonical /ru/cast
/de/vigil        <html lang="de">  canonical /de/vigil
/de/tribute     <html lang="de">  canonical /de/tribute
/de/temple/support → HTTP 308 Location /de/tribute
```

Each response carries the complete self + EN + RU + DE hreflang cluster with
`x-default` pointing at the English page. `/sitemap.xml` contains the localized
Temple and ritual URLs, and no `/temple/support` URL.

### Diagnostics of the original production behaviour

- `https://www.merkurov.love/temple` — HTTP 200, English HTML.
- `https://www.merkurov.love/ru/temple` — HTTP 404 (no localized route in main).
- PR #209 (`pierrot/dev/1e440da7-…`) — still open, older implementation.
- `acc6d52d` attempt branch — existed on the remote but was not merged into
  `main`, which is why none of its behaviour was visible on the site.

## Known limitations

- The build environment has no production Supabase/Stripe secrets. The local
  production build used explicit dummy Supabase/Stripe values and no real
  service was contacted. No production setting was read or changed.
- Because the correct `<html lang>` must exist in the first server response,
  the root layout reads the locale request header. In this Next.js version that
  makes pages server-rendered on demand instead of static; correctness of the
  first HTML response was prioritised.
- Telegram Mini App native chrome (BottomButton, `openLink`, BackButton) cannot
  be fully automated outside Telegram. What was verified: localized sign-in
  return (`/login?next=%2Fru%2Fvigil` and `%2Fde%2Fvigil`), deep links,
  back/forward and reload; the Tribute checkout return contract is covered by a
  route test.
- Mobile checks used headless Chromium at 390×844 and 320×844 and asserted
  horizontal overflow, including open ritual modals and Chronicles. They are not
  a substitute for a physical iPhone/Telegram WebView pass.
- No preview deployment exists for this branch until the runner pushes it. The
  production URL remains the old English-only 404 behaviour until this branch is
  merged and deployed.
