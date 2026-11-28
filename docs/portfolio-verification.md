# /portfolio verification

**Route:** `https://www.merkurov.love/portfolio`  
**Build output:** static (`○ /portfolio`) in `next build`  
**Print edition:** A4, 10 pages, exported with Chromium's print pipeline and inspected page by page.

## What was built

- A single English editorial page at `app/portfolio/page.tsx`.
- One static content source at `lib/portfolio/content.ts`.
- One client action, `components/portfolio/SaveAsPdfButton.tsx`, which calls `window.print()`.
- A dedicated print stylesheet in `app/portfolio/portfolio.module.css` with `@page`, page-break, orphan/widow, image and chrome rules.
- The site header is suppressed only on `/portfolio`; the page carries its own cover index (including a Home link), project links and the shared site footer.

## Content checks

- Heart & Angel is presented as the centre: `IMAGE → OBJECT → PUBLIC SPACE → DIGITAL ENVIRONMENT → SACRED SPACE → SHARED WORLD`.
- Painting, drawing, made-and-sold objects, public-space interventions, digital artifacts and the Temple use original repository / Supabase assets. All 14 artwork URLs were checked and return HTTP 200.
- The Temple is described as a sacred digital space with the central heart, Vigil, light, traces and Chronicles.
- The multiplayer world is labelled **In development** and has no invented product screenshot.
- UNFRAMED, Heritage Archive and Media Archive are present as short secondary projects.
- Biography is limited to repository-backed facts: artist, art dealer, media/communication expert, analyst and writer; great-grandson of Sergey Dmitrievich Merkurov (1881–1952); born in Moscow and living between Moscow and London; Heart & Angel from 2015; Sergey Merkurov Museum in Gyumri and archive work.
- The Media Archive is described without the historical, unverified counts.

## Print checks

- Browser print dialog is the only button in the page content.
- All artwork images are eager-loaded and preloaded for the primary visual, so the print dialog always receives the complete edition even when the visitor has not scrolled to the lower chapters. A Jest regression test asserts this.
- Site header, site footer and the Save as PDF button are hidden in print.
- The exported PDF was rendered page by page and contains no blank pages, no clipped text or images, no orphaned chapter labels and no split figure compositions.
- Page 8 and page 10 intentionally carry white space after their closing sections; neither is an empty page.
- 17 link annotations are present in the exported PDF (rituals, projects, contact email and social links).
- The PDF is approximately 14.6 MB because Chrome embeds the artwork as lossless images at print resolution. If a form imposes a 10 MB limit, export with "Background graphics" disabled (≈11 MB) or compress the file before upload.

## Changed files

- `app/portfolio/page.tsx`
- `app/portfolio/portfolio.module.css`
- `app/portfolio/__tests__/page.test.tsx`
- `components/portfolio/SaveAsPdfButton.tsx`
- `lib/portfolio/content.ts`
- `lib/seo.ts` (route copy and sitemap entry)
- `lib/llms.ts` (public route description)
- `tests/portfolio.spec.ts`
- `tests/pierrot.playwright.config.ts`
- `docs/portfolio-verification.md`
- `artifacts/portfolio/web-desktop.jpg`
- `artifacts/portfolio/web-tablet.jpg`
- `artifacts/portfolio/web-mobile.jpg`
- `artifacts/portfolio/pdf-preview.jpg`

## Artifacts

- `artifacts/portfolio/web-desktop.jpg`
- `artifacts/portfolio/web-tablet.jpg`
- `artifacts/portfolio/web-mobile.jpg`
- `artifacts/portfolio/pdf-preview.jpg` (all 10 A4 pages)

## Checks run

| Check                                                                                                                      | Result                                                                           |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm typecheck`                                                                                                           | passed                                                                           |
| `pnpm exec eslint` on changed source/tests                                                                                 | passed with 0 errors (3 pre-existing `any` warnings in `lib/llms.ts`)            |
| `pnpm exec jest app/portfolio/__tests__/page.test.tsx lib/__tests__/seo.test.ts lib/__tests__/sitemap.test.ts --runInBand` | 26 tests passed                                                                  |
| `pnpm exec playwright test --config=tests/pierrot.playwright.config.ts portfolio.spec.ts`                                  | 4 tests passed                                                                   |
| `pnpm build`                                                                                                               | passed with placeholder Supabase env; `/portfolio` is static                     |
| Browser HTML check                                                                                                         | 200; canonical, title, description, Open Graph image, `loading="eager"` verified |
| PDF export and page-by-page render                                                                                         | 10 pages; 14 images; no blank or clipped pages; 17 links                         |
| Web screenshots at 1440 / 768 / 390                                                                                        | 0 horizontal overflow; all artwork images loaded                                 |
| `pnpm lint:css`                                                                                                            | not run; `stylelint` is not installed in this workspace                          |
| Automated axe scan                                                                                                         | not run; `axe-core` is not installed in this workspace                           |
