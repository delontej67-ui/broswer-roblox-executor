# z4 web

Roblox browser executor. Reverse-proxies roblox.com onto your own domain, injects
an executor overlay, runs Luau against the live client. No key system.

## Setup

1. Create an Upstash Redis database (free tier). Copy the REST URL and REST token.
2. In Vercel → project → Settings → Environment Variables, add:
   - `UPSTASH_URL` — https://xxx.upstash.io
   - `UPSTASH_TOKEN` — the REST token
   - `COOKIE_KEY` — optional. 32 random bytes, base64. Enables AES-GCM encryption
     of stored cookies. Without it, cookies are stored plaintext.
     Generate: `openssl rand -base64 32`
3. Deploy.

## Local

    npm i -g vercel
    vercel link
    vercel env pull .env.local
    vercel dev

## Use

Open `/`, paste a `.ROBLOSECURITY` cookie and a game id. Or go straight to `/<gameid>`.
Panel: floating `z4` button or `Ctrl+Shift+E`. `Ctrl+Enter` runs.

## Known limits

- Edge functions cap responses at ~4MB. Oversized JS chunks truncate and the client
  dies on boot. No workaround — platform limit.
- Hobby bandwidth is 100GB/mo. A game load is tens of MB.
- `vercel.json` rewrite order matters. The `/api/:path*` line must stay above the catch-all.

## Files

- `api/p.js` — proxy, cookie swap, CSRF retry, injection
- `api/x.js` — host-allowlisted relay for HttpGet and CORS-blocked calls
- `api/auth.js` / `api/logout.js` — session
- `lib/store.js` — Redis + optional AES-GCM
- `public/shell/executor.js` — wasm hook + overlay
