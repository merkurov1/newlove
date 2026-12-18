# Flow social-sharing diagnostic

Run this against a deployed public publication, replacing `SLUG`:

```bash
BASE=https://www.merkurov.love
URL="$BASE/flow/SLUG"
curl -sSIL "$URL"
curl -sS "$URL" > /tmp/flow.html
rg -o '<link rel="canonical"[^>]*>|<meta (property|name)="(og:[^"]+|twitter:[^"]+)"[^>]*>' /tmp/flow.html

IMAGE=$(curl -sS "$URL" | sed -n 's/.*property="og:image" content="\([^"]*\)".*/\1/p' | head -1)
curl -sSIL "$IMAGE"
```

The page must be `200`, the canonical and social URLs must be absolute and
the image must be publicly reachable with an image MIME type. A generated Flow
card is `1200x630`; a publication image should expose its actual dimensions
when they are known. Repeat with `curl -A 'facebookexternalhit/1.1'`,
`WhatsApp`, `Twitterbot`, `LinkedInBot`, and `TelegramBot` to catch proxy or
authentication differences.

Share-button success is not preview success. Facebook, LinkedIn, WhatsApp and
X cache previews independently; use each platform's debugger/cache refresh
tool after correcting metadata. Telegram and Bluesky likewise may retain a
previous fetch, so verify the public URL and image response before retrying.
