# Temple — FR / ES editorial localisation

This document is the working note that accompanies the French and Spanish
Temple dictionaries. It records the key inventory, the shared glossary, the
deliberate editorial choices and the QA evidence. English remains the source of
truth; RU and DE were treated as contextual references, never as a translation
memory.

## Scope and architecture

- `lib/i18n/config.ts` is the single locale policy. `TEMPLE_LANGUAGES` now
  contains `en`, `ru`, `de`, `fr` and `es`; every Temple URL, hreflang cluster
  and sitemap entry is derived from it.
- `lib/i18n/temple.ts` keeps the shared `TempleCopy` type and the existing EN /
  RU / DE dictionaries. The FR and ES dictionaries live in
  `lib/i18n/templeFr.ts` and `lib/i18n/templeEs.ts` and are composed into
  `TEMPLE_COPY` under the same type contract.
- `lib/i18n/cast.ts` carries the Cast copy and the ten questions for all five
  languages.
- `app/fr/**` and `app/es/**` mirror the real Temple route tree (Sanctuary,
  rituals, intercepted modals, support) with the same slugs and metadata
  policy as `app/ru/**` and `app/de/**`.
- No second i18n runtime was introduced. The language switcher, locale
  provider, `<html lang>`, canonical / hreflang and sitemap continue to use
  `lib/i18n/config.ts`.

## Key inventory

| Surface / state | Keys | FR | ES |
| --- | --- | --- | --- |
| Sanctuary metadata | `meta.sanctuary.*` | Le Sanctuaire | El Santuario |
| Calm metadata | `meta.calm.*` | Le Calme | La Calma |
| Let It Go metadata | `meta.letitgo.*` | Lâcher prise | Soltar |
| Absolution metadata | `meta.absolution.*` | Absolution | Absolución |
| Cast metadata | `meta.cast.*` | Le Tirage | La Tirada |
| Vigil metadata | `meta.vigil.*` | Veille | Vigilia |
| Tribute metadata | `meta.tribute.*` | Offrande | Ofrenda |
| Support metadata | `meta.support.*` | Soutenir le Temple | Apoyar el Templo |
| Shared navigation, audio, language, modal chrome | `nav.*`, `ritualModal.*` | — | — |
| Sanctuary hero, heart, Vigil status and cooldown | `sanctuary.*`, `sanctuary.vigils.*` | — | — |
| Sanctuary Tribute amounts and checkout notes | `sanctuary.support*`, `sanctuary.opening*`, `sanctuary.checkoutNote` | — | — |
| Sanctuary traces, empty / stale / error states | `sanctuary.traces*`, `sanctuary.refresh*`, `sanctuary.leftWithoutTrace` | — | — |
| Sanctuary public event labels and trace verbs | `sanctuary.eventLabels.*`, `sanctuary.traceActions.*`, `sanctuary.traceDefault` | — | — |
| Add to Home prompt | `sanctuary.addToHome.*` | — | — |
| Chronicles dialog and live states | `chronicles.*` | — | — |
| Support amount step | `support.*` | — | — |
| Absolution confession, processing and certificate | `absolution.*` | — | — |
| Vigil page, identity, errors, cooldown, share | `vigil.*`, `vigil.share.*` | — | — |
| Tribute checkout and return states | `tribute.*`, `tribute.return.*`, `tribute.errors.*` | — | — |
| Calm scene, completion, motion and ARIA | `calm.*` | — | — |
| Let It Go scene, completion, release and ARIA | `letitgo.*` | — | — |
| Cast chrome, disclosure, processing, archive, labels | `CAST_COPY.*` | — | — |
| Cast ten questions | `CAST_QUESTIONS.*` | — | — |

The complete key list is the `TempleCopy` and `CastCopy` type contracts. The
shape test in `lib/i18n/__tests__/temple.test.ts` compares every EN key and
function against FR and ES, so a missing or renamed key fails CI.

## Glossary

| English | French | Spanish | Rule |
| --- | --- | --- | --- |
| Temple | Temple | Templo | The place. Capitalised as a proper name when it names the product. |
| The Sanctuary | Le Sanctuaire | El Santuario | The home page / its name. |
| Heart & Angel | Heart & Angel | Heart & Angel | Never translated. |
| Vigil | Veille | Vigilia | Ritual name, capitalised. |
| spark | étincelle | chispa | Lowercase in body copy. |
| keeper | gardien / gardiens | guardián / guardianes | Lowercase; plural follows the real count. |
| flame | flamme | llama | Lowercase. |
| ritual | rituel | ritual | Lowercase as a generic noun. |
| Calm | Calme | Calma | Ritual name; page title is “Le Calme” / “La Calma”. |
| Let It Go | Lâcher prise | Soltar | Ritual name. |
| Absolution | Absolution | Absolución | Ritual name. |
| Cast | Le Tirage | La Tirada | Interpretive reading ritual. |
| Tribute | Offrande | Ofrenda | Material support / the ritual page. |
| Chronicles | Chroniques | Crónicas | Public memory feature. |
| trace | trace | huella | One public entry left by a ritual. |
| pilgrim | pèlerin | peregrino | A visitor, used with restraint. |
| AI chaplain | aumônier IA | capellán de IA | Pierrot’s role on the certificate. |
| Stripe / Telegram / DeepSeek | unchanged | unchanged | Real product names. |
| World | Monde | Mundo | The Heart & Angel landscape. |

## Editorial decisions

- **FR address form:** `vous` throughout. The register is contemporary,
  restrained and literary without ecclesiastical weight.
- **ES address form:** `tú` throughout, including ritual invitations, as
  approved by the owner. Neutral international Spanish; no regionalisms.
- **FR typography:** non-breaking spaces are used before `:` `;` `?` `!` and
  around French quotation marks where the string contains them.
- **ES typography:** opening `¿` / `¡`, accents and punctuation are preserved
  in questions and exclamations.
- **Ritual names versus verbs:** “Veille” / “Vigilia” name the ritual; “veiller”
  / “velar” describe the act. “Le Tirage” / “La Tirada” name the Cast; “tirer” /
  “lanzar” describe the action inside the reading.
- **User content:** names, Telegram display names, confession text, Cast
  answers and public trace names are never translated.
- **Proper names:** Heart & Angel, Pierrot, Unframed, Flow, Journal, Merkurov
  Love, Stripe, Telegram and DeepSeek stay as authored.
- **Dynamic copy:** count, duration, amount and aria functions are rebuilt
  grammatically around the unchanged value rather than translated word for
  word. No demonstration number is hardcoded.

## Second editorial pass

The first pass built the complete dictionaries and route tree. This pass
re-read the French and Spanish against the English source and the Temple voice,
without changing any approved Sanctuary/Vigil line:

- French now keeps the singular with zero (`0 gardien`, `0 étincelle offerte`,
  `0 fardeau confié`, `0 cœur libéré`) instead of copying the English/Spanish
  plural rule.
- French typography uses non-breaking spaces before `$` and before two-part
  punctuation consistently, including dynamic amount strings (`25\u00A0$`).
- “Play ambient audio” became `Écouter l’ambiance sonore`; the literal
  `Lire` was not natural for sound.
- “what words cannot hold” became `ce que les mots ne peuvent contenir` /
  `lo que las palabras no pueden contener`, which is the idiomatic verb in both
  languages.
- Spanish `doomscroll` is now `scroll compulsivo` rather than the literal
  `desplazamiento compulsivo`.
- Cast titles after the em dash use sentence case (`Le Tirage — une lecture de
  soi`, `La Tirada — una lectura de ti`), and the Spanish agency label is
  `ÍNDICE DE AGENCIA`.
- Language-switcher accessible names use each language’s own name
  (`Français (FR)`, `Español (ES)`, `Русский (RU)`, `Deutsch (DE)`), so the
  control is not read with English-only names on FR/ES pages.

## Dynamic values preserved

`TempleCopy` functions keep the original interpolation values and are covered
by tests: `supporters(count)`, `sparkReturns(label)`, `heartAria({…})`,
`cooldown(label)`, `lifetimeOffered(count)`, `duration(remainingMs)`,
`supportAmount(amount)`, `supportAmountTitle(amount)`, `tracesNote(limit)`,
`invalidAmount(min, max)`, `tributes24h(total)`, `offeredTribute(name)`,
`offerCta(amount)`, `stayWithHeart(seconds)`, `released(count)`,
`heartsReleased(count)` and the Cast `continueIn(label)` /
`questionCounter(step)`. Plural tests cover `0`, `1` and `3`; amount tests
assert that the interpolated number survives unchanged.

Amounts keep the existing USD symbol convention (`amount $`) and never embed a
fixed price. Dates use a per-locale frozen `Intl` locale through
`TEMPLE_DATE_LOCALES`, so server and client markup stay stable.

## SEO, routing and Telegram

- Canonical URLs are self-referencing per locale: `/temple`, `/fr/temple`,
  `/es/temple`, and the same policy for every ritual.
- `hreflang` alternates include `en`, `ru`, `de`, `fr`, `es` and `x-default`;
  they are generated from the real route table, never invented.
- The sitemap lists each real localized Temple URL with the full hreflang
  cluster. `/tribute` is the only indexed support page;
  `/temple/support` is a permanent redirect and stays out of the sitemap.
- The language switcher uses plain anchors, preserves the current ritual and
  keeps the Telegram launch fragment. `equivalentTemplePath` falls back to the
  localized Sanctuary only when the current path is not a Temple route.
- The locale prefix is stripped by the shared shell classifier for `ru`, `de`,
  `fr` and `es`, so immersive layout, audio, hidden global chrome and Telegram
  chrome behave the same on every localized ritual.
- The Telegram Temple sheet is localized in FR/ES (group labels, ritual names,
  descriptions, trigger and nav ARIA) and its ritual links stay inside the
  current locale. EN/RU/DE keep their existing authored sheet.

## QA report

The following checks were run in this task workspace after the second editorial
pass:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | passed (`tsc --noEmit`, exit 0) |
| `pnpm test --runInBand lib/i18n/__tests__/temple.test.ts components/i18n/__tests__/TempleLanguageSwitcher.test.tsx app/temple app/vigil app/tribute app/absolution app/cast components/temple components/telegram lib/__tests__/sitemapTemple.test.ts` | passed: 24 suites, 285 tests |
| `pnpm test --runInBand lib/telegram/__tests__/navigation.test.ts lib/telegram/__tests__/chromeHomeScreen.test.ts lib/temple/__tests__/routes.test.ts lib/__tests__/sitemap.test.ts lib/__tests__/sitemapTemple.test.ts` | passed: 5 suites, 47 tests |
| `pnpm exec eslint` on every changed TS/TSX file | passed with 0 errors (7 pre-existing warnings in `TempleClient` / `TempleChronicles`, no new errors) |

No production build, deploy, merge or PR automation was run as part of this
task. The runner owns commit, push and release. Browser and Telegram WebView
navigation were not manually exercised in this attempt; route, locale, switcher,
sitemap and dictionary behaviour is covered by the automated checks above.

Automated coverage added:

- every declared Temple route resolves in all five languages and has a real
  `page.tsx`;
- dictionary key/function shapes are identical across languages;
- no long EN string is silently reused as FR or ES;
- plural, duration, amount, count and ARIA functions keep their dynamic values,
  including French singular with zero and unchanged interpolated amounts;
- canonical and hreflang include FR/ES and never `ar`;
- sitemap lists FR/ES ritual URLs and clusters;
- Sanctuary, Absolution and Cast render localized FR/ES copy;
- the switcher exposes five locales in browser and Telegram headers, with
  native language names in its accessible labels;
- the Telegram Temple sheet is localized and its links stay inside FR/ES;
- localized routes receive the same immersive / audio / Telegram chrome;
- the checkout return URL accepts FR and ES.
