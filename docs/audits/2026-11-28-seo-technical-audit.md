# merkurov.love — SEO technical audit and remediation

Date: **2026-11-28**
Repository: `merkurov1/newlove`
Base: `main` (working branch `pierrot/dev/a2deead4-1f1e-4f57-94a1-14fa00b5a602/1`)
Production observed: `https://www.merkurov.love`, Vercel deployment id
`dpl_G4P4Q19uYjXZPzMJTpzdzygS261r` in the served HTML.

This report separates measured production facts, code facts, and data that could
not be obtained. No production setting, Search Console setting, database row,
Vercel environment variable or external account was changed.

---

## 1. Executive summary

The site is technically crawlable: **773/773 sitemap URLs returned HTTP 200**,
every one had a self-referencing canonical on `https://www.merkurov.love`, every
one was `index, follow`, and all JSON-LD blocks parsed. The confirmed defects
were narrower and mostly structural:

1. **72 of 140 Flow publications had no `<h1>`** in the initial HTML because the
   title is conditionally hidden for photo/note cards.
2. **`/flow` had only ~374 characters of initial text** and no publications:
   the index is a client component that waits for `/api/flow/items` after mount.
3. **47 sitemap pages had no BreadcrumbList**, including all 3 `/tags/<slug>`
   pages and all 22 Flow issue detail pages.
4. **The homepage emitted a one-item BreadcrumbList**, which cannot qualify;
   it was the only structurally invalid breadcrumb in the whole sitemap crawl.
5. **Root-level artwork articles** used a hand-written breadcrumb and Article
   schema: a Russian “Главная” label on an English page, a Person as publisher,
   no `url`/`@id` on the Article, and a duplicated parent URL in `/digest/*`.
6. **Flow issue pages emitted `NewsArticle`** for a weekly editorial collection,
   with a `Person` publisher and a linked source’s headline as the article
   headline.
7. **`pageMetadata()` advertised `/feed.xml` on every page**, including pages
   with no feed; the root layout repeated the same site-wide alternate.
8. **The sitemap used fixed `.limit(2000/1000/500)` queries.** PostgREST caps a
   response at its configured max rows, so a growing source could be truncated
   without any error.
9. **`scripts/seo-check.ts` only checked JSON parsing**, not Schema.org
   properties, BreadcrumbList positions/canonical ownership, or robots.

All nine are fixed in code and covered by unit/regression tests, except the
parts that require a deployment or GSC data (see §8).

### Breadcrumbs 29 → 4

This cannot be answered with exact dates/URLs from this environment, and the
report does not invent a cause:

- No GSC OAuth credential or stored grant exists in the runner.
- The repository contains GSC coverage/visibility exports from 2026-11-20/22,
  but **no Breadcrumbs enhancement export** and no report metadata with a
  breadcrumb item/page count.
- Google’s **Search Analytics API does not expose the Breadcrumbs enhancement
  report’s valid/invalid item counts**. It can return `searchAppearance`
  dimensions, but not the enhancement report state. The existing project
  integration (`lib/analytics/website/providers/searchConsole.ts`) therefore
  cannot reconstruct the 29→4 counter.
- A paid GSC Wizard was not used.

What the production crawl does prove is that **4 cannot be a site-wide valid
breadcrumb-item count today**: 726 of 773 sitemap pages already emitted a
BreadcrumbList, with **2,150 ListItems**; only the homepage was invalid. So
“29 → 4” is not evidence that hundreds of pages lost breadcrumbs. The minimal
owner-side step to close the question is to open **Search Console → Enhancements
→ Breadcrumbs** for `sc-domain:merkurov.love` and export the affected
items/pages with dates; no secret or manual chat upload is needed.

---

## 2. Method and limits

### 2.1 Production crawl

A read-only crawler fetched every `<loc>` in
`https://www.merkurov.love/sitemap.xml` (773 URLs, 10 concurrent requests) and
parsed raw HTML without executing JavaScript. For each URL it recorded HTTP
status/final URL, canonical, robots, hreflang, `<h1>`s, title, description,
JSON-LD blocks, BreadcrumbList items, visible text length and image alt state.

### 2.2 What was not available

- No `GOOGLE_*`, `GSC_*`, `VERCEL_TOKEN`, `vercel` CLI or `.vercel/` project
  link. No GSC API slice, URL Inspection, crawl stats or deployment history.
- No field CrUX/Lab data. TTFB/HTML bytes were observed but are not used as
  Core Web Vitals proof.
- `pnpm build` cannot complete locally without Supabase env (pre-existing
  baseline failure at `app/api/cast/capture/route.ts`). TypeScript compilation
  and all Jest suites are run instead.
- No live verification of this branch is possible before an approved deploy.

---

## 3. Route / template inventory

| Group | Sitemap URLs |
| --- | ---: |
| `/media/record/*` | 502 |
| `/flow/<slug>` | 140 |
| Flow issues (`/flow-issues/*`, `/en/flow-issues/*`) | 13 |
| English localized routes | 11 |
| `/lots/*` | 9 |
| `/journal/*` | 8 |
| Russian localized routes | 6 |
| `/heartandangel/*` | 6 |
| `/unframed/*` | 5 |
| `/tags*` | 4 |
| German/French/Arabic routes | 3 / 1 / 1 |
| Remaining static/editorial routes | 64 |
| **Total** | **773** |

The full crawl found:

| Check | Result |
| --- | ---: |
| HTTP 200 | 773 / 773 |
| Self-canonical on `www` | 773 / 773 |
| `index, follow` | 773 / 773 |
| Missing canonical | 0 |
| JSON-LD parse errors | 0 |
| Pages with a BreadcrumbList | 726 |
| BreadcrumbList blocks | 726 |
| Breadcrumb ListItems | 2,150 |
| Pages with no breadcrumb | 47 |
| Invalid BreadcrumbLists | 1 (homepage, one item) |
| Pages with no `<h1>` | 75 |
| Pages with more than one `<h1>` | 5 |
| Duplicate titles | 28 groups / 59 URLs |
| Duplicate descriptions | 25 groups / 121 URLs |

No 404, 5xx, noindex, canonical mismatch or redirect in the sitemap was found
in this snapshot. That does not prove Google indexation; it only removes
HTTP/canonical/JSON syntax as explanations for this snapshot.

### 3.1 Host and legacy redirects (residual P0, production configuration)

Measured with `redirect: 'manual'` on 2026-11-28:

| Probe | Observed | Expected | Canonical emitted |
| --- | --- | --- | --- |
| `https://merkurov.love/` | **200**, no `Location` | 308 to `https://www.merkurov.love/` | `https://www.merkurov.love` |
| `http://merkurov.love/` | **200**, no `Location` | 308 to `https://www.merkurov.love/` | `https://www.merkurov.love` |
| `https://www.merkurov.love/stat` | **200** | 308 to `/liveheart/stat` | `/liveheart/stat` |
| `https://www.merkurov.love/projects` | **200** | 308 to `/all` | `/all` |
| `https://www.merkurov.love/feed` | **200** | 308 to `/flow` | `/flow` |
| `https://www.merkurov.love/letters` | **200** | canonical `/journal` (documented duplicate) | `/journal` |

`next.config.js` already declares the first five redirects and `proxy.ts`
already applies the canonical-host guard. The repository is therefore correct;
the live deployment is not executing that routing configuration. This is the
same deployment-drift signature documented on 2026-11-23 and is **not fixed by
this branch**: it needs an approved deploy of current `main` plus a check of the
Vercel production alias and any dashboard-level rewrite. No Vercel setting was
changed here.

---

## 4. Issue matrix (before remediation)

Severity: P0 = blocks discovery/indexation; P1 = materially harms understanding
or structured data; P2 = quality/scale; P3 = polish.

| # | Template / URL count | Issue | Evidence | Sev | Fix | Regression test |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | `/flow` (1) | No publications in initial HTML; ~374 chars; two H1s | Raw HTML text “Flow / Stream of thoughts & media”; 140 Flow URLs exist | P1 | Server reads the first cached page and passes rows into the client feed | `FlowFeedClient` SSR test + production re-crawl |
| 2 | `/flow/<slug>` (72 of 140) | No H1 when the visual title is suppressed | Crawl found 72 Flow URLs with `h1 count 0` | P1 | Always render one H1; `sr-only` when the card intentionally hides the title | Production crawl + feed tests |
| 3 | `/tags/<slug>` (3) | No BreadcrumbList; `/tags/auction` also no H1 and no server text | 3 tags in sitemap; `auction` H1 count 0; JSON-LD only WebSite/Person/Organization | P1 | Add CollectionPage + ItemList + BreadcrumbList; server `sr-only` H1 above client-only auction grid; remove self-only hreflang | Unit breadcrumb tests + crawl |
| 4 | Flow issue detail (22) | No BreadcrumbList; Page declared `NewsArticle` for a weekly collection | 22 URLs; `NewsArticle` headline was a linked source title; publisher was a Person | P1 | `CollectionPage` + ItemList of the issue materials + Home → Flow Issues → Issue breadcrumb | Schema validator + production crawl |
| 5 | `/` (1) | One-item BreadcrumbList | `itemListElement.length = 1` | P1 | Removed; homepage is represented by ProfilePage/WebSite/Person/Organization | Breadcrumb builder throws on <2 items |
| 6 | Root artwork articles | Russian “Главная” on English page; Person publisher; no Article `url`/`@id` | `/ren-magritte-…` JSON-LD | P1 | Shared typed `articleJsonLd` + `breadcrumbJsonLd`; Home → Selection → Article preserved because `/selection` lists every published root article | `structuredData` + breadcrumb tests |
| 7 | `/digest/<slug>` | Breadcrumb parent and leaf used the same URL | `digestPath` twice | P1 | Removed the duplicated level | Builder rejects duplicate URLs |
| 8 | Sitemap dynamic sources | Fixed `.limit(2000/1000/500)` could be truncated by the PostgREST row cap | `app/sitemap.ts` | P1 | `fetchAllPages` pages until a short page; page errors/caps throw and the source is logged and omitted, never silently partial | 4 pagination tests |
| 9 | Every page | `application/rss+xml` pointed to `/feed.xml` even on pages with no feed | `pageMetadata()` default + root layout | P1 | Feed alternates only where `rssPath`/`jsonFeedPath` is declared; Journal and Flow declare theirs | SEO + RSS routing tests |
| 10 | SEO check script | Only JSON parse, not schema integrity | `scripts/seo-check.ts` | P1 | Added Schema.org/BreadcrumbList/robots/hreflang checks via `lib/seo/schemaValidation.ts` | 6 validator tests |
| 11 | WebSite entity | `publisher` pointed to Person while Organization exists | Root layout JSON-LD | P2 | WebSite publisher now `#organization` | Typecheck + schema validator |
| 12 | Flow/media long tail | 28 duplicate title groups, 25 duplicate description groups, mostly mirror Flow posts and generic media citations | Crawl diffs | P2 | **Not mass-rewritten.** Documented for editorial curation; no auto-generated text | — |
| 13 | `/unframed/book`, `/research/novayagazeta2025` | No H1 before JS | Crawl | P2 | Still open; requires a server-rendered public shell without exposing gated content | — |
| 14 | `/2025`, Flow issue HTML | Two H1s | Crawl | P3 | `/flow` and `/art-engine` fixed; `/2025` and issue HTML remain | — |
| 15 | apex host, `/stat`, `/projects`, `/feed` | 200 instead of 308; duplicate origin / soft duplicates | Manual probes in §3.1 | P0 | Repository already has the redirects and proxy guard; **requires deploy + Vercel alias/rewrite check**. No dashboard change made here | Existing `canonicalHost` tests; live probe after deploy |

---

## 5. Changes in this branch

| File | Change |
| --- | --- |
| `lib/structuredData.ts` | Breadcrumb builder validates ≥2 items, non-empty names, absolute URLs, no query/hash, no duplicate URLs; typed `InvalidBreadcrumbError`; WebSite publisher → Organization |
| `app/page.tsx` | Removed invalid one-item BreadcrumbList |
| `app/[slug]/page.tsx` | Root articles use shared `articleJsonLd` + `breadcrumbJsonLd`; English “Home”; publisher Organization; project breadcrumb via builder |
| `app/digest/[slug]/page.tsx` | Removed duplicate breadcrumb URL |
| `app/tags/[slug]/page.tsx` | Added CollectionPage/ItemList/BreadcrumbList, server H1 for the client-only auction grid, removed self-only hreflang |
| `app/flow/page.tsx` | New server wrapper: reads first 10 cached public items, emits CollectionPage/BreadcrumbList and passes rows to the client |
| `app/flow/FlowFeedClient.tsx` | Former client page; accepts `initialItems`/`initialHasMore`; renders a single H1; no first-page fetch when server data exists |
| `app/flow/[slug]/page.tsx` | Always renders one H1 (`sr-only` when the title is visually suppressed) |
| `components/Header.tsx` | Demoted the Flow chrome heading from H1 to div |
| `app/flow-issues/page.tsx`, `app/en/flow-issues/page.tsx` | Added CollectionPage + BreadcrumbList |
| `components/flow-issues/FlowIssueDetail.tsx` | Replaced `NewsArticle` with CollectionPage + ItemList + breadcrumb |
| `lib/seo.ts` | No default RSS alternate; feed types only when explicitly declared |
| `lib/i18n/journal.ts` | Journal explicitly declares `/feed.xml` |
| `app/layout.tsx` | Removed duplicate global RSS alternate |
| `app/sitemap.ts`, `lib/sitemap/fetch.ts` | Paged reads with explicit errors and safety cap |
| `lib/seo/schemaValidation.ts` | Schema.org/BreadcrumbList validator |
| `scripts/seo-check.ts` | Validates schema nodes, breadcrumb order/canonical, robots and hreflang, not just JSON parse |
| `components/art-engine/ArtEngineWorkspace.tsx` | Demoted workspace headings so `/art-engine` has one H1 |
| Tests | `breadcrumbs`, `schemaValidation`, `sitemapFetch`, updated `seo`, `rssRouting`, `FlowPage.telegram` |

### Before / after expected on the next deploy

| Signal | Before (production crawl) | Expected after |
| --- | ---: | ---: |
| Flow index initial text | ~374 chars | first 10 publications + metadata |
| Flow publications without H1 | 72 | 0 |
| Sitemap pages with breadcrumb | 726 | 752 |
| Invalid BreadcrumbLists | 1 | 0 |
| Flow issue `NewsArticle` blocks | 22 | 0 (`CollectionPage`) |
| Pages advertising an irrelevant feed | all | only Journal/Flow |
| Sitemap sources truncated by fixed limit | possible | paged, error-visible |

The remaining 21 pages without breadcrumbs are artistic/utility routes where no
real hierarchy exists (`/2025`, `/cast`, `/temple`, `/tribute`, `/vigil`,
`/absolution`, `/quiz/*`, `/question*`, `/liveheart*`, `/case-study/*`,
`/unframed` and its subpages). They were not forced to get a synthetic
breadcrumb.

---

## 6. Sitemap completeness

`lib/sitemap/fetch.ts` reads a source in 1,000-row pages until a short page.
Every Supabase select requests an exact count; if the page returns fewer rows
than the reported total, the helper throws because the server may be capping
responses below the page size. A page error or a reached safety cap also throws
`SitemapSourceError`; `app/sitemap.ts` logs
`source=<name> status=failed` and omits the whole source rather than publishing
a silently partial one. Articles, Flow items, letters, tags and lots are all
paged; media records come from the existing `getMediaRecords()` source.

Production snapshot completeness was 773 unique `<loc>` URLs, no duplicates,
all on the `www` host, no query/hash, no redirecting `/letters`, `/stat`,
`/projects` or `/feed`. hreflang groups are emitted only for routes that have
real translations (`lib/i18n/config.ts`).

---

## 7. Tests and commands

Executed in this workspace:

- `pnpm typecheck` → exit 0.
- Targeted Jest: 6 suites / 48 tests → pass.
- Flow Telegram suite: 9 tests → pass.
- Full `pnpm test --runInBand` → 639 suites passed, 1 skipped; 4,844 tests
  passed, 10 skipped. One pre-existing expectation in
  `lib/seo/__tests__/rssRouting.test.ts` asserted the old default-RSS behaviour;
  it was updated to the new explicit-feed contract and the full suite was then
  re-run green.
- `eslint` on all touched files → 0 errors, warnings only (mostly pre-existing
  `any`/`setState-in-effect` warnings).
- `scripts/seo-check.ts` smoke test against production with `SEO_LIMIT=3` ran
  and correctly flagged the pre-deploy homepage one-item breadcrumb. After
  deploy the same command should be clean for that URL.
- `pnpm build`: not runnable locally without Supabase env (pre-existing).

---

## 8. What is fixed in code vs. what still needs a deploy / owner access

### Fixed in code and covered by tests

- Flow index server-rendered first page and single H1.
- Flow post H1.
- Breadcrumb integrity builder and removal of the invalid homepage crumb.
- Root article/article-schema/breadcrumb corrections.
- Tags and Flow issue breadcrumbs and flow-issue schema type.
- Sitemap pagination and observable source failures.
- Feed discovery scoping.
- Schema validator and extended SEO check.

### Needs an approved production deploy to observe

- Host/legacy 308s: `next.config.js` + `proxy.ts` are correct, but production
  still answers 200 for the apex host, `/stat`, `/projects`, `/feed`.
- Raw HTML of `/flow` contains real publications.
- 72 Flow post URLs contain an H1.
- 752 sitemap URLs contain a valid BreadcrumbList.
- Flow issue pages expose CollectionPage instead of NewsArticle.
- Homepage no longer exposes a one-item BreadcrumbList.
- Sitemap logs show paged row counts and no `status=failed` source.

### Needs GSC owner access

- The exact meaning/dates/statuses/URLs behind the Breadcrumbs 29 → 4 change.
- Current indexing/coverage and query/page performance.
- URL Inspection for the affected tag/Flow URLs.

---

## 9. Remaining risks and next steps

1. Deploy the branch, then verify the host/legacy 308s and re-run:
   `SEO_BASE_URL=https://www.merkurov.love node --experimental-strip-types scripts/seo-check.ts`.
   Expect `flow`/`tags`/`flow-issues` breadcrumbs and Flow HTML to pass; the
   known `/unframed/book` and `/research/novayagazeta2025` H1 gaps will still be
   reported. If the apex still returns 200, check the Vercel production alias
   and dashboard rewrites — the code already has both the config redirect and
   the proxy guard.
2. Export the GSC Breadcrumbs enhancement report (items/pages/dates/status) and
   compare with the 2,150 breadcrumb items measured here. Until then, do not
   treat 29→4 as proof of lost pages.
3. Curate the 28 duplicate-title / 25 duplicate-description groups, especially
   Flow mirrors of static pages and generic media citations. This is editorial
   work; no automated rewrite was performed.
4. Decide whether the remaining artistic routes need a real breadcrumb parent
   or should stay without one.
5. Restore a reproducible GSC 28-day slice through the existing analytics
   integration; no new GSC dashboard/provider was added.

---

## 10. Reproduce

```bash
curl -s https://www.merkurov.love/sitemap.xml | grep -c '<loc>'
SEO_BASE_URL=https://www.merkurov.love SEO_LIMIT=3 \
  node --experimental-strip-types scripts/seo-check.ts
pnpm typecheck
pnpm test --runInBand
```
