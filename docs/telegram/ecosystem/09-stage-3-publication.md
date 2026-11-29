# 09 — Stage 3 explicit publication

Status: **implemented in the repository; migration and production smoke are
owner-run.** Generation and approve still never publish. A public post requires
the separate `ed:publish:<draft-uuid>` callback from the server-verified owner.

## 1. Flow

1. `POST /api/telegram/ecosystem/editorial` composes and stores drafts exactly as
   before. It sends only the review message to the owner DM.
2. The owner presses `Одобрить`.
3. Approval clears any previous preview, computes the content hash of the exact
   body + media, renders the channel-ready Telegram HTML and sends it to the
   owner DM. The final preview carries one extra button:
   `📣 Опубликовать в канал`.
4. The preview hash and rendered parts are stored only after every preview part
   was confirmed with a positive Telegram message id.
5. The owner presses the publish button. The callback carries only the draft
   UUID. The handler compares `ctx.from.id` with the configured owner id, checks
   the private owner DM and loads the channel from the server registry.
6. Publication is rejected if the draft is not approved, if its current content
   hash differs from the stored preview hash, if the channel is outside the
   allowlist, or if a live publication attempt already exists.
7. A unique `draft_id` row is claimed before the send. The channel receives the
   stored preview parts and media, not a re-composition. Success is recorded only
   with Telegram's positive `message_id`; failure stores the error and leaves the
   draft unpublished.

## 2. Data

Migration: `migrations/2026-11-30_telegram_editorial_publication.sql`

Additive draft columns:

- `media` — optional channel-ready media list;
- `preview_hash` — content hash shown in the last confirmed preview;
- `preview_parts` — exact rendered Telegram HTML parts;
- `previewed_at`;
- `published_at` — set only after a confirmed send.

New table `telegram_editorial_publications`:

- `draft_id` primary key — the idempotency guard;
- `status` — `sending | sent | failed`;
- `content_hash`, `preview_hash`;
- server-resolved `channel_key`, `channel_target`;
- `telegram_chat_id`, `telegram_message_id`, `telegram_message_ids`;
- `attempts`, `requested_by`, `error`, timestamps.

A database check makes `status='sent'` impossible without a positive
`telegram_message_id` and `sent_at`. RLS is enabled; only `service_role` has
access. The paired rollback is in `migrations/rollback/`.

## 3. Channel allowlist

`resolveEditorialPublishTarget` accepts only the `main` registry key. The target
and token environment-variable **name** come from `telegram_channels` or the
existing server fallback. Callback data and HTTP bodies cannot supply a channel,
owner, chat or recipient.

## 4. Owner smoke test

Run only from the owner environment after applying the additive migration:

1. Open `/admin/pierrot/editorial` and compose one issue.
2. In the bot DM press `Одобрить`; confirm that a second message contains the
   exact final text and the `📣 Опубликовать в канал` button.
3. Press the publish button once. Verify the bot replies with a positive
   `message_id` and the channel contains exactly the previewed text.
4. Press the same button again. Verify the bot reports that the draft is already
   published and the channel does not receive a second message.
5. Approve another draft, press `Изменить`, save a new version and confirm that
   the old publish button no longer succeeds. A new approve and preview are
   required.
6. Inspect `telegram_editorial_publications` for `status='sent'`, the message id
   and the matching `content_hash`/`preview_hash`. Force one test failure (for
   example by temporarily revoking the bot's channel right) and verify the row is
   `failed` with a non-empty `error` and the draft has no `published_at`.
