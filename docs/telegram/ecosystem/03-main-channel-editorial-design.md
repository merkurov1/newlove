# 03 — Main channel @merkurov_am: editorial design

Status: design proposal. No publishing code exists yet. Evidence marks follow
[README.md](./README.md#evidence-legend).

## 1. What the channel is

**An authored media about Anton Merkurov and the ecosystem he is building.**
Not a news aggregator, not a Flow mirror, not a second UNFRAMED.

The subject is always one of:

- Anton's own publications, findings, experiments and observations;
- Flow / UNFRAMED as a product and a body of work;
- Temple / Heart & Angel, Vigil and the rituals;
- the Journal and its issues;
- project development: releases, milestones, failures worth naming;
- AI experiments that changed how the work is made.

External news is never the reason for a post. An external link may appear only
when Anton himself published about it, and then the post is about Anton's take,
not about the news.

The channel already exists as **Art x Love x Money** (@merkurov_am, 141
subscribers at the 2026-11-28 snapshot), written by Anton's personal account. `[P]`
This design adds an automated editorial collaborator; it does not rebrand or
replace the channel.

## 2. Authorship model (non-negotiable)

| Author             | How it appears                          | What it may write                              |
| ------------------ | --------------------------------------- | ---------------------------------------------- |
| **Anton**          | personal Telegram account, no footer    | anything, at any time, without approval        |
| **Pierrot**        | bot account + explicit signature footer | editorial formats defined here, with sources   |
| **Temple of Love** | Temple bot                              | only the existing anonymous Vigil announcement |
| **Unframed**       | Flow crosspost via Pierrot bot          | only the existing Flow publication             |

Rules:

1. Pierrot never writes as Anton, never uses the first person as Anton, never
   signs with Anton's name.
2. References to Anton are third person: «Антон опубликовал…», «в новой записи
   Антона…». A direct quote is allowed with attribution and a link.
3. Every automated post ends with a stable signature line: `— Пьеро` (RU) or
   `— Pierrot` (EN). The bot display name alone is not considered sufficient
   because forwards can hide it.
4. Format label is part of the first line. The Daily Summary issue headline is
   `Вечерний Пьеро`; other formats use labels such as `Пьеро · отчёт Храма`,
   `Пьеро · выбор из Flow`. Historical `Пьеро · сводка дня` bodies remain
   readable.
5. Anton's manual posts are never edited, deleted, delayed, rate-limited or
   "corrected" by automation. Automation counts only its own output.

## 3. Voice

- Calm, specific, first-hand where possible. No hype, no growth-hack tone.
- One idea per paragraph. Short sentences. Links instead of vague references.
- Numbers only with a source and a window; no adjective-driven metrics.
- Emoji only as occasional punctuation, never as a substitute for meaning.
- No engagement bait, no "подписывайтесь", no rhetorical questions to farm
  replies.
- Russian is the default language. English is used when the source material is
  English or the post is explicitly bilingual. No machine-translated awkwardness.

## 4. Formats

Formats are a flexible set, not daily rubrics. Any format may be skipped.

### F1 — Daily Summary

- **Purpose:** select the most interesting events of the day and connect them.
- **Cadence:** at most once per day; preferred window 19:00–22:00 local.
- **Trigger:** at least one event with significance ≥ threshold.
- **Length:** 550–1500 characters.
- **Structure:**
  1. One-line headline that states the point, not "дайджест".
  2. 1–2 sentences of context.
  3. Optional blocks, each 1–3 short lines:
     - Flow / UNFRAMED (selected items, not the whole feed);
     - Temple / Heart & Angel (sparks, stable identities, sessions);
     - Anton / projects (own publication or milestone);
  4. Pierrot's observation: 1–2 sentences of interpretation, clearly editorial.
  5. Signature.
- **Rules:** omit empty blocks; never dump all numbers; at most 3 links; do not
  repeat an item used in the previous 14 days.

### F2 — Project Update

- **Purpose:** a meaningful change in Flow, UNFRAMED, Temple, Journal, the site
  or the art engine.
- **Cadence:** event-driven; at most one per project per 48 hours.
- **Trigger:** a milestone, a release, a visible behaviour change, a documented
  failure and its fix.
- **Length:** 400–1200 characters.
- **Structure:** what changed → why it matters → link → signature.
- **Rule:** "we shipped something" is not enough; the post must say what a reader
  can now do or see.

### F3 — Flow Selection

- **Purpose:** editorial curation of 2–4 Flow items with a reason to read each.
- **Cadence:** at most once per day.
- **Trigger:** ≥ 2 eligible items not used in the last 14 days.
- **Structure:** one line per item: title + one sentence of why + link; closing
  line only if it adds something.
- **Rule:** this is a **selection**, not a mirror. Never post the full feed.
  Never auto-forward every Flow publication.

### F4 — Temple Report

- **Purpose:** a calm weekly view of the Temple and Heart & Angel.
- **Cadence:** at most once per week, preferred Sunday.
- **Trigger:** a reliable 7-day analytics window.
- **Length:** 600–1400 characters.
- **Content:** accepted sparks, ritual mix (Vigil / Cast / Absolution / Calm /
  Let It Go / Whisper), sessions or returning visitors if reliable, one new
  material or one observation.
- **Privacy:** counts only. No confessions, no Cast answers, no Absolution
  identity, no names even when the user opted in.
- **Rule:** if the window starts before `reliableSince`, print absolute values
  without a delta and say so in one short line.

### F5 — Personal Activity

- **Purpose:** Anton's own publication or finding, when it deserves its own post.
- **Cadence:** event-driven, at most once per day; default is to merge it into
  Daily Summary.
- **Trigger:** a new own Flow item (`note`/`photo`, or a `merkurov.love` source),
  a new Journal issue, or an explicitly recorded milestone.
- **Rule:** do not infer authorship from a database row alone. If ownership is
  ambiguous, do not publish.

### F6 — Pierrot's Note

- **Purpose:** Pierrot's own short essay or observation about the ecosystem.
- **Cadence:** at most 3 per week, never on consecutive days.
- **Trigger:** a real event or pattern in the data, not a generic theme.
- **Length:** 500–1500 characters.
- **Rule:** always review-first. Always signed. Never presents opinion as fact.
  No external news as a pretext.

### Format summary

| ID  | Format            | Max cadence   | Default mode    | Requires              |
| --- | ----------------- | ------------- | --------------- | --------------------- |
| F1  | Daily Summary     | 1/day         | review → auto   | ≥ 1 significant event |
| F2  | Project Update    | 1/project/48h | review          | real milestone        |
| F3  | Flow Selection    | 1/day         | review → auto   | ≥ 2 eligible items    |
| F4  | Temple Report     | 1/week        | review → auto   | reliable 7-day window |
| F5  | Personal Activity | 1/day         | review          | verified own item     |
| F6  | Pierrot's Note    | 3/week        | review (always) | real trigger          |

"review → auto" means: after an agreed soak period with owner approval on every
post, the format may run autonomously. It never skips the publication journal.

## 5. Daily Summary algorithm

Inputs are normalized events, not raw tables:

1. **Collect** events in the last 24 hours (or since the previous summary):
   - Flow publications (`FLOW-PUB-*`, `FLOW-OWN-EXTERNAL`);
   - Telegram delivery health (`FLOW-CROSSPOST-STATUS`);
   - Journal issue published;
   - Vigil sparks, rituals, sessions (`TPL-*`);
   - explicit owner milestone notes.
2. **Deduplicate:** drop events already used in this channel in the last 14 days;
   merge related events within a 6-hour window.
3. **Score** each candidate (section 6).
4. **Select** the top event as the headline and up to 3 secondary blocks. Drop
   blocks whose data is missing or unreliable.
5. **Write** with the writer model, using only the selected facts and their
   links.
6. **Verify** deterministically:
   - every number exists in the input payload;
   - every link resolves to an allowed host;
   - no forbidden content pattern;
   - length and formatting limits.
7. **Route:** review mode → owner DM with Approve / Edit / Skip; auto mode →
   publication journal + outbox.
8. **Record** the post, the source event ids, the fingerprint and the mode.

If step 3 produces nothing above the threshold, **do not post**. A skipped day is
a valid outcome and should be recorded as such.

## 6. Significance scoring

A transparent, deterministic pre-score, then a model judgement. Proposed:

| Signal                                              | Points |
| --------------------------------------------------- | ------ |
| Project milestone / release / visible change        | +30    |
| Never published before (new item, new issue)        | +20    |
| Connects two parts of the ecosystem                 | +15    |
| Has a verifiable number or a concrete artefact      | +15    |
| Anton's own activity                                | +15    |
| Editorial freshness (nothing similar in 7 days)     | +10    |
| Duplicate of a recent post                          | −40    |
| Unverified or ambiguous source                      | −30    |
| Purely promotional / no informational value         | −20    |
| Private or group-origin material without permission | −100   |

Publish only at **≥ 55**. A significant event may bypass the Daily Summary and
go out as its own post (F2/F5), but it still consumes the same rolling-24-hour
cap.

## 7. Frequency, intervals and silence

- **Target:** 1–3 automated posts per day. This is an orientation, not a quota.
- **Scope of the target:** the 1–3 range describes the channel as a whole. Manual
  posts by Anton are never limited, so the total can exceed 3 on a day when he
  posts actively. That is intentional; the target cannot be enforced as a hard
  total without restricting manual publishing.
- **Manual-day switch:** the owner can set `manual_day=true` (DB setting) to
  suppress automated posts for 24 hours while he runs the channel himself.
- **Hard cap:** 3 automated posts per rolling 24 hours, 14 per rolling 7 days.
  Rolling windows are stricter than a calendar day and avoid timezone edge
  cases.
- **Minimum interval:** 90 minutes between automated posts.
- **Quiet hours:** 00:30–08:00 `Europe/London` (owner timezone in `.env.example`),
  no automated posts. A truly significant event waits until morning.
- **Consecutive format limit:** no more than 2 in a row of the same format.
- **After a manual post:** if the owner marks a manual post as covering an event,
  that event is consumed. Automatic detection of manual posts is **not**
  available through the Bot API; this remains an owner action.
- **Silence is normal.** The journal records skipped days and the reason. A week
  with 4 posts is not a failure; a week with 14 filler posts is.

## 8. Repetition control

- **Source-event dedupe:** an event id may be used once per channel per 14 days.
- **Fingerprint dedupe:** normalized text hash; reject if cosine/Jaccard
  similarity to any of the last 20 posts exceeds a configured threshold.
- **Topic dedupe:** the same project may not be the headline two days in a row
  without a new fact.
- **Cross-channel rule:** a Flow item already posted to UNFRAMED may be selected
  for the main channel only with added context; a bare forward is not an
  editorial post.
- **No mirrored feeds:** the main channel must never become a copy of
  @unframed_am or @heartandangel.

## 9. Data sufficiency gates

| Format            | Gate                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| Daily Summary     | ≥ 1 event with score ≥ 55; at least one block with a verified source |
| Project Update    | a named change with a link or a concrete artefact                    |
| Flow Selection    | ≥ 2 eligible items, none used in 14 days                             |
| Temple Report     | analytics window ≥ 7 days and `reliableSince` covers the window      |
| Personal Activity | own item or Journal issue confirmed                                  |
| Pierrot's Note    | a real trigger event; otherwise skip                                 |

When a gate fails, omit the block or skip the format. Never fill with generic
text.

## 10. Illustrative samples

These are **examples of shape**, not real posts. Numbers are placeholders.

### F1 — Daily Summary (RU)

```text
Вечерний Пьеро

День ушёл в Храм: новая комната World и тихая неделя Vigil.

Flow
— «Дорога к храму»: эссе о том, зачем вообще строить цифровое святилище.
— Фото из мастерской: эскиз витража, который пока не вошёл в мир.

Храм
— 7 искр за сутки, 4 участника; Calm открывали чаще, чем Cast.
— Новый выпуск Journal собрал недельную хронику.

Наблюдение: Temple и Flow впервые за неделю говорят об одном и том же —
не о функциях, а о том, как выглядят ритуалы в интерфейсе.

— Пьеро
```

### F4 — Temple Report (RU)

```text
Пьеро · отчёт Храма

Неделя без всплесков, но с устойчивым ритмом.

Vigil: 31 искра, 18 устойчивых идентичностей, 6 вернулись более одного раза.
Ритуалы: Calm — 12 завершений, Let It Go — 5, Cast — 3, Absolution — 1.
Сессии: 84 за неделю; доля Telegram — 61%.

Одно наблюдение: люди приходят вечером, а не утром. Если это устойчиво,
стоит проверить, не влияет ли на это время публикаций в канале.

Методика: псевдонимные идентичности, не «люди»; период — 7 полных суток UTC.

— Пьеро
```

## 11. Forbidden content

Never publish:

- private DM content, even paraphrased;
- group messages or quotes without the author's explicit permission;
- confession, Cast answers, Absolution identity, Whispers;
- emails, order data, payment data, subscriber identifiers;
- security-sensitive details (tokens, admin ids, webhook URLs, internal paths);
- unannounced projects or dates the owner has not confirmed;
- external news presented as the channel's own findings;
- numbers without a source and window;
- "views", "reach", "audience" derived from publication counts.

## 12. Manual control

Anton keeps full control:

- manual publishing is independent and always available;
- automation can be paused without touching the bot's other functions;
- a draft can be approved, edited, skipped or delayed;
- an approved format can be demoted back to review-only;
- the publication journal records who approved what and when.

These controls are **designed** here and implemented only after approval (see
[05-implementation-plan.md](./05-implementation-plan.md)).

## 13. How to judge the editorial system

Measure the system, not vanity:

| Signal                     | Target / reading                                     |
| -------------------------- | ---------------------------------------------------- |
| Published vs skipped ratio | skipped is expected; 0 skips for weeks is suspicious |
| Owner edit rate on drafts  | decreasing over the soak period                      |
| Duplicate rejections       | tracked, not hidden                                  |
| Delivery failures          | 0 silent failures; retries visible                   |
| Posts per day              | within 0–3, no forced days                           |
| Subscriber growth          | only if a real source is added; otherwise unknown    |

No metric in this table may be replaced by a publication count.
