# Pierrot dev completion notifications

## Full delivery path

1. The GitHub Actions/Codespace worker calls
   `POST /api/internal/pierrot/dev/worker` with action `complete`.
2. `app/api/internal/pierrot/dev/worker/route.ts` calls
   `completeAttempt(workerId, attemptId, result)`.
3. `lib/pierrot/dev/workbench/execution.ts` writes the attempt as `completed`,
   moves the task to `review`, ensures the pull request and then calls
   `notifyTaskCompleted`.
4. `lib/pierrot/dev/workbench/notifications.ts` resolves the owner from
   `PIERROT_OWNER_TELEGRAM_ID`, then `MY_TELEGRAM_ID`, then the first entry in
   `TELEGRAM_ALLOWED_USER_IDS`.
5. The helper atomically claims `notified:task-completed:<task>:<attempt>` in
   `pierrot_dev_settings`, sends through `PIERROT_BOT_TOKEN` to Telegram
   `sendMessage`, then marks the claim `sent`.
6. `lib/telegram.ts` calls `https://api.telegram.org/bot<token>/sendMessage`.
   No token, chat id or initData is logged or returned to the client.

There is no database trigger for dev completion notifications. The terminal
attempt/task write happens in the application, and the notification is emitted
by that same application path. The Vigil channel notification is the separate
path that uses the database counter and `vigil_channel_outbox`.

## Concrete regression

`completeAttempt` only called `notifyDevOwner` when
`completedTask.priority >= 10`. The task table created by
`2026-11-22_pierrot_dev_workbench.sql` defaults `priority` to `0`, and normal
task creation does not override it. Every ordinary completed task therefore
skipped the notification, while high-priority tasks still sent one. This was a
completion-path bug, not a Telegram token failure.

The repair:

- notifies for every completed attempt, independent of priority;
- keeps the stable `task-completed:<task>:<attempt>` event key;
- claims the event before sending so concurrent or repeated completion
  deliveries cannot send twice;
- releases the claim after a failed send so a real retry can still deliver;
- recovers a claim left by a crashed sender after five minutes;
- also repairs the idempotent re-delivery path, which previously returned
  before notifying if a crash happened after the attempt write.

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

3. In `pierrot_dev_settings`, confirm one row whose key is
   `notified:task-completed:<task-id>:<attempt-id>` and whose value has
   `"status": "sent"`.

4. Re-deliver the same worker completion (safe retry) and confirm no second
   Telegram message and no second successful send. The claim remains `sent`.

5. For the Vigil path, claim one heart and confirm the channel post contains:

   ```
   Зажгли ещё одно сердечко. ❤️
   Всего сейчас — <authoritative total>
   ```

   The `Открыть храм` link must be
   `https://t.me/Love_Temple_bot?startapp=temple` and must open `/temple` inside
   the Telegram Mini App, not the bot chat.

Repository logs and artifacts do not contain production Telegram delivery
records. The absence of a production E2E run is documented as an
owner-interactive blocker, not as proof that delivery succeeded.
