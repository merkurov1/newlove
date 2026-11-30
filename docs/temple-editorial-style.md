# Temple / Heart & Angel — Editorial Standard (English)

This document is the editorial reference for the Temple surfaces. The English
copy in the repository is the source of truth; future localisation should
translate this text rather than rewrite it.

## Voice

- Quiet, human, and grounded. Speak to one visitor, not to an audience.
- A ritual is an invitation, not a promise of transformation.
- Prefer plain verbs and short sentences: _set down_, _keep watch_, _stay with
  the heart_, _open_, _continue_.
- Keep the mystery in the image and in the pause, not in vague adjectives. Do
  not explain the ritual with marketing language.
- No religious sermon, no esoteric marketing, no clinical or wellness-product
  language, no technical implementation detail in visitor copy.
- Never imply that a payment, a tap, or an AI reading has a guaranteed
  spiritual, psychological, or material result.
- The Absolution and Cast rituals may keep their dry, self-aware edge. Their
  irony must come from precision, not from cruelty or jargon.

## Mechanics

- Use **American English** spelling: _center, behavior, color_.
- Use the **Oxford comma** in lists of three or more.
- Headings and section titles: Title Case or the established caps treatment.
  Body copy and button labels: sentence case. Uppercase is applied by CSS where
  the visual design calls for it, not typed into the source string.
- Buttons and links describe the action they perform. No "submit", "proceed",
  "protocol", "transmit", or "initialize".
- Use the ellipsis character `…` and the em dash `—`. Use `·` only as the
  established separator inside compact labels.
- Status messages say what happened and what the visitor can do next. Never
  expose HTTP codes, provider names in error strings, database terms, or
  internal event names.
- Preserve real product names: _Stripe_, _Telegram_, _DeepSeek_.

## Glossary and capitalization

| Term | Meaning | Treat as | Notes |
| --- | --- | --- | --- |
| **Temple** | The whole digital place and its product surface. | Proper noun, capital T. | "the Temple" in body copy. "Digital Temple" in titles and metadata. |
| **The Sanctuary** | The Temple's home page and its name for the space. | Proper name, capital S. | "The Sanctuary" on its own; "the Sanctuary" mid-sentence. Never lowercase as a generic synonym for a wellness space. |
| **Heart & Angel** | The authored world and project. | Proper name, ampersand. | Do not shorten to "Heart and Angel" in UI. |
| **World** | The landscape that opens before the Temple. | Capital W when named. | `/heartandangel/world`. |
| **Vigil** | The ritual of keeping watch and offering a spark. | Capital V. | "the Vigil", "keep the Vigil". |
| **spark** | One offering of light in the Vigil. | Lowercase. | Capitalize only at the start of a sentence or in an all-caps CSS label. |
| **heart** | The shared heart artwork. | Lowercase. | "the shared heart", "the heart". |
| **flame** | The lit state of the shared heart. | Lowercase. | "the flame", "the shared flame". |
| **keeper** | A person who has offered a spark in the last 24 hours. | Lowercase. | "keepers · 24h". |
| **ritual** | The general form. | Lowercase. | Capitalize the ritual names below. |
| **Calm** | The breathing ritual (page title: Keep Calm). | Capital C. | Menu label is Calm. Page title is Keep Calm. |
| **Let It Go** | The release ritual. | Capital L, I, G. | No hyphen. |
| **Absolution** | The confession and release ritual. | Capital A. | The certificate may use "absolution" only inside a quoted line. |
| **Cast** | The question-and-archetype ritual. | Capital C. | Russian brand label: Каст. |
| **Tribute** | The act of material support. | Capital T for the ritual; lowercase for a generic offering. | Money amounts are "amounts", never "offerings". |
| **Chronicles** | The public record feature. | Capital C. | "the chronicle" (lowercase) may describe the living record in body copy. |
| **trace** | One public entry left by a ritual. | Lowercase. | "the last seven traces". |
| **chamber** | A linked room in the Temple. | Lowercase. | Section title: Chambers. |
| **pilgrim** | A visitor, used with warmth and restraint. | Lowercase in body; capital P only as a fallback name/label. | Do not use it as a synonym for "user". |
| **AI chaplain** | Pierrot's role on the Absolution certificate. | Lowercase role. | Preserve the authored persona. |

## CTA and system-message contract

| Copy | Actual behavior |
| --- | --- |
| `Support the Temple →` | Opens the canonical `/tribute` page (localized `/ru|de|fr|es/tribute`). |
| `Support the Temple with $5/20/100` | Creates a Stripe Checkout session for that amount and opens it. |
| `$5` / `$20` / `$100` on `/tribute` | Creates the Stripe Checkout session immediately; one amount choice is the whole instruction. |
| `Choose an amount` / `Continue` | Validates the optional custom amount locally, then opens Stripe Checkout. |
| `Open checkout in browser` | Opens the same saved checkout URL outside Telegram. |
| `Check payment status` | Re-verifies the pending session; it does not charge again. |
| `Send Spark` / `SEND SPARK` | Authenticates a guest if needed, then claims a spark for the signed-in identity. |
| `ENTER THE VIGIL` (Telegram native button) | Opens `/vigil`; it does not send a spark by itself. |
| `Tap the heart to enter the Vigil` | Guest tap on the home heart opens `/vigil`. |
| `Tap to send a spark` | Signed-in tap on the home heart sends the Vigil claim. |
| `Receive Absolution` | Starts the local Absolution ceremony; only a completion signal is written. |
| `Save certificate` | Renders and downloads the local certificate image. |
| `Start a new absolution` | Resets the ceremony to the confession step. |
| `Analyze` | Sends the ten answers to the reading endpoint. |
| `Save` (Cast email form) | Links the reading to the email; it does not create an account. |

## Tribute conversion path

The canonical `/tribute` page keeps the amount and the checkout action above
the first mobile viewport. Live totals and the donor signal sit below the
payment form.

| Surface | Actions before Stripe Checkout | Required fields on site |
| --- | --- | --- |
| Desktop browser | 1 click on a preset amount | 0 |
| Mobile Safari | 1 tap on a preset amount | 0 |
| Android Chrome | 1 tap on a preset amount | 0 |
| Telegram Mini App | 1 tap on a preset amount; the wallet opens through `openLink` when supported, otherwise the saved checkout offers `Open checkout in browser` | 0 |
| Any surface, custom amount | 1 field entry + 1 button | 0 required (one optional amount field) |

No login, registration, name, email or message is requested before Stripe
Checkout. The hosted Stripe page collects whatever payment details it needs
and shows only the wallet methods the account actually supports.

## Russian Cast terminology (current)

Only the Cast currently has a Russian reading. Keep these mappings when
editing it; do not introduce a second translation of the same term.

| English | Russian | Note |
| --- | --- | --- |
| The Cast | Каст | Brand name; keep the capital К. |
| The Sanctuary | Святилище | The Cast masthead. |
| Temple | Храм | Used for returning to the Temple. |
| reading | прочтение | The result, not "чтение". |
| reading language | язык прочтения | The selector label. |
| archetype | архетип | Keep lowercase in prose. |
| agency index | индекс субъектности | Not "агентность". |
| answer | ответ | The visitor's free text. |

## Inventory of authored sources

The following files contain authored Temple copy. All were reviewed in this
pass. User-generated content is listed separately and was not edited.

### Temple home and shared chrome

- `app/temple/page.tsx` — page metadata, Open Graph, Twitter, image alt.
- `app/temple/layout.tsx` — layout metadata, Open Graph, Twitter, image alt.
- `app/temple/TempleClient.tsx` — hero, Vigil states, ritual menu, Tribute,
  Traces, Chambers, footer, Spark statuses, aria labels.
- `app/tribute/page.tsx` — canonical Tribute page entry and English locale.
- `app/tribute/TributeExperience.tsx` — amount selection, immediate Stripe
  checkout, payment return states, live signal, fallback, validation, aria.
- `app/tribute/layout.tsx` — Tribute metadata and canonical URL.
- `components/TempleTopBar.tsx` — back labels.
- `components/temple/AddToHomePrompt.tsx` — Home Screen offer.
- `components/temple/RitualModal.tsx` — shared ritual dialog chrome.
- `components/temple/TempleChronicles.tsx` — statistics, live/empty/error
  states, identity opt-in, pagination.
- `lib/temple/feed.ts` — public ritual labels and descriptions.
- `lib/temple/ritualMenu.ts` — ritual menu labels.

### Rituals

- `app/heartandangel/calm/page.tsx` — metadata, structured data, screen-reader
  summary.
- `components/HeartPhysics.tsx` — completion status, motion permission, aria.
- `app/heartandangel/letitgo/page.tsx` — metadata and structured data.
- `components/LetItGoAngel.tsx` — screen-reader summary, counter, instruction,
  aria labels, event description.
- `app/absolution/AbsolutionClient.tsx` — confession, certificate, processing,
  errors, save/reset actions.
- `app/absolution/layout.tsx` — metadata.
- `app/cast/CastClient.tsx` — English and Russian copy, questions, processing,
  result labels, email form, errors.
- `app/cast/layout.tsx` — metadata.
- `app/tribute/TributeExperience.tsx` — canonical amount selection, payment
  states, fallback, errors, labels.
- `app/tribute/layout.tsx` — metadata.
- `app/vigil/VigilExperience.tsx` — scene copy, identity, status, share.
- `app/vigil/useVigilController.ts` — authentication, claim, cooldown, and error
  messages.
- `lib/vigil/cooldown.ts` — cooldown labels and messages shown by the API and
  both Vigil surfaces.
- `lib/tributes/checkoutClient.ts` — default checkout message sent to Stripe.
- `app/api/tribute/checkout/route.ts` — amount validation and Stripe product
  copy.
- `app/api/tribute/verify/route.ts` — payment status and retry messages.
- `app/api/vigil/claim/route.ts` — claim, cooldown, and error messages.
- `app/vigil/layout.tsx` — metadata.
- `components/vigil/VigilShare.tsx` — share action and outcomes.

### Entry points and Telegram

- `app/@modal/(.)absolution/page.tsx`
- `app/@modal/(.)cast/page.tsx`
- `app/@modal/(.)tribute/page.tsx`
- `app/@modal/(.)vigil/page.tsx`
- `app/@modal/(.)heartandangel/calm/page.tsx`
- `app/@modal/(.)heartandangel/letitgo/page.tsx`
- `lib/telegram/navigation.ts` — Mini App navigation labels and descriptions.
- `components/telegram/TelegramNavigation.tsx` — navigation chrome and aria
  labels.
- `components/telegram/useTelegramBottomButton.ts` — native button integration
  (no visitor copy).
- `app/heartandangel/page.tsx` — structured data descriptions for the Temple
  entry works.
- `app/heartandangel/world/page.tsx` and `components/WorldScene.tsx` — World
  metadata, screen-reader summary, and entry aria labels.

### Internal exceptions

The following surfaces contain strings but are not public visitor copy and were
left unchanged:

- `app/temple/TempleLogs.client.tsx` and `app/temple/TempleLogs.server.tsx` —
  legacy internal log renderer, not mounted on the public Temple.
- `app/temple/whispers/page.tsx` — admin-only moderation view.
- `app/temple/WhisperActions.client.tsx` and
  `app/temple/WhisperTest.client.tsx` — admin-only recording tools.
- `components/TempleNav.tsx` and `components/TempleWrapper.tsx` — legacy
  `?mode=temple` wrappers with no public English copy.

### User-generated content (never edited)

- Visitor display names, Telegram names, and public identity opt-in values.
- Absolution names, selected burdens, and any typed confession.
- Cast free-text answers and the AI-generated reading body.
- Chronicle visitor names and any future visitor-authored text.
- Whisper audio and transcriptions.

## Consistency rules for future edits

1. Change the source string, not the rendered case. CSS owns uppercase.
2. When a label appears in two places, keep the same wording. The ritual
   descriptors live in `app/temple/TempleClient.tsx` and
   `lib/telegram/navigation.ts`; update both together.
3. Keep metadata descriptions aligned across `page.tsx`, `layout.tsx`, Open
   Graph, and Twitter for the same route.
4. Do not add a new term without adding it to the glossary above.
5. Any new user-facing string must be covered by the copy inventory test in
   `app/temple/__tests__/editorialCopy.test.ts`.
