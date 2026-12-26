# WatchParty Deployment Guide (`nextjs-watch`)

This guide covers deploying **WatchParty** on a **zero-VPS** architecture:
- **Vercel** hosts the Next.js App Router frontend, REST APIs, Better Auth, MongoDB Atlas connections, email (Resend / Nodemailer SMTP), Stripe billing, YouTube/OpenSubtitles proxies, and scheduled jobs.
- **Cloudflare Workers** hosts the realtime room WebSockets (`RoomDO` Durable Object with SQLite storage + WebSocket Hibernation), live/event HLS relay (Cloudflare R2 `HLS_BUCKET`), and stateless Discord `/watch` slash-command endpoint.

> **Scope Note:** **Virtual Browser** is intentionally dropped on branch `nextjs-watch` (the legacy Vite + Express + PostgreSQL + Firebase + Mantine + Virtual Browser repo is preserved on branch `main`).

---

## Architecture Overview

```text
                           ┌─────────────────────────────────────────┐
                           │             Browser Client              │
                           │  Next.js UI · WebRTC · HLS/DASH · P2P   │
                           └───────────┬─────────────────┬───────────┘
                                       │                 │
                       HTTPS + Cookies │                 │ WSS (2m HS256 JWT)
                                       │                 │ PUT/GET /hls/*
                                       ▼                 ▼
┌──────────────────────────────────────────┐   ┌──────────────────────────────────┐
│            Vercel (Node.js)              │   │       Cloudflare Workers         │
│  • Next.js App Router (Fluid Compute)    │◄──┤  • RoomDO (Durable Objects)      │
│  • Better Auth (/api/auth/[...all])      │   │    SQLite + WS Hibernation       │
│  • Room token minting (/api/rooms/token) │   │  • R2 HLS_BUCKET (24h lifecycle) │
│  • Internal sync (/api/internal/rooms/   │   │  • Discord /watch (Ed25519)      │
│    sync)                                 │   │  • Cloudflare Realtime TURN      │
│  • Cron jobs (/api/schedules/*)          │   └──────────────────────────────────┘
│  • Email: Resend / Nodemailer SMTP       │
└──────────┬────────────────────┬──────────┘
           │                    │
           ▼                    ▼
  ┌──────────────────┐  ┌──────────────────┐
  │  MongoDB Atlas   │  │  Upstash Redis   │
  │  (required)      │  │  (optional)      │
  └──────────────────┘  └──────────────────┘
```

---

## Prerequisites

- **Node.js `24.x`** and **`pnpm` `12+`**
- **Vercel account** (Pro recommended for frequent cron schedules; see cron note in Step 4)
- **Cloudflare account** (Workers Paid plan required for Durable Objects SQLite + R2)
- **MongoDB Atlas** cluster (M0 free tier works to start; replica set enables subscriber-sync transactions)
- **Optional accounts:**
  - **Upstash Redis** (recommended for guest `session:<clientId>` anti-spoofing, subtitle upload caching, Better Auth `secondaryStorage`, rate limits, and time-series metrics)
  - **Resend** or **SMTP provider** (for email verification, password reset, and change-email confirmation)
  - **Stripe** (for WatchParty Plus subscriptions)
  - **YouTube Data API v3** key (for YouTube search & playlist loading)
  - **OpenSubtitles API** key (for subtitle search & download)
  - **Discord Developer Application** (for OAuth login, `/watch` slash command, and subscriber role sync)
  - **Cloudflare Realtime TURN** credentials (for Plus room TURN relays)

---

## Step 1: Generate Shared Secrets

Generate strong random secrets (32+ bytes each):

```bash
openssl rand -base64 32   # BETTER_AUTH_SECRET
openssl rand -base64 32   # ROOM_TOKEN_SECRET
openssl rand -base64 32   # INTERNAL_SYNC_SECRET
openssl rand -base64 32   # CRON_SECRET
openssl rand -base64 32   # STATS_KEY
```

> **Important:** `ROOM_TOKEN_SECRET` and `INTERNAL_SYNC_SECRET` **must be identical** on both **Vercel** and the **Cloudflare Worker**.
> - `ROOM_TOKEN_SECRET` signs 2-minute HS256 JWTs minted by `POST /api/rooms/token` and verified by `RoomDO`.
> - `INTERNAL_SYNC_SECRET` authenticates `RoomDO` ↔ `POST/GET /api/internal/rooms/sync` and Discord `/watch` room creation.

---

## Step 2: Provision MongoDB Atlas & Optional Upstash Redis

### MongoDB Atlas
1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with read/write access.
3. Under **Network Access**, allow connections from Vercel (typically `0.0.0.0/0` unless using Vercel Static IPs).
4. Copy the connection string for `MONGODB_URI`, and set `MONGODB_DB_NAME=watchparty`.
   - MongoDB is **only** accessed from Next.js on Vercel — never imported in the Cloudflare Worker.
   - Indexes (`rooms`, `subscribers`, `activeUsers`, `timeSeries`) are created automatically by `ensureIndexes()` in `src/lib/mongodb.ts`. Better Auth collections (`user`, `session`, `account`, `verification`) are managed automatically by `mongodbAdapter`.

### Upstash Redis (Optional)
Create a Redis database on [Upstash](https://upstash.com/) (or via Vercel Marketplace) and copy the `rediss://...` URL into `REDIS_URL`.

When `REDIS_URL` is **omitted**, the app still runs with these documented fallbacks:
- Better Auth stores sessions and rate limits in MongoDB instead of Redis.
- Guest `session:<clientId>` anti-spoofing is skipped.
- `POST /api/subtitle` returns `503` (subtitle URLs & OpenSubtitles direct links still work).
- `/api/time-series` falls back to MongoDB `timeSeries` collection.

---

## Step 3: Deploy the Cloudflare Worker (`worker/`)

1. **Authenticate Wrangler:**
   ```bash
   pnpm exec wrangler login
   ```

2. **Create the R2 bucket for HLS Relay:**
   ```bash
   pnpm exec wrangler r2 bucket create watchparty-hls
   ```
   In the Cloudflare Dashboard (**R2 → `watchparty-hls` → Settings → Object lifecycle rules**), add a rule to **expire/delete objects after 1 day (24 hours)** as a safety net for abandoned streams.

3. **Update production `[vars]` in `worker/wrangler.toml`:**
   ```toml
   [vars]
   APP_ORIGIN = "https://your-app.vercel.app"         # No trailing slash
   WORKER_ORIGIN = "https://watchparty-realtime.<your-subdomain>.workers.dev"
   ROOM_CAPACITY = "0"                                # 0 = unlimited
   ROOM_CAPACITY_SUB = "0"                            # 0 = unlimited
   ```
   *(If you attach a custom domain like `https://rt.yourdomain.com`, use that for `WORKER_ORIGIN` and `NEXT_PUBLIC_WORKER_URL` / `wss://rt.yourdomain.com` for `NEXT_PUBLIC_WORKER_WS_URL`.)*

4. **Set Worker secrets:**
   ```bash
   pnpm exec wrangler secret put ROOM_TOKEN_SECRET --config worker/wrangler.toml
   pnpm exec wrangler secret put INTERNAL_SYNC_SECRET --config worker/wrangler.toml
   # Optional: required only for Discord /watch slash command
   pnpm exec wrangler secret put DISCORD_PUBLIC_KEY --config worker/wrangler.toml
   ```

5. **Typecheck, dry-run, and deploy:**
   ```bash
   pnpm typecheck:worker
   pnpm exec wrangler deploy --dry-run --config worker/wrangler.toml
   pnpm deploy:worker
   ```

6. **Verify the Worker:**
   ```bash
   curl https://watchparty-realtime.<your-subdomain>.workers.dev/health
   # Expected: {"ok":true,"service":"watchparty-realtime"}
   ```

---

## Step 4: Deploy the Next.js App to Vercel

1. **Connect repository / branch:**
   - Import the repo in Vercel and select branch **`nextjs-watch`** (or run `vercel --prod` from CLI).
   - **Install Command:** `pnpm install`
   - **Build Command:** `pnpm build`
   - **Framework Preset:** Next.js

2. **Configure Environment Variables** in **Vercel → Project Settings → Environment Variables**:

| Variable | Required | Description / Example |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Yes | `https://your-app.vercel.app` (no trailing slash) |
| `NEXT_PUBLIC_WORKER_URL` | Yes | `https://watchparty-realtime.<sub>.workers.dev` |
| `NEXT_PUBLIC_WORKER_WS_URL` | Yes | `wss://watchparty-realtime.<sub>.workers.dev` |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string (`mongodb+srv://...`) |
| `MONGODB_DB_NAME` | No | Defaults to `watchparty` |
| `BETTER_AUTH_SECRET` | Yes | 32+ char secret |
| `BETTER_AUTH_URL` | Yes | Same as `NEXT_PUBLIC_APP_URL` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Recommended | Comma-separated allowed origins (e.g. `https://your-app.vercel.app,https://yourdomain.com`) |
| `ROOM_TOKEN_SECRET` | Yes | Must match Worker secret |
| `INTERNAL_SYNC_SECRET` | Yes | Must match Worker secret |
| `CRON_SECRET` | Recommended | Bearer secret verified by `/api/schedules/*` |
| `AUTH_DISABLED` | No | `false` (set `true` only to bypass auth/sub checks when self-hosting) |
| `REDIS_URL` | Optional | Upstash Redis URL (`rediss://...`) |
| `STATS_KEY` | Optional | Secret query key (`?key=...`) for `/api/stats`, `/api/time-series`, and `/debug` |
| `EMAIL_PROVIDER` | Optional | `auto` (default), `resend`, or `smtp` |
| `EMAIL_FROM` | Optional | e.g. `WatchParty <no-reply@yourdomain.com>` |
| `RESEND_API_KEY` | Optional | Enables Resend API email delivery |
| `SMTP_HOST` | Optional | Enables Nodemailer SMTP (when `RESEND_API_KEY` unset or `EMAIL_PROVIDER=smtp`) |
| `SMTP_PORT` | Optional | Defaults to `587` (`465` auto-enables TLS) |
| `SMTP_SECURE` | Optional | `true` for implicit TLS (`465`), else `false` |
| `SMTP_USER` / `SMTP_PASS` | Optional | SMTP credentials |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth |
| `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` | Optional | Facebook OAuth |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Optional | Discord OAuth / account linking |
| `YOUTUBE_API_KEY` | Optional | YouTube Data API v3 key |
| `OPENSUBTITLES_KEY` | Optional | OpenSubtitles REST API key |
| `STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` | Optional | Omit to fail open for self-hosting |
| `DISCORD_ADMIN_BOT_TOKEN` | Optional | Bot token for REST role sync |
| `DISCORD_ADMIN_BOT_SERVER_ID` | Optional | Guild ID for subscriber role sync |
| `DISCORD_ADMIN_BOT_SUB_ROLE_ID` | Optional | Subscriber role ID |
| `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_API_TOKEN` | Optional | Ephemeral TURN credentials for Plus rooms |
| `CUSTOM_TURN_URL` / `CUSTOM_TURN_USERNAME` / `CUSTOM_TURN_CREDENTIAL` | Optional | Fallback/free-room TURN server |
| `ROOM_CAPACITY` / `ROOM_CAPACITY_SUB` | Optional | `0` = unlimited |
| `FREE_ROOM_LIMIT` / `SUBSCRIBER_ROOM_LIMIT` | Optional | Defaults: `1` / `20` |
| `BETA_USER_EMAILS` | Optional | Comma-separated beta user emails |
| `NEXT_PUBLIC_STREAM_PATH` | Optional | External torrent search/stream server URL |

3. **Scheduled Jobs (`vercel.json`):**
   [vercel.json](./vercel.json) defines three cron routes:
   - `/api/schedules/cleanup` (`*/15 * * * *`) — deletes unowned rooms inactive > 24h.
   - `/api/schedules/sync-subs` (`*/5 * * * *`) — syncs active Stripe subscriptions to MongoDB + Discord subscriber roles.
   - `/api/schedules/time-series` (`*/5 * * * *`) — captures stats snapshots (max 289 entries).

   > **Vercel Hobby Plan Note:** Hobby plans only allow cron jobs to run **once per day** (`0 0 * * *`). If deploying to Hobby, change the schedules in `vercel.json` to daily expressions (or trigger them from an external scheduler with `Authorization: Bearer <CRON_SECRET>`).

4. **Deploy to production:**
   ```bash
   git push origin nextjs-watch
   # or:
   vercel --prod
   ```

---

## Step 5: Optional Integrations Setup

### Email (Resend or Nodemailer SMTP)
- **Resend:** Verify your sending domain in Resend, set `EMAIL_FROM="WatchParty <no-reply@yourdomain.com>"` and `RESEND_API_KEY`.
- **Nodemailer SMTP:** Set `EMAIL_PROVIDER=smtp`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`.
- Both providers power Better Auth's verification email, password reset, and change-email confirmation via `src/lib/email.ts`.

### OAuth Callback URLs (Better Auth)
Register these redirect URLs in each provider's developer console:
- **Google:** `https://your-app.vercel.app/api/auth/callback/google`
- **Facebook:** `https://your-app.vercel.app/api/auth/callback/facebook`
- **Discord:** `https://your-app.vercel.app/api/auth/callback/discord`

### Stripe Subscriptions
1. Create a recurring monthly product/price in Stripe (`$5/mo`) and copy the Price ID into `STRIPE_PRICE_ID`.
2. Enable the **Stripe Customer Portal** in the Stripe Dashboard so `/api/billing/portal` works.
3. Ensure `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_APP_URL` are set.

### Cloudflare Realtime TURN
1. In the Cloudflare Dashboard, open **Realtime → TURN** and create a TURN key.
2. Copy the Key ID into `CLOUDFLARE_TURN_KEY_ID` and API token into `CLOUDFLARE_TURN_API_TOKEN`.
3. Subscriber rooms automatically receive 24h ephemeral TURN credentials from `GET /api/ice-servers?roomId=...` (cached 1h).

### Discord `/watch` Slash Command
1. In your Discord Developer Application → **General Information**, set:
   - **Interactions Endpoint URL:** `https://<WORKER_ORIGIN>/discord/interactions`
   - Copy the **Public Key** and save it on the Worker as `DISCORD_PUBLIC_KEY`.
2. Register the global `/watch` slash command once:
   ```bash
   curl -X POST "https://discord.com/api/v10/applications/<APP_ID>/commands" \
     -H "Authorization: Bot <BOT_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{"name":"watch","description":"Create a WatchParty room","options":[{"name":"video","description":"Optional video URL","type":3,"required":false}]}'
   ```
3. For automatic subscriber role grants, also set `DISCORD_ADMIN_BOT_TOKEN`, `DISCORD_ADMIN_BOT_SERVER_ID`, and `DISCORD_ADMIN_BOT_SUB_ROLE_ID` on Vercel.

---

## Step 6: Local Development

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Create `.env.local`** from `.env.example` and fill in `MONGODB_URI`, `BETTER_AUTH_SECRET`, `ROOM_TOKEN_SECRET`, and `INTERNAL_SYNC_SECRET`.

3. **Create `worker/.dev.vars`** (gitignored) with the **exact same** shared secrets:
   ```ini
   ROOM_TOKEN_SECRET=<same-value-as-.env.local>
   INTERNAL_SYNC_SECRET=<same-value-as-.env.local>
   ```

4. **Run both planes in two terminals:**
   ```bash
   pnpm dev:worker   # Cloudflare Worker on http://localhost:8787
   pnpm dev          # Next.js App on http://localhost:3000
   ```

---

## Step 7: Post-Deploy Verification & Troubleshooting

### Smoke Tests
1. `GET https://your-app.vercel.app/api/ping` → `"pong"`
2. `GET https://your-app.vercel.app/api/auth/ok` → `{ "status": "ok" }`
3. `GET https://<WORKER_ORIGIN>/health` → `{ "ok": true, "service": "watchparty-realtime" }`
4. Open a room in **two browser tabs**, load a YouTube video, play/pause/seek, send a chat message + emoji reaction, and confirm both tabs stay synchronized.
5. Open `https://your-app.vercel.app/debug` (enter `STATS_KEY` if configured) and confirm MongoDB stats load.

### Common Issues
| Symptom | Fix |
| --- | --- |
| WebSocket fails with `401 Invalid or expired token` | Confirm `ROOM_TOKEN_SECRET` matches identically on Vercel and Worker (`wrangler secret put`). |
| Room changes don't persist to MongoDB / `403` in Worker logs | Confirm `INTERNAL_SYNC_SECRET` matches on both Vercel and Worker, and `APP_ORIGIN` has **no trailing slash**. |
| Browser blocks WebSocket on HTTPS site | Ensure `NEXT_PUBLIC_WORKER_WS_URL` uses `wss://` (not `ws://`). |
| HLS relay uploads fail with CORS error | Set `APP_ORIGIN` in `worker/wrangler.toml` to the exact origin users visit (including custom domains). |
| Better Auth returns `403 Invalid origin` | Add your Vercel preview/custom domain to `BETTER_AUTH_TRUSTED_ORIGINS`. |
| Cron deployment fails on Vercel Hobby | Change `*/15` and `*/5` schedules in `vercel.json` to daily (`0 0 * * *`) or upgrade to Pro. |
| MongoDB connection timeout on Vercel | Verify MongoDB Atlas Network Access allows Vercel egress (`0.0.0.0/0` or Static IPs). |
