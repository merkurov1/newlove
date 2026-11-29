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
- The certificate is a paper keepsake inside the night shell: deep plum ink,
  warm gold hairline, the original heart in an arch window and the original
  `IMG_0947.png` seal placed below the document text so neither artwork is
  obscured. The seal reveal is preserved.
- Confess, processing, receipt, stamp reveal, save-busy and save-error states
  are all rendered inside the same shell.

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
- The 320px certificate was compacted to 441px tall so it fits the shared
  content slot above the dock; longer content still scrolls inside the modal.
- The primary confession button, download and reset controls remain reachable
  and inside viewport bounds after scrolling the shared content slot.
- Escape, the `← Temple` control and the Telegram BackButton all close the
  modal and remove the `ritual-modal-open` body lock.
- Escape restores focus to the Absolution ritual link and preserves Temple
  scroll position.
- `/absolution` still renders the same `AbsolutionClient` as a standalone page
  with its own Sanctuary-tone top bar.
- The exported PNG includes the preserved heart and `IMG_0947.png` seal at 2×
  scale. Certificate values wrap instead of clipping under html2canvas.
- The public trace remains completion-only and `Anonymous`; name, burden and
  confession stay local.

## Limitations

- No real Telegram client or iOS device was available in the runner. Telegram
  insets and the WebView were emulated in Chromium only.
- The local dev server uses placeholder Supabase credentials, so the ABSOLUTION
  trace write is reported by component tests through a mocked logger; no
  production event was written.
- Remote artwork availability depends on the existing public Supabase bucket.
