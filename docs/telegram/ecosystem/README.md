# Telegram ecosystem — audit and design package

Date: 2026-11-28
Status: **audit + design only**. No production change, no code change, no
migration, no queue entry. This package is the Stage 0 deliverable required by
the task specification.

## What this package is

A read-only technical map of the Telegram surfaces that already exist around
Merkurov, an inventory of the metrics that can honestly be computed today, and
a design for the main channel, the community group and Pierrot's behaviour in
each of them.

## What this package is not

- It is not an implementation. Nothing here is deployed or applied.
- It does not change Flow → UNFRAMED, Temple bot → Heart & Angel, Vigil, tokens,
  permissions or production environment.
- It does not add the task to the execution queue. The task record must stay in
  **Inbox / draft** until the owner approves a later stage (see
  [05-implementation-plan.md](./05-implementation-plan.md#0-record-status)).

## Evidence legend

Every non-obvious statement is marked. Do not promote a weaker class to a
stronger one.

| Mark  | Meaning                                                                                     |
| ----- | ------------------------------------------------------------------------------------------- |
| `[P]` | Public production check, read-only, 2026-11-28: `t.me/s/<channel>` and `t.me/<chat>` pages. |
| `[R]` | Verified in repository code at the cited path.                                              |
| `[D]` | Stated by an existing repository document; may be stale.                                    |
| `[U]` | Unverified. Needs the owner, a bot token, production SQL or a Telegram client.              |

Public preview data is a snapshot, not an analytics source. It is used here only
to prove that a surface exists and who posts to it.

## Executive summary

1. **@merkurov_am already exists** as _Art x Love x Money_, 141 subscribers,
   posted by the personal account **Anton Merkurov**, not by a bot. `[P]`
2. **There is no code path that publishes to @merkurov_am.** The Flow crosspost
   targets one configured channel (`TELEGRAM_CHANNEL_ID`), and the Temple bot
   targets `@heartandangel`. A main-channel publisher must be built as a new,
   isolated module. `[R]`
3. **Flow → UNFRAMED is live.** @unframed_am shows 14 public posts in the last
   three days, 13 attributed to **Pierrot**, with `[ Flow ]` links. `[P]`
4. **Temple bot → Heart & Angel is live.** @heartandangel shows the exact
   `Зажгли ещё одно сердечко. ❤️ / Открыть храм` message from sender
   **Temple of Love**, repeatedly, in the last three days. `[P]`
5. **@merkurov_art exists** as a public group named `🎨❤️💰`, description
   _"Communication hub"_, 4 members. No Discussion Group link is visible on the
   main channel preview. `[P]`
6. **Pierrot is already group-aware but passive.** It answers only a mention, a
   reply to the bot or a command, ignores bot senders and ignores channel posts.
   Privacy Mode is preserved on purpose. `[R]`
7. **Context isolation is strong and already enforced.** Telegram profiles live
   in dedicated `pierrot_tg_*` tables keyed by user × scope
   (`private`, `private:t<topic>`, `group:<chat>[:t<topic>]`, `inline:*`,
   `guest:*`). Owner history, Brain and projects are not reachable from this
   store. `[R]`
8. **Publication metrics are available; reach metrics are not.** The repo can
   count Flow publications by type and period, crosspost status, Vigil sparks,
   Temple sessions/rituals and identity-based participant counts. It cannot
   produce channel views, reactions, forwards or subscriber growth without a
   new Telegram data path. `[R]`
9. **A naive sum of Temple sources would double count.** One spark appears in
   `vigil_spark_claims`, `temple_log`, `vigil_channel_outbox` and
   `temple_analytics_events`. Only one of them may be the counting source. `[R]`
10. **The current main channel already mixes manual posts and forwards** from
    Unframed and Heart & Angel, roughly 1–5 posts/day in the observed week. The
    1–3/day target is therefore a ceiling for _automated_ output, not a licence
    to add volume. `[P]`

## Documents

| Document                                                                         | Contents                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [01-technical-map.md](./01-technical-map.md)                                     | Bots, tokens, endpoints, handlers, permissions, data model, context isolation.              |
| [02-metrics-inventory.md](./02-metrics-inventory.md)                             | Every usable metric: source, meaning, period, grain, limits and dedupe.                     |
| [03-main-channel-editorial-design.md](./03-main-channel-editorial-design.md)     | Positioning, formats, authorship, frequency, selection, safeguards.                         |
| [04-pierrot-group-and-channel-modes.md](./04-pierrot-group-and-channel-modes.md) | Group behaviour, silence/initiative rules, privacy, channel voice.                          |
| [05-implementation-plan.md](./05-implementation-plan.md)                         | Staged plan, proposed schema/env, test plan, rollback, owner decisions.                     |
| [06-stage-1-implementation.md](./06-stage-1-implementation.md)                   | Stage 1 read-only metrics, registry and owner digest evidence.                              |
| [07-stage-2-implementation.md](./07-stage-2-implementation.md)                   | Stage 2 review-only drafts, owner workflow, validation and migration.                       |
| [08-stage-2-owner-workspace.md](./08-stage-2-owner-workspace.md)                 | Owner-only Telegram Editorial page, run safety, draft actions and unverified prerequisites. |

## Confirmed facts vs assumptions

### Confirmed

- Four bot identities are referenced in code: `PIERROT_BOT_TOKEN`,
  `TEMPLE_BOT_TOKEN`, `TELEGRAM_BOT_TOKEN` (legacy), `OSIRIS_BOT_TOKEN`
  (legacy/fallback). No new bot is required by this design. `[R]`
- Automated channel writers in code are the Flow crosspost, the Vigil
  announcement, and one legacy `/api/bot` `pub_post` callback that sends a photo
  to `CHANNEL_ID`. The legacy path has no documented production use. `[R]`
- Channel identity is configuration, not code:
  `TELEGRAM_CHANNEL_ID | PIERROT_CHANNEL_ID | OSIRIS_CHANNEL_ID` for Flow and
  `TEMPLE_CHANNEL_ID | HEART_AND_ANGEL_CHANNEL_ID | @heartandangel` for Vigil.
  The repository cannot prove which numeric channel `TELEGRAM_CHANNEL_ID`
  points at. `[R]` `[U]`
- Anton's manual posts and bot posts are already visually distinguishable in
  Telegram: "Anton Merkurov" vs "Pierrot" vs "Temple of Love". `[P]`
- The main channel has no visible comment widget / linked discussion group in
  the public preview. `[P]`

### Assumptions (must be confirmed by the owner)

- @merkurov_am is the intended main channel and will stay under Anton's
  personal account for manual posts.
- @merkurov_art is the intended community group.
- Automated posts may use the existing Pierrot bot as the author, without a new
  bot.
- The owner accepts a review-first publishing mode before any autonomous post.

### Unknown until production access

- Registered webhook URL, `allowed_updates` and pending errors per token. `[U]`
- Whether the Pierrot bot is an administrator of @merkurov_am and @merkurov_art
  (posting to a channel requires administrator rights). `[U]`
- Actual deployed migrations and table shapes versus `migrations/`. `[U]`
- Whether any private metrics beyond the public preview exist today. `[U]`

## Owner decisions required before Stage 1

| ID  | Decision                                                                  | Recommended default                                                  |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| D1  | Confirm @merkurov_am as main channel and @merkurov_art as community group | Confirm both                                                         |
| D2  | Author bot for automated main-channel posts                               | Reuse `PIERROT_BOT_TOKEN`; no new bot                                |
| D3  | First publishing mode                                                     | Review-first (draft to owner DM, explicit approval)                  |
| D4  | Automated budget and minimum interval; manual posts stay unlimited        | 3 per rolling 24 h, ≥ 90 minutes; `manual_day` suppresses automation |
| D5  | Quiet hours (owner timezone is `Europe/London` in `.env.example`)         | 00:30–08:00 local, no automated posts                                |
| D6  | Group initiative mode                                                     | Off until Stage 4; then one allowlisted group, hard caps             |
| D7  | Whether to link @merkurov_art as Discussion Group                         | Defer; separate decision after Stage 4                               |
| D8  | Approval of the additive schema in document 05                            | Approve before writing any migration                                 |

## Hard boundaries carried into every later stage

- Do not modify `lib/flow/crosspost.ts`, `lib/flow/telegram.ts`,
  `lib/vigil/*`, `lib/temple/*` delivery paths or their environment contract.
- Do not mix tokens or chat targets between bots.
- Do not write private/group content into the channel.
- Do not create artificial activity.
- Do not add external news as the channel's factual basis.
- Do not treat publication counts as reach.
