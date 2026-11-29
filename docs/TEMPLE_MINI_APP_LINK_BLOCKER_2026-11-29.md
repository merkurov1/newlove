# Temple Mini App link — blocker report (2026-11-29)

Task: `bfb51c8d-a73b-4d80-a41a-3bcd36fc91ac`, attempt 1  
Repository: `merkurov1/newlove`  
Base ref: `main`  
Status: **blocked before the acceptance criterion**

## 1. What is actually published

The public channel preview `https://t.me/s/heartandangel` was read without a
bot token or any production credential.

Messages published **after** PR #224 merged (`6969982b41e566bcb3ccd735b7a7407f412405ee`,
2026-11-29 13:58 UTC):

| Message              | Published (UTC)      | Exact link                                            |
| -------------------- | -------------------- | ----------------------------------------------------- |
| `heartandangel/4348` | 2026-11-29T14:51:30Z | `https://t.me/Love_Temple_bot/temple?startapp=temple` |
| `heartandangel/4349` | 2026-11-29T15:35:13Z | `https://t.me/Love_Temple_bot/temple?startapp=temple` |

Both previews render:

```html
<a href="https://t.me/Love_Temple_bot/temple?startapp=temple" target="_blank" rel="noopener"
  >Открыть храм</a
>
```

The anchor text is the human label `Открыть храм`, not the URL. With
`parse_mode: 'HTML'` this is the `text_link` form. The public preview does not
expose the Bot API entity enum, and the entity cannot be read back without a
bot token, so the exact `MessageEntity` type is **inferred from the rendered
anchor**, not independently read from `getUpdates`.

There is no old `?profile` or bare-bot link in `/4348` or `/4349`. The
publisher is producing the intended URL; the URL string is not the failure.

## 2. PR #224 could not change production behaviour

`git show --stat e0dd8b90` shows that PR #224 changed only:

- `docs/VIGIL_DAILY_RITUAL.md`
- `docs/pierrot-dev-notifications.md`
- `lib/vigil/__tests__/channelDelivery.integration.test.ts`

No production module, BotFather setting, deployment or client behaviour was
changed. The direct-link builder had already shipped earlier (source commit
`07f41634`). PR #224 added a string/payload test and a documentation claim; it
did not and could not fix the mobile launch.

## 3. The previous “Open App proves the short name” evidence is invalid

The public `t.me` landing page is generated for **any** path and does not
validate the BotFather short name. It constructs a `tg://resolve` URL from the
path segment:

| URL checked                                                 | Public landing result                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `https://t.me/Love_Temple_bot/temple?startapp=temple`       | `Open App`, `tg://resolve?domain=Love_Temple_bot&appname=temple&startapp=temple`       |
| `https://t.me/Love_Temple_bot/definitelynotreal?startapp=x` | `Open App`, `tg://resolve?domain=Love_Temple_bot&appname=definitelynotreal&startapp=x` |
| `https://t.me/PierrotAi_bot/definitelynotreal`              | `Open App`, `tg://resolve?domain=PierrotAi_bot&appname=definitelynotreal`              |
| `https://t.me/BotFather?startapp=x`                         | `Open App`                                                                             |
| `https://t.me/BotFather`                                    | `Start Bot`                                                                            |

A deliberately non-existent short name (`definitelynotreal`) produces the same
`Open App` page as `temple`. A `?startapp=` query also produces `Open App` even
for a bot with no Mini App. Therefore the previous documentation statement
(“Open App proves Telegram recognises the BotFather short name `temple`”) is
false. It must not be used as evidence again.

## 4. Direct link vs Main Mini App

The intended type is a **Direct Mini App link**:

```text
https://t.me/<bot_username>/<short_name>?startapp=<param>
```

Telegram documents this form at
<https://core.telegram.org/bots/webapps#direct-link-mini-apps>. It is different
from the **Main Mini App** form:

```text
https://t.me/<bot_username>?startapp=<param>
```

The code in `lib/vigil/channelPost.ts` uses the direct form with:

- bot username: `Love_Temple_bot` (also recorded as `love_temple_bot` in
  `docs/telegram-operations.md`);
- app short name: `temple` (hard-coded default in the same module);
- route parameter: `temple`, resolved by
  `lib/telegram/miniAppRoutes.ts` to `/temple`.

The route resolution itself is covered and correct. The unresolved question is
whether the BotFather app short name actually is `temple`, whether it belongs
to `Love_Temple_bot`, whether it is enabled, and what URL it launches.

## 5. Blocker: BotFather and a real Telegram client are not available

This environment has no access to:

- the owner’s BotFather session for `@Love_Temple_bot`;
- a signed-in Telegram iOS or Android client;
- a bot token (reading or using production tokens is forbidden by the task);
- the CI artifact archive (GitHub requires authentication:
  artifact `15314785191`, `401` without a token).

Because a bot’s app short name cannot be read through the Bot API, and because
the public landing page does not validate it, the real cause cannot be proven
from this environment. The two possible causes remain:

1. `temple` is not the registered/active BotFather short name (or belongs to a
   different app), so the mobile client falls back to the bot chat/profile.
2. `temple` is correct, but the app is disabled or its launch is rejected by
   the client, again falling back to the bot chat.

Both are outside source control. Changing the link type to the Main Mini App
URL without BotFather confirmation would be a guess and is explicitly out of
scope.

## 6. Owner actions required

1. In BotFather: `/mybots` → `@Love_Temple_bot` → **Bot Settings** →
   **Configure Mini App**. Record whether the Mini App is enabled and the exact
   short name (case-sensitive), target URL and icon/preview state.
2. If the short name differs from `temple`, either rename it to `temple` in
   BotFather (if allowed) or change `DEFAULT_TEMPLE_APP_SHORT_NAME` in
   `lib/vigil/channelPost.ts` to the exact value in the same change as a new
   deployment.
3. If only the Main Mini App is configured and no direct-link app exists,
   confirm that in BotFather before switching the publisher to
   `https://t.me/Love_Temple_bot?startapp=temple`. Do not switch type by guess.
4. After the configuration/deployment, publish a **new** channel message and
   tap `Открыть храм` on a real phone. Record: device, OS/Telegram version,
   exact href, start_param, final screen. The acceptance criterion is the
   Temple screen at `/temple`, with no intermediate bot profile/chat.
5. Do not edit historical messages `/4347`–`/4349`; verify the new post.

## 7. CI failure in run 46270213124 (job 141370625634)

This failure is **unrelated to the Temple link**. The browser job failed with
10 tests and 139 passed. The GitHub annotations give the exact failures:

- `flow-link-cards.spec.ts` (2)
- `flow-telegram-reader.spec.ts` (7)
- `flow-telegram-launch.spec.ts` (1)

The common assertion is that fixture content such as `A note from Telegram`,
`Two rooms, one light` or `Loading Flow` is missing.

Root cause: the tests mock `**/api/flow/items*`, but the Flow index is now
server-rendered by `app/flow/page.tsx` through `loadFlowItemsPage()` (commit
`b615596e`). In the Playwright Supabase stub that server loader returns
non-empty items. `FlowFeedClient` therefore starts with
`initialItems.length > 0`, never calls `/api/flow/items`, and the client-side
route mocks are dead. The page shows the stub’s real items
(`Heart & Angel`, `The Sanctuary — Digital Temple`, …) instead of the test
fixtures.

Reproduced locally with `pnpm exec playwright test tests/flow-link-cards.spec.ts`
(`2 failed`). The trace contains **zero** requests to `/api/flow/items`, and the
failure screenshot shows the stub items. The CI trace/screenshot archive itself
could not be downloaded without GitHub authentication (`401`), so the local
reproduction is the evidence for the execution path.

This is a test-harness regression in the Flow browser suite, not a Temple link
defect. It should be fixed separately, for example by mocking the server loader
or by forcing the test app to render an empty initial feed before the route
mock is applied.

## 8. What can be claimed

- The publisher emits the intended direct-link URL and a `text_link`-shaped
  anchor.
- The `startapp=temple` allowlist resolves to `/temple`.
- The public `t.me` page cannot prove the short name or mobile launch.
- The exact BotFather configuration and the real mobile tap remain
  **unverified**.
- The task is **not complete** until the owner supplies that evidence.
