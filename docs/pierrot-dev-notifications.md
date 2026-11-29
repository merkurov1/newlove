# Pierrot dev completion notifications

## Full delivery path

1. The GitHub Actions/Codespace worker calls
   `POST /api/internal/pierrot/dev/worker` with action `complete`.
2. `app/api/internal/pierrot/dev/worker/route.ts` calls
   `completeAttempt(workerId, attemptId, result)`.
3. `lib/pierrot/dev/workbench/execution.ts` writes the attempt as `completed`,
   moves the task to `review`, ensures the pull request and then calls
   `notifyTaskCompleted`. The notification is attempted even if PR
   reconciliation throws; the PR error is rethrown after the notification so
   the worker still sees it.
4. `lib/pierrot/dev/workbench/notifications.ts` resolves the owner from
   `PIERROT_OWNER_TELEGRAM_ID`, then `MY_TELEGRAM_ID`, then the first entry in
   `TELEGRAM_ALLOWED_USER_IDS`.
5. The helper atomically claims a key in `pierrot_dev_settings`, sends through
   `PIERROT_BOT_TOKEN` to Telegram `sendMessage`, then marks the claim `sent`.
6. `lib/telegram.ts` calls `https://api.telegram.org/bot<token>/sendMessage`.
   No token, chat id or initData is logged or returned to the client.

### Claim key length

`pierrot_dev_settings.key` is
`TEXT PRIMARY KEY CHECK (length(btrim(key)) BETWEEN 1 AND 80)`. The raw
completion event key `task-completed:<task-uuid>:<attempt-uuid>` is 88 chars,
so the naive `notified:<event-key>` claim was 97 chars and the insert was
rejected by the database. Claim-before-send then returned `false` without ever
calling Telegram. `devNotificationClaimKey` keeps the readable
`notified:<event-key>` form when it fits and otherwise uses
`notified:<sha256>` (73 chars), which is deterministic and inside the limit.

There is no database trigger for dev completion notifications. The terminal
attempt/task write happens in the application, and the notification is emitted
by that same application path. The Vigil channel notification is the separate
path that uses the database counter and `vigil_channel_outbox`.

## Concrete regression

The production regression is application-level; there is no database trigger,
webhook routing change or Telegram token failure in this path. A second bug in
the in-progress repair had to be fixed at the same time, otherwise deploying it
would have kept notifications broken.

1. **Production regression:** `completeAttempt` only called `notifyDevOwner`
   when `completedTask.priority >= 10`. The task table created by
   `2026-11-22_pierrot_dev_workbench.sql` defaults `priority` to `0`, and normal
   task creation does not override it. Every ordinary completed task therefore
   skipped the notification, while high-priority tasks still sent one.
2. **Repair-path bug:** the claim-before-send key was longer than the
   80-character `pierrot_dev_settings.key` constraint (97 chars for a normal
   task). Once the priority gate was removed, the claim insert would fail on
   every completion and the send would be skipped. This is why simply deleting
   the priority check was not enough.

The repair:

- notifies for every completed attempt, independent of priority;
- keeps the stable `task-completed:<task>:<attempt>` event key for
  idempotency, but hashes it for the settings-table claim when it exceeds 80
  chars;
- claims the event before sending so concurrent or repeated completion
  deliveries cannot send twice;
- releases the claim after a failed send so a real retry can still deliver;
- recovers a claim left by a crashed sender after five minutes;
- attempts the notification even when PR reconciliation fails, then rethrows
  the PR error;
- also repairs the idempotent re-delivery path, which previously returned
  before notifying if a crash happened after the attempt write.

The worker/API path was inspected end to end: GitHub Actions calls the worker
`complete` action, the route calls `completeAttempt`, the attempt/task rows are
written before the notification, and `sendTelegramMessage` posts to Telegram
with `PIERROT_BOT_TOKEN`. The repository does not contain production Telegram
delivery logs, so the remaining proof is the owner-interactive check below.

## Owner verification (interactive, production)

These checks require the owner's production environment and are not executed by
the repository runner. Do not print secret values.

1. Confirm presence without printing values:

   ```sh
   test -n "$PIERROT_BOT_TOKEN" && echo "bot token present"
   test -n "$PIERROT_OWNER_TELEGRAM_ID" && echo "owner id present"
   ```

2. Queue a normal-priority dev task and let it complete. The owner should
   receive exactly one message titled `Pierrot Dev · task completed`.

3. In `pierrot_dev_settings`, confirm exactly one row for the completion. Its
   key is `notified:task-completed:<task-id>:<attempt-id>` when that is at most
   80 chars, otherwise `notified:<sha256>`; its value has `"status": "sent"`
   and its key length is at most 80.

4. Re-deliver the same worker completion (safe retry) and confirm no second
   Telegram message and no second successful send. The claim remains `sent`.

5. For the Vigil path, claim one heart and confirm the channel post contains:

   ```
   Зажгли ещё одно сердечко. ❤️
   Всего сейчас — <authoritative total>
   ```

   The `Открыть храм` link must be
   `https://t.me/Love_Temple_bot/temple?startapp=temple` and must open `/temple`
   inside the Telegram Mini App, not the bot chat. Do **not** use the public
   `t.me` page or its **Open App** button as proof: the page renders the same
   action for a bogus short name such as `definitelynotreal`. Only a real tap in
   a signed-in Telegram client, plus the BotFather short-name check, counts. See
   `docs/TEMPLE_MINI_APP_LINK_BLOCKER_2026-11-29.md`.

## Production observation (public channel, no secrets)

The public preview `https://t.me/s/heartandangel` was checked again on
2026-11-29 without a bot token. The fixed publisher is now live: message
`heartandangel/4347` (2026-11-29T07:05:55Z) contains

```
Зажгли ещё одно сердечко. ❤️
Всего сейчас — 70

<a href="https://t.me/Love_Temple_bot/temple?startapp=temple">Открыть храм</a>
```

Messages `/4348` (2026-11-29T14:51:30Z) and `/4349` (2026-11-29T15:35:13Z) were
published after PR #224 merged and contain the same link. Earlier heart posts
from 2026-11-26 through 2026-11-28 (for example `/4331`, `/4334`–`/4346`) still
show the historical copy without the total and the old
`https://t.me/Love_Temple_bot?profile` (or bare bot) link. Those are
already-published messages, not the current publisher; the corrected copy and
link first appear in `/4347`.

The public preview renders the human label as an anchor, i.e. the `text_link`
shape. The public landing page
`https://t.me/Love_Temple_bot/temple?startapp=temple` resolves to
`tg://resolve?domain=Love_Temple_bot&appname=temple&startapp=temple`, but the
same page also resolves a deliberately bogus `definitelynotreal` segment. It
therefore does not prove that the BotFather short name `temple` exists. The
runner cannot perform the final tap on a phone; that owner-interactive check
remains in the section below and is currently a blocker.

The dev-completion path is a private owner DM, so there is no public equivalent
to inspect. Repository logs and artifacts do not contain production Telegram
delivery records. The absence of a production E2E run for that path is
documented as an owner-interactive blocker, not as proof that delivery
succeeded.

## Exact owner check after deploy

1. Let one normal-priority task complete. Confirm exactly one DM titled
   `Pierrot Dev · task completed`.
2. Re-send the same completion payload. Confirm no second DM.
3. Claim one heart. Confirm the new channel post shows both the exact copy and
   a total equal to the current authoritative count, and that `Открыть храм`
   opens the named Temple Mini App on a real phone. Record the device, Telegram
   version, exact href, `start_param` and final screen. Do not use the public
   **Open App** page as a substitute for the tap. If this fails, confirm the
   exact app short name and enabled state in BotFather before changing code.
