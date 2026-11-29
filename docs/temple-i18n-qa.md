# Temple localisation QA report (EN / RU / DE)

## Source

- Repository: `merkurov1/newlove`
- Base: `main`
- Source commit: `8462036deb050fc5fc0c46506657eff0186f044d`
- Working branch: `pierrot/dev/acc6d52d-4d00-473f-9fc1-2e86079dc04d/2`
- Working tree started clean; no files from earlier attempts were reused.

## Route matrix

English keeps the existing unprefixed URLs. RU and DE reuse the same slugs with
one locale prefix, matching the existing Lobby / Advising convention.

| Section | EN | RU | DE |
| --- | --- | --- | --- |
| Sanctuary | `/temple` | `/ru/temple` | `/de/temple` |
| Keep Calm | `/heartandangel/calm` | `/ru/heartandangel/calm` | `/de/heartandangel/calm` |
| Let It Go | `/heartandangel/letitgo` | `/ru/heartandangel/letitgo` | `/de/heartandangel/letitgo` |
| Absolution | `/absolution` | `/ru/absolution` | `/de/absolution` |
| Cast | `/cast` | `/ru/cast` | `/de/cast` |
| Vigil | `/vigil` | `/ru/vigil` | `/de/vigil` |
| Tribute | `/tribute` | `/ru/tribute` | `/de/tribute` |
| Support / checkout step | `/temple/support` | `/ru/temple/support` | `/de/temple/support` |

`/temple/whispers` remains a private, noindex admin surface and is intentionally
not localized. The global site footer is intentionally English and was not
changed.

## Implementation notes

- One typed dictionary (`lib/i18n/temple.ts`, `lib/i18n/cast.ts`) provides every
  locale. No runtime machine translation and no external translation API.
- `TempleLocaleProvider` carries the locale through every ritual, its modal and
  nested state. English pages keep the provider default.
- RU/DE Temple routes use intercepting modal routes (`app/ru/@modal`,
  `app/de/@modal`) so ritual modals behave like the English tree.
- The server resolves the locale from the URL in `proxy.ts` and the root layout
  renders `<html lang>` / `dir` from that request header, before hydration.
- `TempleLanguageSwitcher` maps the current real route to its equivalent and
  falls back to `/xx/temple` when no equivalent exists. It never guesses a slug.
- CANONICAL, hreflang and sitemap entries are generated from the same real route
  table. No FR/AR Temple URL is emitted.
- Tribute checkout accepts an optional `locale` (`en` / `ru` / `de`) and returns
  Stripe success/cancel to the same localized `/tribute` page. Payment semantics
  and verification are unchanged.
- User-generated content (names, confessions, answers, private records,
  Chronicle entries) is not translated or altered. The shared footer is
  untouched.

## Commands and results

| Command | Result |
| --- | --- |
| `pnpm typecheck` | passed (exit 0) |
| `pnpm lint` | passed (exit 0; 0 errors, pre-existing warnings only) |
| `pnpm test --runInBand` | passed: 698 suites, 5369 tests, 10 skipped, 1 snapshot |
| `pnpm build` | passed (exit 0) with build-only Supabase placeholders; see limitations |
| Playwright mobile overflow sweep (390px / 320px) | passed for 9 DE/RU pages, no horizontal overflow |
| Playwright direct / soft navigation | passed: RU→DE switch, back, forward and reload retain locale |
| Production HTML responses | passed for EN/RU/DE Sanctuary, Cast, Absolution, Vigil, Tribute, Calm, Let It Go, Support |

### Server HTML evidence (production server)

```
/temple          <html lang="en">  canonical https://www.merkurov.love/temple
/ru/temple       <html lang="ru">  canonical https://www.merkurov.love/ru/temple
/de/temple       <html lang="de">  canonical https://www.merkurov.love/de/temple
/ru/cast         <html lang="ru">  canonical https://www.merkurov.love/ru/cast
/de/vigil        <html lang="de">  canonical https://www.merkurov.love/de/vigil
```

Each response also carried self + EN + RU + DE hreflang links with
`x-default` pointing at the English page. The RU/DE support page carried
`noindex, nofollow`. `/sitemap.xml` returned localized Temple and ritual URLs,
and no `/fr/` or `/support` URL.

## Known limitations

- The build environment has no production Supabase/Stripe secrets. The local
  production build used explicit dummy Supabase values and no real service was
  contacted. No production setting was read or changed.
- Because the correct `<html lang>` must exist in the first server response,
  the root layout reads the locale header. In this Next.js version that makes
  routes server-rendered on demand instead of static; correctness of the first
  HTML response was prioritised and no route content changed.
- Telegram Mini App native chrome (BottomButton, `openLink`, BackButton) cannot
  be fully automated outside Telegram. What was verified: localized deep links,
  localized sign-in return (`/login?next=%2Fde%2Fvigil`), back/forward and
  reload; the Tribute checkout return contract is covered by a route test.
- Mobile checks used headless Chromium at 390×844 and 320×844 and asserted
  horizontal overflow. They are not a substitute for a physical iPhone/Telegram
  WebView pass.
