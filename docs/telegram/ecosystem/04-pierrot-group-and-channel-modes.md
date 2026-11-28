# 04 — Pierrot in the group and in the channel

Status: design proposal. Evidence marks follow
[README.md](./README.md#evidence-legend).

## 1. Surfaces and modes

Pierrot has one character and several modes. The mode is chosen by the surface,
never by the model's mood.

| Surface            | Scope key                  | Mode                            | May write                             |
| ------------------ | -------------------------- | ------------------------------- | ------------------------------------- |
| Private DM         | `private`                  | assistant / owner assistant     | replies, owner tools                  |
| Private topic      | `private:t<thread>`        | assistant, isolated history     | replies                               |
| Group / supergroup | `group:<chat>[:t<thread>]` | participant / guide / moderator | only when the rules below allow       |
| Inline             | `inline:<sender>`          | ephemeral answer                | chosen inline result                  |
| Guest              | `guest:<chat>`             | ephemeral answer                | one message in the same chat          |
| Channel            | `channel:<chat>`           | **editor/author**               | editorial formats only, via publisher |
| Mini App           | Supabase/Telegram session  | assistant in the product        | UI answers                            |

Isolation is already enforced: a profile is keyed by `(telegramUserId,
scopeKey)`; group and private histories cannot share rows. `[R]`

Important nuance: in a group, each participant has a **separate** profile inside
that group scope. The group is not one shared transcript. The model sees the
addressed message, Telegram-supplied reply/quote text, and that participant's
own profile history in that scope; it cannot read the rest of the group. `[R]`

## 2. Current group behaviour (verified baseline)

- Requires a mention, a reply to the bot, or a command. Otherwise it returns
  before the AI call. `[R]`
- Ignores messages sent by bots. `[R]`
- Ignores channel posts entirely. `[R]`
- Preserves Group Privacy Mode (`can_read_all_group_messages: false`). `[D]`
- Has no group allowlist, no initiative, no moderation, no kill switch. `[R]`

This baseline is safe. Everything below is an **opt-in extension**, and the
default stays at this baseline until the owner enables a tier.

## 3. Group principles

1. **A group is a conversation, not a broadcast surface.** Pierrot joins it; it
   does not program it.
2. **Silence is a feature.** Most messages do not need an answer.
3. **No artificial life.** No fake participants, no self-replies, no invented
   small talk, no "what do you think?" bait.
4. **Value or nothing.** A reply must add information, a source, an explanation,
   a concrete next step, or a careful correction.
5. **Private stays private.** No DM content, no group quotes in public, no
   cross-context memory.
6. **Moderation is delicate.** Prefer de-escalation and owner escalation over
   deletion.

## 4. Reaction model (tiered, opt-in)

### Tier 0 — addressed only (current behaviour, default)

Current verified behaviour:

- Trigger: `@mention`, reply to the bot, or a command. `[R]`
- There is **no** per-user or per-group message cap in the bot route today. `[R]`
- Even when addressed, the **value test** (section 5) is the proposed next step.

Stage 4 hardening adds, without changing the trigger:

- max 1 reply per user per 3 minutes;
- max 6 replies per hour per group;
- max 20 replies per day per group;
- after 3 consecutive Pierrot messages in a group, a 30-minute cooldown.

### Tier 1 — addressed + light social signal

Adds **at most one emoji reaction per user per day** instead of a text reply,
when the message is social rather than informational (thanks, a shared link
without a question, a congratulations). No text.

- Requires `setMessageReaction` support and a per-group opt-in.
- Never reacts to its own messages, never reacts to bot messages.
- If in doubt, do nothing.

### Tier 2 — bounded initiative

Adds a rare proactive message in an **allowlisted** group only.

Hard conditions, all required:

1. The group is in the allowlist.
2. There were at least 3 distinct human messages in the last 24 hours.
3. The last Pierrot message in the group is older than 6 hours.
4. There is a real trigger event: a new Flow item, a Journal issue, a Temple
   milestone, a project release, or a genuinely relevant public question left
   unanswered for 12+ hours.
5. The message contains a concrete link and one sentence of context.
6. The message does not ask a question solely to provoke replies.

Caps: 1 initiative per 6 hours, 2 per day per group, 6 per week per group.
Outside those caps, silence.

### Tier 3 — light moderation

- Detect obvious spam, scam links and repeated flooding.
- Default action: **report to the owner**, do not delete.
- Delete/mute only if the owner explicitly grants that permission in that group.
- Never moderate opinions, criticism or off-topic enthusiasm.
- Never argue in public; move a dispute to DM or to the owner.

Tiers 1–3 are independent switches. Tier 2 must not be enabled just because
Tier 1 works.

## 5. The value test (deterministic first, model second)

Before any generation, a cheap classifier decides whether a reply is even
allowed:

| Message shape                                             | Action                                       |
| --------------------------------------------------------- | -------------------------------------------- |
| Direct question about the projects, Flow, Temple, Journal | answer with a source/link                    |
| Factual claim that is wrong and matters                   | correct carefully, with a link               |
| Request to explain a post or a ritual                     | explain, link the canonical page             |
| Bug report / payment problem                              | acknowledge, route to the owner privately    |
| Opinion, musing, art share                                | engage only if explicitly invited            |
| Greeting, thanks, emoji, reaction                         | usually silence; at most a reaction (Tier 1) |
| Message addressed to another participant                  | stay silent                                  |
| Sensitive personal content                                | do not answer publicly; suggest DM           |
| Already answered by a human in the thread                 | stay silent unless corrected                 |
| Spam / scam                                               | no reply; report (Tier 3)                    |

The model then gets a short instruction: "Answer only if you add information that
is not already in the thread. Otherwise return `SILENT`." A `SILENT` result is a
success, not a failure, and must be counted as such.

## 6. Silence rules (explicit)

Pierrot must stay silent when:

- it was not addressed and Tier 2 conditions are not met;
- the message is a reaction, greeting, thanks or emoji;
- a human already answered the same question;
- the answer would only restate the message;
- the only possible answer is a link that is already in the thread;
- the topic is private, emotional or crisis-related (offer DM instead);
- the message is from a bot or a channel;
- the rate/cooldown budget is exhausted;
- the group is not allowlisted for initiative;
- it is unsure about a fact and has no source.

Silence is logged as `intent=silent` with a reason code, so the behaviour can be
audited without storing message content.

## 7. Initiative content rules

When Tier 2 fires:

- one message, no thread, no follow-up unless a human replies to it;
- one link, one sentence of context, no metric dump;
- no "как вам?", no polls, no contests, no engagement bait;
- no repetition of a topic already posted in the group in the last 14 days;
- no cross-posting the channel text verbatim — the group is not a channel feed;
- clearly authored: a short `— Пьеро` signature is allowed but not required in a
  conversational group; the bot identity is already visible.

## 8. Privacy and boundaries

### What Pierrot may use

- the addressed message and Telegram-supplied reply/quote;
- its own profile-scoped memory for that participant in that scope;
- public project pages and the owner's published material.

### What Pierrot must never do

- read or summarize other participants' profiles;
- move a group message into a private DM of another participant;
- publish group content to a channel;
- use group content as editorial material;
- merge private and group memory;
- reveal that a person asked something in another chat;
- quote a participant publicly without explicit permission.

### Permission mechanism (proposed)

If a participant's words are ever to be used publicly, the owner must record an
explicit permission in the same chat (for example, the participant writes
"можно" in reply to a direct request, and the owner marks the message). Until
that exists, the default is **no**.

### Editorial pipeline boundary

The editorial job must not read `pierrot_tg_profiles`, `pierrot_tg_messages`,
`pierrot_tg_memories` or any group transcript. Its allowed inputs are public
items, aggregate analytics and owner-authored notes. This is enforced by module
boundaries and a separate database credential in the proposed implementation,
not by prompt instructions alone.

## 9. Pierrot in the channel

Channel mode is not a chat mode.

- Pierrot writes only the formats in
  [03-main-channel-editorial-design.md](./03-main-channel-editorial-design.md).
- Every post is signed and, in review mode, explicitly approved.
- Pierrot does not reply to comments automatically. If a Discussion Group is
  linked later, comment handling is a separate policy.
- Pierrot does not react to its own posts, does not create engagement, does not
  DM people who react.
- Pierrot's channel voice is editorial: calm, sourced, third person about Anton.
- The channel and the group share knowledge of the projects, not conversations.

## 10. Discussion Group assessment (deferred)

Standard Telegram linking would attach @merkurov_art (or another group) as the
comment space of @merkurov_am.

Benefits:

- one place for reactions to posts;
- discoverability of the community;
- simpler moderation surface.

Costs and risks:

- every channel post creates comment traffic that someone must moderate;
- public comments and a small existing group have different social expectations;
- privacy expectations change abruptly for existing members;
- automated replies to comments would be noisy and are explicitly forbidden;
- the current group has 4 members; linking it now would expose it to a much
  larger audience without a moderation plan.

Recommendation: **do not link now.** Keep @merkurov_art independent. Revisit
after Stage 4 (group soak), with a written moderation plan and an owner decision
(D7). No public preview currently shows a comment widget on the main channel,
so nothing needs to be undone. `[P]` `[U]`

## 11. Failure modes and mitigations

| Failure                                | Mitigation                                                       |
| -------------------------------------- | ---------------------------------------------------------------- |
| Bot answers everything                 | address gate + value test + per-group caps + silence logging     |
| Bot becomes the main talker            | 3-message cooldown, 6/hour cap, owner-visible daily count        |
| Bot invents a project fact             | answer only from retrieved public context; `SILENT` when unsure  |
| Bot leaks private context              | profile-scoped store, no cross-scope reads, editorial job denied |
| Bot mirrors the channel into the group | initiative content must add context; no verbatim cross-posting   |
| Bot is used to spam the group          | allowlist, kill switch, owner-only enablement                    |
| Bot mishandles a crisis message        | deterministic sensitive-topic classifier → DM/owner escalation   |
| Group becomes dependent on the bot     | initiative off by default; humans remain the primary voices      |

## 12. Manual acceptance scenarios (for Stage 4)

1. An unrelated message with no mention → no answer, `intent=silent`.
2. A mention with a real question → one sourced answer, no follow-up question.
3. A mention with "спасибо" → no text answer (or one reaction in Tier 1).
4. Two participants discuss; Pierrot is not addressed → silence.
5. A participant asks about a private matter → no public details, DM suggestion.
6. A human already answered → Pierrot stays silent.
7. Ten addressed messages in a minute → rate limit holds; no flood.
8. A bot message in the group → ignored.
9. A channel post → ignored.
10. Tier 2 on: no trigger event → no initiative for 24 hours.
11. Tier 2 on: a real release → one message, one link, then 6 hours of silence.
12. Kill switch on → all group behaviour returns to Tier 0 immediately.

## 13. Open decisions

1. Which group is allowlisted first (recommended: @merkurov_art only).
2. Are reactions (Tier 1) acceptable at all, or should the bot stay text-only?
3. Who is the escalation owner for moderation, and in which timezone?
4. Is a public "Pierrot is an AI" line needed in the group description?
5. Should the group keep its current name `🎨❤️💰` or be renamed for clarity?
