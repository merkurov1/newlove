# Absolution private certificates

Absolution keeps two independent records:

1. **Public Chronicle signal** — one anonymous `ABSOLUTION` row in
   `temple_log`. It contains only `Completed the Absolution ritual.`, the
   author `Anonymous` and `user_id = null`. It never contains the pilgrim's
   name, the selected burden, the certificate ticket, a private record id or an
   identity.
2. **Private certificate** — a row in `temple_absolution_records` owned by the
   server-derived identity namespace (`tg:<telegram id>` or
   `sb:<supabase uuid>`). It is readable only through the verified server route
   for that same identity.

The public trace and the private record are written independently. A failed
private write never suppresses the public trace, and a failed public write never
prevents the private certificate from being created or downloaded locally.

## API

Both endpoints resolve identity with `resolveTempleIdentity`. They accept a
signed `temple_session` cookie/bearer token or a verified Supabase access token.
Body-supplied user ids, Telegram ids, identity keys, names-as-proof and ticket
ids are never authorization.

### `POST /api/absolution/records`

```json
{
  "completionKey": "client-generated-16-to-128-char-key",
  "burdenKey": "doomscroll",
  "displayName": "Name on the certificate",
  "schemaVersion": 1
}
```

- Content type must be JSON and the body is limited to 4 KiB.
- Unknown fields are rejected. There is no free-text confession field.
- `burdenKey` must be one of the existing seven allowlisted keys.
- `displayName` is a certificate snapshot, 1–120 printable characters.
- Timestamp and ticket number are server generated.
- The client completion key is unique per identity, so repeated taps, request
  retries, a timeout after commit and a Mini App reopen return the same row.
- The response contains only the private certificate fields; it never contains
  `identity_key` or `supabase_user_id`.

### `GET /api/absolution/records`

- No query: the current identity's private certificates, newest first (max 50).
- `?completionKey=<key>`: recover one pending completion by idempotency key.
- `?id=<uuid>`: reopen one certificate.

Every query is filtered by the server-derived `identity_key`. A record id is a
lookup filter, not proof of ownership. Telegram and Supabase namespaces remain
separate; the existing explicit link flow is the only way they could ever be
joined.

## Client recovery

The client writes a local pending copy under
`temple:absolution:pending:v1` before the ceremony finishes. It contains only
the completion key, local ticket, burden enum key, certificate display-name
snapshot, start time and (after confirmation) the server record. It is kept for
at most seven days and cleared when a new absolution starts.

- A verified identity is saved and shown as **Saved to your private history**
  only after the server confirms the row.
- A guest completes and exports the certificate locally. The UI explicitly says
  it is a local certificate and is not synced across devices or sessions.
- A Telegram Mini App waits briefly for the server-verified identity exchange;
  raw `initDataUnsafe` is never treated as verified.
- If the private write fails, the certificate remains available and a retry
  button reuses the same completion key without repeating the ritual.

The PNG is not stored on the server. Export remains an in-browser html2canvas
download that works even when the database or storage is offline. Opening a
past record renders the same certificate template from the trusted private
record.

## Public signal idempotency

`temple_log.signal_key` is an optional, nullable unique key. It is set only by
`POST /api/temple_logs` for an `ABSOLUTION` request that carries a valid
`completion_key`. The public feed selects explicit safe columns and never reads
`signal_key`. Retries return the original public row rather than inserting a
second completion event.

## Removed legacy upload

`POST /api/absolution/save-receipt` was unused and uploaded arbitrary
client-supplied PNGs to the public `media` bucket with no verified identity or
ownership check. It has been removed. There is no public Absolution upload
route.

## Migration

`migrations/2026-12-24_absolution_private_records.sql` is additive and
idempotent:

- creates `temple_absolution_records`;
- enables RLS with no anon/authenticated grants;
- grants service-role access only;
- adds the unique `(identity_key, completion_key)` and ticket constraints;
- adds the nullable `temple_log.signal_key` and its partial unique index.

It is prepared for review only. It is not applied to production and never
rewrites, deletes or backfills legacy `temple_log` rows.
