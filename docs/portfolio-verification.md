# /portfolio verification

**Route:** `https://www.merkurov.love/portfolio`  
**Build output:** static (`○ /portfolio`) for the web page; `GET /portfolio/pdf` is a dynamic Node route.
**PDF edition:** A4, 11 pages, generated server-side as a real PDF file and inspected page by page.

## What was built

- A single English editorial page at `app/portfolio/page.tsx`.
- One static content source at `lib/portfolio/content.ts`; the PDF layout reads the same content and the same 14 original Supabase Storage images.
- One client action, `components/portfolio/SaveAsPdfButton.tsx`, which requests `GET /portfolio/pdf` instead of calling `window.print()`.
- A dedicated A4 composition in `lib/portfolio/pdf.ts` built with `pdf-lib`; no browser print stylesheet and no print dialog.
- `app/portfolio/pdf/route.ts` serves `application/pdf` with
  `Anton-Merkurov-Selected-Works-2026.pdf`. Desktop receives an attachment;
  iOS/iPadOS receives an inline PDF in a new tab so Safari's Share → Save to
  Files flow is available.
- Image fetches are time-limited, content-type checked, downsampled with
  `sharp` for a predictable file size, and embedded at their source aspect
  ratio. A failed image keeps its reserved frame, shows an honest placeholder
  and makes the response uncacheable instead of breaking the edition.
- The site header is suppressed only on `/portfolio`; the page carries its own cover index (including a Home link), project links and the shared site footer.

## Content checks

- Heart & Angel is presented as the centre: `IMAGE → OBJECT → PUBLIC SPACE → DIGITAL ENVIRONMENT → SACRED SPACE → SHARED WORLD`.
- Painting, drawing, made-and-sold objects, public-space interventions, digital artifacts and the Temple use original repository / Supabase assets. All 14 artwork URLs were checked and return HTTP 200.
- The Temple is described as a sacred digital space with the central heart, Vigil, light, traces and Chronicles.
- The multiplayer world is labelled **In development** and has no invented product screenshot.
- UNFRAMED, Heritage Archive and Media Archive are present as short secondary projects.
- Biography is limited to repository-backed facts: artist, art dealer, media/communication expert, analyst and writer; great-grandson of Sergey Dmitrievich Merkurov (1881–1952); born in Moscow and living between Moscow and London; Heart & Angel from 2015; Sergey Merkurov Museum in Gyumri and archive work.
- The Media Archive is described without the historical, unverified counts.

## PDF export checks

- Save as PDF never calls `window.print()`; a Playwright test records `window.print` calls and asserts zero.
- The button triggers a real download named
  `Anton-Merkurov-Selected-Works-2026.pdf` with `application/pdf`; Playwright
  reads the bytes and verifies the `%PDF` signature plus A4 dimensions.
- The 11-page composition uses fixed A4 margins, a running header/footer,
  an editorial grid, captions next to their images, widow/orphan guards and
  explicit page breaks. It is not a print of the responsive page.
- All 14 originals are present. Wide, portrait and square images; the Temple
  triptych; graffiti; and long text sections were reviewed in the rendered
  pages for clipping, stretching, overlaps and empty pages.
- 17 external URI annotations are present (email, rituals, projects and
  social links) plus 5 internal cover-navigation destinations. Link text is
  extracted from the PDF and the URIs are asserted in tests.
- The generated file is approximately 1.8 MB.
- The page-by-page contact sheet is `artifacts/portfolio/pdf-preview.jpg`.

## Device status

Desktop, tablet and mobile web layouts were exercised with Playwright
Chromium. The iPad branch (new tab + inline PDF) was exercised with an
emulated iPad user agent in Chromium. A real Safari/iPadOS device and the
WebKit engine were not available in this environment, so those remain
unverified.

## Main changed files

- `app/portfolio/page.tsx` (existing content surface; unchanged)
- `app/portfolio/portfolio.module.css` (browser print stylesheet removed)
- `app/portfolio/__tests__/page.test.tsx`
- `app/portfolio/pdf/route.ts`
- `app/portfolio/pdf/__tests__/route.test.ts`
- `components/portfolio/SaveAsPdfButton.tsx`
- `components/portfolio/__tests__/SaveAsPdfButton.test.tsx`
- `lib/portfolio/pdf.ts`
- `lib/portfolio/pdf-meta.ts`
- `lib/portfolio/__tests__/pdf.test.ts`
- `lib/portfolio/content.ts` (existing single content source; unchanged)
- `tests/portfolio.spec.ts`
- `package.json`, `pnpm-lock.yaml` (`pdf-lib`)
- `docs/portfolio-verification.md`
- `artifacts/portfolio/pdf-preview.jpg` (11-page contact sheet)
- Existing web screenshots: `artifacts/portfolio/web-desktop.jpg`,
  `artifacts/portfolio/web-tablet.jpg`, `artifacts/portfolio/web-mobile.jpg`

## Checks run

| Check                                                                                     | Result                                                                    |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `pnpm typecheck`                                                                          | passed                                                                    |
| `pnpm exec eslint` on changed source/tests                                                | passed with 0 errors                                                      |
| `pnpm exec jest ... --runInBand` for the PDF/route/button/page tests                      | 23 tests passed                                                           |
| `pnpm exec playwright test portfolio.spec.ts --config=tests/pierrot.playwright.config.ts` | 7 tests passed                                                            |
| `pnpm verify`                                                                             | passed                                                                    |
| `pnpm build`                                                                              | passed with placeholder Supabase env required by existing routes          |
| PDF render and page-by-page contact sheet                                                 | 11 pages; 14 images; no blank or clipped pages; 17 URI + 5 internal links |
| Web screenshots at 1440 / 768 / 390                                                       | 0 horizontal overflow; all artwork images loaded                          |
| Real Safari/iPad smoke test                                                               | not run; WebKit host dependencies unavailable                             |
