# /portfolio verification

**Route:** `https://www.merkurov.love/portfolio`  
**Build output:** static (`○ /portfolio`) for the web page; `GET /portfolio/pdf` is
a separate dynamic Node route owned by the PDF export task.

## What this edition changes

- The page is now an artist dossier rather than a list of media. The cover
  identifies Anton Merkurov first and places Heart & Angel at the centre of the
  practice.
- The statement names one research question: _How does a private image become a
  shared place?_
- Heart & Angel has four documented chapters (image, object, public space,
  digital environment) and a documentation key that separates original
  artworks, editions/objects, documentary images of public interventions,
  digital works and documentary photographs.
- Every one of the 14 images has a structured record: descriptive title, kind,
  series, documented medium and context, and image credit. Dates, dimensions and
  locations are omitted when they are not documented; nothing is estimated.
- The Temple is described only through implemented features and is explicitly
  separated from A Shared World, which remains **In development**.
- After the Monument is presented as a **Research direction** grounded in the
  existing Heritage Archive materials (Dynamo reliefs, Kyiv monument, 2021
  death-mask digitisation). It is not presented as a completed project.
- The biography no longer asserts a dual-city residence. It states only
  documented facts and keeps the family/archive context to one sentence.
- A selected chronology is labelled “Selected projects and practice”, not an
  exhibition history. It contains no invented exhibitions, awards, collections,
  partnerships, sales or metrics.
- Three residency research propositions are marked **Proposal** and include a
  question, possible method and possible outcome.
- The online PDF edition still reads the same content source and inherits the
  corrected biography and captions. It is not re-laid-out here, so it does not
  yet include the new After the Monument, chronology or residency sections; the
  separate PDF task owns those A4 pages.

## Content checks

- The retired dual-city residence claim is absent from
  `lib/portfolio/content.ts` and from the rendered page.
- `lib/portfolio/__tests__/content.test.ts` validates:
  - every image has a record with a valid kind, descriptive title and credit;
  - all five documentation kinds are represented;
  - Heart & Angel is dated from 2015 and A Shared World is marked in development;
  - After the Monument is a research direction with a question, methods and
    outcomes;
  - there are exactly three residency proposals, each marked Proposal;
  - every chronology entry has a first-party source path;
  - no unsupported audience metrics appear in the Temple copy.
- `app/portfolio/__tests__/page.test.tsx` renders the page and checks the
  register has 14 items, the After the Monument section is labelled correctly,
  the three proposals are present, and no `undefined`/retired residence claim
  leaks into the page.

## Links and integrity

- The page continues to link only to existing first-party routes: `/`,
  `/heartandangel`, `/temple`, `/unframed`, `/heritage`, `/media`, `/lobby`,
  the ritual routes, and the public Instagram/Telegram accounts.
- `PRACTICE_CHRONOLOGY` entries link to `/portfolio#…`, `/heritage#…` and
  `/heartandangel`, all present in the repository.
- The PDF route and its tests are untouched by this task. The PDF still renders
  from `lib/portfolio/content.ts` and therefore inherits the corrected
  biography and captions.

## Visual and responsive checks

- Desktop (1440), tablet (768) and mobile (390) layouts are exercised by
  `tests/portfolio.spec.ts`, including horizontal-overflow checks and the new
  sections.
- The documentation register and chronology collapse to a single column on
  narrow screens. The objects chapter is intentionally smaller than the
  painting/drawing and public-space chapters so merchandise photography does
  not dominate.
- Screenshots before and after are stored in `artifacts/portfolio/`:
  - `editorial-before-desktop.jpg` (a copy of the pre-change `web-desktop.jpg`)
  - `web-tablet.jpg` and `web-mobile.jpg` (pre-change tablet/mobile captures)
  - `editorial-after-desktop.jpg`
  - `editorial-after-tablet.jpg`
  - `editorial-after-mobile.jpg`

## Checks run

| Check                                                                                     | Result                                                            |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm typecheck`                                                                          | passed                                                            |
| `pnpm exec eslint` on changed source/tests                                                | passed (0 errors)                                                 |
| `pnpm lint`                                                                               | passed (0 errors; existing repository warnings remain)            |
| `pnpm exec jest app/portfolio lib/portfolio --runInBand`                                  | 30 tests passed                                                   |
| `pnpm test --runInBand`                                                                   | 5,038 tests passed; 668 suites passed, 1 suite skipped            |
| `pnpm exec playwright test portfolio.spec.ts --config=tests/pierrot.playwright.config.ts` | 7 tests passed                                                    |
| `pnpm build`                                                                              | passed with placeholder Supabase env required by existing routes  |
| Content-integrity and optional-metadata tests                                             | passed                                                            |
| Desktop / tablet / mobile screenshots                                                     | captured; 0 horizontal overflow                                   |
| `pnpm lint:css`                                                                           | skipped: `stylelint` is not installed in this workspace           |
| Real Safari/iPad smoke test                                                               | not run; WebKit host dependencies unavailable in this environment |

## Owner review

The claim/source ledger is in `docs/portfolio-editorial-ledger.md`. Material
questions for the owner are listed there, including missing work metadata,
the exact status of After the Monument, and the same retired residence wording
that still appears on `/isakeyforall` and `/unframed` outside this task's scope.
