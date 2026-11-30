# Absolution — shared ritual shell evidence

Captured from the local Next.js dev server with Playwright/Chromium using the
existing Supabase test stub and mocked public Temple APIs. The Sanctuary artwork
and the preserved Absolution `Heart1.png` / `IMG_0947.png` files are loaded from
the existing public Supabase media bucket.

## Visual contract

- `/absolution` and the intercepted modal read the shared night-chapel token
  scope from `app/temple/temple.module.css`. There is no Absolution-only palette,
  brown-black ritual background or amber chrome.
- The modal uses the same full-screen `RitualModal` shell as Cast, Vigil and
  Tribute: one dialog, one header, one dock and one circle reveal. The ceremony
  has no nested dialog, overlay or duplicate header.
- The certificate is a night-vellum charter inside the night shell: smoked
  midnight ground, ivory and gold charter typography, a register line with the
  issue date and ID, an asymmetric body with a gold margin rule, the original
  `Heart1.png` crest in a shallow gold niche, and the original `IMG_0947.png`
  heart seal pressed at the foot. Both source artworks are preserved byte for
  byte; neither is redrawn or replaced. The seal reveal is preserved.
- The screenshots in this directory were regenerated against the current
  night-charter composition (the earlier warm-paper pass is retired).
- Confess, processing, receipt, stamp reveal, save-busy and save-error states
  are all rendered inside the same shell.

## Certificate concept study

Three compositions were tested against the night chapel before implementation:

1. **Luminous register** — a wide, horizontally ruled diploma. Rejected: it
   reads as a gallery certificate, loses authority on a narrow phone, and
   returns to the generic document trope.
2. **Reliquary card** — a small dark card with the seal as the dominant object.
   Rejected: it is handsome but too object-like; the pilgrim, burden and
   verdict lose the legible hierarchy of an issued instrument.
3. **Night charter** — a tall smoked-vellum charter with a register line, an
   ornamental frame, an asymmetric body under a gold margin rule, ivory and
   gold typography, and the original heart seal pressed at the foot. Chosen:
   it is unmistakably an issued temple artifact, keeps a document's authority,
   scales to the narrow ritual slot, and belongs to the chapel without copying
   the chapel's violet field.

## Covered viewports

- `small-phone-320x568-*` — smallest supported phone width
- `phone-390x844-*` — common modern phone
- `ipad-portrait-768x1024-*` — iPad portrait
- `ipad-landscape-1024x768-*` — iPad landscape
- `desktop-1440x900-*` — desktop
- `telegram-phone-390x844-*` — Chromium with a stubbed Telegram `WebApp` and
  BackButton (`telegram-app` body state)

Each viewport has:

- `-sanctuary.png` — the current Temple at the same viewport
- `-modal.png` — the Absolution modal in the shared shell
- `-side-by-side.png` — the Sanctuary and Absolution at identical width
- `-certificate.png` — full certificate element after the stamp reveal
- `-certificate-view.png` — certificate and download/reset controls in context
- `-controls.png` — the confession button after scrolling the shared content slot

Additional state evidence:

- `phone-390x844-processing.png` — processing state
- `phone-390x844-save-error.png` — inline save error inside the shell
- `phone-390x844-certificate-export.png` — the actual html2canvas download
- `desktop-standalone-certificate.png` — canonical `/absolution` full page

## Measured behaviour

- The shell and content stay within every viewport with no horizontal overflow.
- The 320px certificate uses a compact charter rhythm; the full seal block
  makes it taller than the shared content slot, so the modal scrolls while the
  certificate keeps its proportions and never overflows horizontally.
- The primary confession button, download and reset controls remain reachable
  and inside viewport bounds after scrolling the shared content slot.
- Escape, the `← Temple` control and the Telegram BackButton all close the
  modal and remove the `ritual-modal-open` body lock.
- Escape restores focus to the Absolution ritual link and preserves Temple
  scroll position.
- `/absolution` still renders the same `AbsolutionClient` as a standalone page
  with its own Sanctuary-tone top bar.
- The exported PNG includes the original `Heart1.png` crest and the original
  `IMG_0947.png` seal at 2× scale on the night-vellum ground. Certificate
  values wrap instead of clipping under html2canvas.
- The seal keeps a definite stage width and escapes the global mobile
  `* { max-width: 100% }` rule, so it stays legible at 320px instead of
  collapsing to zero.
- The public trace remains completion-only and `Anonymous`; name, burden and
  confession stay local.

## Limitations

- No real Telegram client or iOS device was available in the runner. Telegram
  insets and the WebView were emulated in Chromium only.
- The local dev server uses placeholder Supabase credentials, so the ABSOLUTION
  trace write is reported by component tests through a mocked logger; no
  production event was written.
- Remote artwork availability depends on the existing public Supabase bucket.
