# Facebook Page OAuth for Flow crosspost

Status: prepared and unit-tested, **not production-verified**. A real Meta
consent → redirect → callback → Page selection → Flow publish run still has to
be performed by the owner with production credentials.

## Single implementation

The only Facebook connection implementation is
`/api/admin/analytics/facebook/*`:

| Route            | Method | Purpose                                         |
| ---------------- | ------ | ----------------------------------------------- |
| `.../authorize`  | GET    | Owner-only start of Meta Login                  |
| `.../callback`   | GET    | Validate state, exchange code, discover Pages   |
| `.../select`     | POST   | Save one selected Page after multi-Page consent |
| `.../status`     | GET    | Secret-free connection diagnostics              |
| `.../disconnect` | POST   | Delete the sealed Page token                    |

There is no `/api/meta/facebook` route and no second connection table. The
legacy `META_FACEBOOK_PAGE_ID` / `META_FACEBOOK_PAGE_ACCESS_TOKEN` pair remains
only as a fallback for deployments that have not completed OAuth.

## Production environment

Server-side only; never expose these as `NEXT_PUBLIC_*` values.

| Variable                          | Required                         | Notes                                                                                    |
| --------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------- |
| `META_FACEBOOK_APP_ID`            | yes                              | Meta App ID                                                                              |
| `META_FACEBOOK_APP_SECRET`        | yes                              | Signs OAuth state; never logged or sent to the browser                                   |
| `META_FACEBOOK_REDIRECT_URI`      | optional                         | Defaults to `<NEXT_PUBLIC_SITE_URL>/api/admin/analytics/facebook/callback`               |
| `META_GRAPH_API_VERSION`          | optional                         | Defaults to `v26.0`                                                                      |
| `ANALYTICS_TOKEN_ENCRYPTION_KEY`  | strongly recommended             | AES-256-GCM key for the saved Page token; otherwise derived from the service-role secret |
| `NEXT_PUBLIC_SITE_URL`            | yes when redirect URI is not set | Base URL used to build the callback                                                      |
| `SUPABASE_SERVICE_ROLE_KEY`       | yes                              | Server-only persistence in `analytics_connections`                                       |
| `META_FACEBOOK_CROSSPOST_ENABLED` | optional                         | Defaults to enabled; set `false` to stop Facebook attempts                               |

## Meta App settings (manual, owner)

1. Meta Developer Console → App → Facebook Login → Settings → **Valid OAuth
   Redirect URIs**: add the exact callback URL shown by
   `/api/admin/analytics/facebook/status`.
2. App mode: **Live** for real Facebook accounts. While the app is in
   Development, the owner account must be in Testers/Developers.
3. Permissions requested: `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`. `business_management` is deliberately not requested.
   Accounts outside Testers/Developers may require Advanced Access / App
   Review.
4. The Facebook account must have a Page role that allows content creation
   (`CREATE_CONTENT`, `MANAGE`, or the equivalent profile-plus task).

The app never creates a Meta App, changes its mode, or grants permissions.

## Migration

`migrations/2026-12-19_facebook_page_connection.sql` extends
`analytics_connections_provider_check` with `facebook` while preserving
`google_analytics`, `search_console`, `umami`, `bluesky`, and `youtube`.

- The filename is `2026-12-19` because `2026-12-18` is already allocated to
  `2026-12-18_pierrot_dev_queue_fifo_alignment.sql`; reusing that date would
  reuse the same 14-digit migration version.
- Apply it manually through the normal reviewed migration workflow. It is not
  applied automatically and no production SQL is run by this repository.
- `migrations/rollback/2026-12-19_facebook_page_connection_rollback.sql`
  restores the previous provider list after the Facebook row is removed.
  Existing Facebook rows are not deleted by the rollback automatically.

## Verification checklist

Automated (already covered by focused tests):

- signed, expiring OAuth state bound to the admin user and callback URI;
- code exchange and long-lived token exchange with secrets only in the POST body;
- required Page-scope check before saving;
- single-Page auto-save and multi-Page sealed selection cookie;
- AES-256-GCM token persistence with no token in metadata/UI/logs;
- `needs_reauthorization` on a revoked token, while transient errors do not
  overwrite a healthy connection;
- Flow uses the saved Page credential and falls back to the environment pair.

Manual production E2E (must still be done):

1. Open `/admin/pierrot/analytics`, click **Подключить Facebook**.
2. Complete Meta consent and confirm the redirect returns to the analytics page.
3. Select the Page (if more than one is returned).
4. Open `/api/admin/analytics/facebook/status` and confirm `connected: true`,
   the expected Page, and a valid token check.
5. Publish a Flow item with Facebook enabled and confirm the post on the Page.
6. Revoke the token in Meta, run the status check, and confirm
   `needs_reauthorization`.

## Security invariants

- App secret, authorization code, user token, and Page token are never placed
  in a URL, client prop, audit event, or log.
- The pending selection is sealed and stored only in an HttpOnly cookie.
- The Page token is stored only in the existing `token_ciphertext` /
  `token_iv` / `token_tag` / `token_key_version` columns.
- RLS remains enabled and only `service_role` has table access.
