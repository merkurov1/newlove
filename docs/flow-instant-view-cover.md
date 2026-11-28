# Flow → Telegram Instant View: editorial cover audit (2026-11-28)

## Chain audit

| Stage | Source of truth | Cover decision |
| --- | --- | --- |
| Content source | `lib/flow/content.ts` | `readExplicitFlowCover()` accepts only an explicit `cover` marker (or an `images[]` record flagged as cover). Link previews, video thumbnails, legacy `image` fields and gallery order are never cover candidates. |
| Body | `lib/flow/content.ts` | If the marked cover URL is also an image in the Markdown/HTML body, `extractFlowCoverFromBody()` removes that image once, moving its `alt` caption and wrapper link to the cover. |
| SSR | `app/flow/[slug]/page.tsx` | One `<figure data-flow-cover>` is rendered above the reader hero. The hero (`data-flow-hero`) renders `content.gallery`, which excludes the cover exactly once. |
| OG metadata | `lib/flow/metadata.ts`, `app/flow/[slug]/page.tsx` | `og:image` is emitted only for `coverImage`. A no-cover post explicitly sets `openGraph.images: []`, which also blocks Next.js from inheriting the site-wide `app/opengraph-image`. Twitter/X keeps the existing social fallback. Canonical URL is unchanged. |
| Image delivery | `components/flow/FlowImage.tsx`, `lib/flow/image.ts` | The cover uses the original URL with a 2000px Supabase transform, `priority`, `sizes`, and a natural aspect ratio. The click-through anchor keeps `cover.link` when present. |
| Instant View | `telegram/instant-view/merkurov.love.iv` | **Unchanged.** The frozen template already reads `image_url` from `og:image` and the body from `[data-flow-hero]`. The cover is outside the hero, so Telegram shows it once as `image_url` and never as a body image. |
| Crosspost | `lib/telegram/instantView.ts` | Unchanged. Valid editor hash → `t.me/iv`; missing/invalid hash → canonical or Mini App fallback. The hash stays server-only. |

## Editorial cover marker

Set the marker through the composer's **Cover** button on an image thumbnail, or in item metadata:

```json
{
  "cover": {
    "url": "https://…/cover.jpg",
    "alt": "Caption shown under the cover",
    "caption": "Optional caption",
    "credit": "Photo: …",
    "href": "https://…/click-through"
  }
}
```

A plain string (`"cover": "https://…/cover.jpg"`) is also accepted. `cover_image`,
`coverImage`, `cover_url`, `coverUrl` and `metadata.flow.cover` are accepted as
legacy aliases. An `images[]` record may instead carry `is_cover: true`,
`cover: true`, or `role: "cover"`.

There is intentionally **no fallback**. A post without a marker has no cover in
Instant View, even when it has gallery images, a link preview or a generated OG
card. This avoids promoting an arbitrary first image from the middle of an
article.

## Published date

Telegram's official Instant View manual defines `published_date` as **Unixtime**
and provides `@datetime` for conversion. The frozen template reads
`$article//time/@datetime` directly. The SSR page therefore emits a small
`<time data-flow-published-unix datetime="<unix seconds>">` node before the
visible reader date. The visible `<time>` keeps its ISO `datetime`; JSON-LD and
Open Graph still use the ISO `published_at`.

## Template and hash gate

The repository template remains byte-for-byte frozen (its checksum test is
unchanged). No `rhash` was read, generated, logged or committed. A new editor
hash and live Telegram client verification remain owner-only and are explicitly
**unverified** here.

## Verification

- Unit: `lib/flow/__tests__/content.cover.test.ts`
- SSR: `app/flow/[slug]/__tests__/FlowItemPage.cover.test.tsx`
- Metadata: `app/flow/[slug]/__tests__/metadata.cover.test.ts`
- Instant View fixture: `lib/telegram/__tests__/instantViewTemplate.test.ts`
- Crosspost hash/fallback: `lib/flow/__tests__/telegramInstantView.test.ts`,
  `lib/telegram/__tests__/instantView.test.ts`
