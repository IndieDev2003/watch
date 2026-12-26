# AGENTS.md

> **Branch Note:** This branch (`nextjs-watch`) runs the Next.js + MongoDB + Better Auth + Resend/Nodemailer + shadcn/ui + Cloudflare Workers stack (Virtual Browser dropped for now). The original Vite + Express + PostgreSQL + Firebase + Mantine repository is preserved on branch `main`.

Guidance for AI coding agents building **WatchParty** on **Next.js (App Router) + MongoDB + Better Auth + shadcn/ui (default styling)** with a **zero-VPS Vercel + Cloudflare Workers deployment architecture**.

> **Scope Note:** **Virtual Browser** (Neko, `vmWorker`, `vbrowserGateway`, `server/vm/*`, `vbrowsers`, `VBrowserModal`, and `dev/vbrowser*`) is **intentionally dropped for now**, removing all external VM/Docker host and VPS dependencies. **Every other feature** in the reference repository ([AGENTS.md](./AGENTS.md)) is included with full parity.

## Purpose & Target Tech Stack

| Plane | Technology | Responsibility |
| --- | --- | --- |
| **App & Data Plane (Vercel)** | Next.js (App Router, TypeScript strict, Node.js runtime on Fluid Compute) | UI, SSR/CSR, REST APIs, Better Auth, MongoDB Atlas, Stripe, YouTube Data API v3, OpenSubtitles API, subtitle uploads, and **Vercel Schedules** (`cleanup`, `syncSubs`, `timeSeries`). |
| **Database (Vercel only)** | MongoDB Atlas (`mongodb` official Node driver) | Pooled `MongoClient` singleton cached on `globalThis` in dev; Zod validation for API/socket payloads. **Never imported in Cloudflare Workers.** |
| **Auth** | Better Auth (`better-auth`) | `mongodbAdapter(db, { client })`, `nextCookies()` plugin, `better-auth/react` client, optional Upstash Redis `secondaryStorage`, short-lived HS256 JWT minting for Cloudflare room WebSockets. |
| **Email** | Resend (`resend`) / Nodemailer (`nodemailer` SMTP) | Unified `src/lib/email.ts` mailer wired into Better Auth verification, password reset, and change-email flows (`EMAIL_PROVIDER=auto|resend|smtp`, with console fallback when unconfigured in dev). |
| **Cache (Optional)** | Upstash Redis (`ioredis` or REST) | Better Auth `secondaryStorage`, rate limits, guest `session:<clientId>` anti-spoofing, cached gzipped subtitles, counters, and time-series metrics. |
| **UI & Styling** | `shadcn/ui` (**default styling**) + Tailwind CSS | Standard shadcn CSS variable tokens in `globals.css`, Radix UI primitives, `cn()` helper, `lucide-react` icons, `next-themes` (`defaultTheme="dark"`). **No custom CSS modules or bespoke theme overrides.** |
| **Realtime Plane (Cloudflare Workers)** | Durable Objects (`RoomDO`, SQLite storage) + WebSocket Hibernation API | 1 `RoomDO` per `roomId` with typed JSON WebSocket protocol (`{ type: "CMD:...", data }` / `{ type: "REC:...", data }`). Replaces Socket.IO server, `shardProxy.ts`, `resolveShard.ts`, and Redis pub/sub with multi-hour connections and no 5–30 min timeout drops. |
| **HLS Relay Plane (Cloudflare Workers)** | Cloudflare Workers + R2 (`HLS_BUCKET`) | Live & Event CMAF HLS relay (`PUT/GET /hls/:streamId/:filename`) with zero egress fees and no 4.5 MB Vercel request-body limit. |
| **Bot & TURN (Cloudflare)** | Workers HTTP Interactions + Cloudflare Realtime TURN | Stateless Discord `/watch` slash command (Ed25519 signature check via Web Crypto API — no persistent `discord.js` gateway) and ephemeral TURN credentials for Plus rooms. |
| **Client Media** | Mediabunny (`mediabunny` + `@mediabunny/ac3`), WebTorrent, `hls.js`, `dashjs`, `srt-webvtt`, WebRTC | Dynamically imported client-only libraries; `public/sw.min.js` for WebTorrent `streamTo()`. |

## Commands & Project Scripts

```bash
# Next.js App (Vercel)
pnpm dev                   # Next.js dev server (http://localhost:3000)
pnpm build                 # next build + typecheck
pnpm start                 # Production Next.js server
pnpm lint                  # ESLint / Next.js checks
pnpm typecheck             # tsc --noEmit (app + shared)
pnpm dlx shadcn@latest add <ui>  # Install default shadcn/ui components into src/components/ui/

# Cloudflare Worker (Realtime + HLS Relay + Discord Interactions)
pnpm dev:worker            # wrangler dev (local Durable Objects + R2)
pnpm deploy:worker         # wrangler deploy
pnpm typecheck:worker      # tsc --project worker/tsconfig.json --noEmit

# Vercel Deploy
vercel                     # Deploy preview / push to Git for production
```

## Target Repository Structure

```text
/
├── next.config.ts                # WebTorrent browser alias, images config, serverExternalPackages
├── components.json               # shadcn/ui default config (style: "default", tailwind CSS vars)
├── vercel.ts                     # Vercel config + `schedules` (cleanup, syncSubs, timeSeries)
├── tsconfig.json                 # Strict Next.js TS config (@/* -> ./src/*, @shared/* -> ./shared/*)
├── shared/
│   ├── protocol.ts               # Typed WS union: ClientEvent / ServerEvent / WireEnvelope
│   └── types.ts                  # Shared types (User, ChatMessage, PlaylistVideo, SearchResult, HostState,
│                                 # RoomSnapshot, RoomTokenClaims, StatsMetric)
├── src/
│   ├── app/
│   │   ├── layout.tsx            # ThemeProvider (dark default), TooltipProvider, Sonner Toaster, MetadataProvider
│   │   ├── globals.css           # Tailwind + default shadcn CSS vars + minimal #playerContainer:fullscreen rules
│   │   ├── page.tsx              # Landing page (3 heroes, feature grids, stepper, Discord bot CTA, /#<hash> redirect)
│   │   ├── watch/[roomId]/page.tsx  # Room page rendering <RoomApp roomId={...} />
│   │   ├── r/[vanity]/page.tsx      # Vanity room page resolving vanity -> roomId
│   │   ├── create/page.tsx       # /create?video=... redirect helper (runs in useEffect)
│   │   ├── terms/page.tsx        # Terms of Service
│   │   ├── privacy/page.tsx      # Privacy Policy
│   │   ├── faq/page.tsx          # FAQ
│   │   ├── debug/page.tsx        # Admin observability dashboard (dynamic ssr: false Recharts)
│   │   └── api/
│   │       ├── auth/[...all]/route.ts           # toNextJsHandler(auth)
│   │       ├── ping/route.ts                    # GET -> "pong"
│   │       ├── ice-servers/route.ts             # GET ?roomId=... (Cache-Control: no-store)
│   │       ├── metadata/route.ts                # GET -> { isSubscriber, beta, streamPath }
│   │       ├── generate-name/route.ts           # GET -> random user display name from words/
│   │       ├── rooms/
│   │       │   ├── route.ts                     # GET (list owned), POST (create), DELETE (?roomId=)
│   │       │   ├── token/route.ts               # POST -> validates password/capacity/session, mints 2m HS256 JWT for RoomDO
│   │       │   ├── resolve/[vanity]/route.ts    # GET case-insensitive vanity lookup
│   │       │   └── [roomId]/
│   │       │       └── data/route.ts            # GET passwordless room snapshot
│   │       ├── internal/
│   │       │   └── rooms/sync/route.ts          # POST (INTERNAL_SYNC_SECRET) -> RoomDO snapshot & owner mutation persistence
│   │       ├── youtube/
│   │       │   ├── route.ts                     # GET ?q=...
│   │       │   └── playlist/[playlistId]/route.ts  # GET YouTube playlist items
│   │       ├── subtitle/
│   │       │   ├── route.ts                     # POST raw text/plain <= 1MB -> SHA-256 gzipped Redis
│   │       │   └── [hash]/route.ts              # GET gzipped subtitle w/ sandbox CSP & nosniff
│   │       ├── subtitles/
│   │       │   ├── search/route.ts              # GET ?title=... (OpenSubtitles proxy)
│   │       │   └── download/route.ts            # GET ?file_id=... (OpenSubtitles download + Redis cache)
│   │       ├── billing/
│   │       │   ├── checkout/route.ts            # POST -> Stripe Checkout Session URL
│   │       │   ├── success/route.ts             # GET ?session_id=... -> record sub & redirect
│   │       │   └── portal/route.ts              # POST -> Stripe Billing Portal URL
│   │       ├── stats/route.ts                   # GET ?key=STATS_KEY
│   │       ├── time-series/route.ts             # GET ?key=STATS_KEY
│   │       └── schedules/
│   │           ├── cleanup/route.ts             # Vercel Schedule: delete unowned rooms inactive > 1 day
│   │           ├── sync-subs/route.ts           # Vercel Schedule: sync Stripe subs -> MongoDB + Discord REST roles
│   │           └── time-series/route.ts         # Vercel Schedule: snapshot stats into Redis / MongoDB timeSeries
│   ├── lib/
│   │   ├── auth.ts               # Better Auth server instance (mongodbAdapter + plugins + hooks)
│   │   ├── auth-client.ts        # createAuthClient() from better-auth/react
│   │   ├── email.ts              # Dual-provider email helper (Resend API / Nodemailer SMTP + console fallback)
│   │   ├── mongodb.ts            # Pooled MongoClient singleton + typed collections + ensureIndexes()
│   │   ├── redis.ts              # Optional Upstash Redis client + hourly/HLL counter helpers (Unix seconds expireat)
│   │   ├── room-token.ts         # HS256 JWT minting (Web Crypto / jose) for RoomDO handshake
│   │   ├── stripe.ts             # Stripe SDK wrapper (apiVersion: "2022-11-15")
│   │   ├── iceServers.ts         # Cloudflare Realtime ephemeral TURN (sub rooms) + custom TURN fallback
│   │   ├── youtube.ts            # YouTube Data API v3 search, playlists, metadata, duration parsing
│   │   ├── moniker.ts            # Random room names (adj-noun-verb) & usernames from words/
│   │   ├── config.ts             # Env helpers (coerce numeric vars with Number(); NO hardcoded prod credentials)
│   │   └── utils.ts              # shadcn cn() helper
│   ├── components/
│   │   ├── ui/                   # Default shadcn/ui components (button, dialog, alert-dialog, input, textarea,
│   │   │                         # select, command, popover, dropdown-menu, tabs, table, card, badge, switch,
│   │   │                         # checkbox, slider, progress, tooltip, scroll-area, avatar, separator,
│   │   │                         # skeleton, alert, sonner, sheet, toggle)
│   │   ├── providers/
│   │   │   └── MetadataProvider.tsx  # React context wrapping useSession() + /api/metadata
│   │   ├── layout/
│   │   │   ├── TopBar.tsx        # Brand or custom room title/desc/color, New Room, My Rooms, Subscribe, Auth
│   │   │   ├── Footer.tsx        # /terms, /privacy, /faq links
│   │   │   └── AnnounceBanner.tsx# GitHub announcements issue banner (7-day window, localStorage dismiss)
│   │   ├── room/
│   │   │   ├── RoomApp.tsx       # Client room orchestrator (wsClient, playback modes, sync, fullscreen, shortcuts)
│   │   │   ├── wsClient.ts       # Typed native WebSocket client w/ exponential backoff & auto-token-refresh reconnect
│   │   │   ├── Player.ts         # Abstract Player interface
│   │   │   ├── HTMLPlayer.ts     # <video id="leftVideo"> wrapper + subtitle cue offset sync
│   │   │   ├── YouTubePlayer.ts  # YT.Player wrapper on <iframe id="leftYt">
│   │   │   ├── Controls.tsx      # Transport bar, buffered Progress, Speed, Loop, Captions, Audio Track, Convert, Fullscreen, controlled Volume Slider
│   │   │   ├── ComboBox.tsx      # Media URL / YouTube search Command+Popover autocomplete
│   │   │   ├── SearchComponent.tsx # StreamPath torrent search UI (and optional YouTube search tab)
│   │   │   ├── SearchResult.tsx  # Search result row
│   │   │   ├── Chat.tsx          # Chat list, system cmds, inline images, linkify, replies, @emoji-mart reactions, jump-to-bottom
│   │   │   ├── ChatVideoCard.tsx # Video preview card for ComboBox & Playlist dropdown
│   │   │   ├── VideoChat.tsx     # Full-mesh WebRTC audio/video chat + device picker + speaking ring
│   │   │   └── UserMenu.tsx      # Owner moderation DropdownMenu (delete message(s), kick user)
│   │   ├── modals/               # 11 modals + SettingsModal built with shadcn Dialog / AlertDialog
│   │   │   ├── ErrorModal.tsx, FileShareModal.tsx, InviteModal.tsx, LoginModal.tsx, MultiStreamModal.tsx,
│   │   │   ├── PasswordModal.tsx, PermanentRoomModal.tsx, ProfileModal.tsx, ScreenShareModal.tsx,
│   │   │   └── SettingsModal.tsx, SubscribeModal.tsx, SubtitleModal.tsx
│   │   └── debug/
│   │       └── DebugDashboard.tsx # Admin observability dashboard (3 tabs, Recharts, 10s polling)
│   └── utils/
│       ├── clientTranscode.ts    # Mediabunny WebCodecs -> fragmented MP4 MSE pipeline
│       ├── hlsPublisher.ts       # Mediabunny CMAF HLS live/event encoder + PUT uploader with retries
│       ├── p2pRangeShare.ts      # Byte-range P2P server/client over RTCDataChannel ("watchparty-file-range")
│       ├── webrtcPeer.ts         # Shared Perfect-Negotiation RTCPeerConnection wrapper
│       ├── mediaTracks.ts        # Lazy @mediabunny/ac3 decoder loader, audio track labels, even dimensions
│       ├── mediaUtils.ts         # URL classifiers, formatters, client/session IDs, ICE cache, autoplay test, etc.
│       ├── examples.ts           # Built-in demo media list
│       ├── hash.ts               # hashString & cyrb53 color hash
│       └── md5.ts                # Pure-TS MD5 for Gravatar fallback
├── worker/                       # Cloudflare Worker + Durable Objects + R2 (zero MongoDB driver imports)
│   ├── wrangler.toml             # Binds ROOM_DO (SQLite storage), HLS_BUCKET (R2, 24h lifecycle rule), env vars
│   ├── tsconfig.json             # Strict Workers TS config (@cloudflare/workers-types)
│   └── src/
│       ├── index.ts              # Routes: /rooms/:roomId/ws, /hls/:streamId/:filename, /discord/interactions, /health
│       ├── roomDO.ts             # RoomDO Durable Object (WebSocket Hibernation, SQLite state, alarm flush)
│       ├── hlsRelay.ts           # R2-backed HLS relay + bearer token verification + segment cleanup
│       ├── discordInteractions.ts# Stateless Ed25519 Discord /watch slash-command handler
│       └── jwt.ts                # Web Crypto HS256 JWT verifier
├── public/                       # sw.min.js (WebTorrent SW), clearly.mp3, favicon.ico, logo192.png, screenshots
└── words/                        # adjectives.txt, nouns.txt, verbs.txt (lowercase ASCII, NO trailing newline)
```

## MongoDB Schema & Collections (Vercel / Node.js Only)

MongoDB is **only** accessed from Next.js on Vercel (Node.js Fluid Compute) — never directly from Cloudflare Workers isolates — avoiding all TCP pool / SRV DNS driver compatibility issues in Workers.

### Connection Pooling (`src/lib/mongodb.ts`)
- Export a singleton `MongoClient` + `db` helper using `process.env.MONGODB_URI` (and optional `MONGODB_DB_NAME`, default `"watchparty"`).
- Cache the `MongoClient` promise on `globalThis` in development so HMR never leaks connections.
- Call idempotent `ensureIndexes()` during initialization/bootstrap.

### Better Auth Collections
Managed automatically by `mongodbAdapter(db, { client })`:
- `user` (`id`, `name`, `email`, `emailVerified`, `image`, timestamps)
- `session`
- `account` (stores OAuth links including `providerId: "discord"` with `accountId`)
- `verification`

### Application Collections & Indexes

1. **`rooms`**
   - Fields: `roomId: string` (**with leading `/`**), `creationTime: Date`, `lastUpdateTime: Date`, `password: string | null`, `owner: string | null` (Better Auth `user.id`), `vanity: string | null`, `vanityLower: string | null`, `isChatDisabled: boolean`, `isSubRoom: boolean`, `roomTitle: string | null`, `roomDescription: string | null`, `roomTitleColor: string | null`, `mediaPath: string | null`, `data: RoomSnapshot` (`video`, `videoTS`, `paused`, `subtitle`, `loop`, `playbackRate`, `lock`, `playlist`, `chat`, `nameMap`, `pictureMap`).
   - Indexes: unique `{ roomId: 1 }`, partial unique `{ vanityLower: 1 }` (`partialFilterExpression: { vanityLower: { $type: "string" } }`), `{ owner: 1 }`, `{ creationTime: 1 }`, `{ lastUpdateTime: 1 }`.

2. **`subscribers`**
   - Fields: `userId: string`, `customerId: string`, `email: string`, `status: string`, `updatedAt: Date`.
   - Indexes: unique `{ userId: 1 }`, `{ customerId: 1 }`.

3. **`activeUsers`**
   - Fields: `userId: string`, `lastActiveTime: Date`.
   - Indexes: unique `{ userId: 1 }`.

4. **`timeSeries`** *(optional fallback when Redis is not configured)*
   - Fields: `timestamp: Date`, `snapshot: Record<string, unknown>`.
   - Indexes: `{ timestamp: -1 }` (capped/pruned to 289 entries = ~24h at 5-min cadence).

- **Subscriber sync (`/api/schedules/sync-subs`):** When the sorted active `userId` set changes, replace `subscribers` and update `rooms.isSubRoom` inside `session.withTransaction(...)` on replica-set MongoDB (Atlas).

## Better Auth & Cross-Plane Authentication (Vercel ↔ Cloudflare Workers)

### Better Auth Server (`src/lib/auth.ts`)
- Follow `better-auth-best-practices` & `better-auth-security-best-practices`:
  - `database: mongodbAdapter(db, { client })`
  - `baseURL` / `secret` via `BETTER_AUTH_URL` and `BETTER_AUTH_SECRET` (32+ chars)
  - `trustedOrigins`: app origin(s) and dev origin; keep CSRF/origin checks enabled (`disableCSRFCheck: false`)
  - `secondaryStorage`: wire Upstash Redis (`get`, `set`, `delete`) when `REDIS_URL` is configured
  - `emailAndPassword`: `{ enabled: true, sendResetPassword }` (via `src/lib/email.ts`)
  - `emailVerification`: `{ sendVerificationEmail, sendOnSignUp: true }` (via `src/lib/email.ts`)
  - `socialProviders`: `google`, `facebook`, `discord` (enabled when credentials are set)
  - `account`: `{ accountLinking: { enabled: true, trustedProviders: ["google", "facebook", "discord"] }, encryptOAuthTokens: true }`
  - `user`: `{ changeEmail: { enabled: true, sendChangeEmailConfirmation }, deleteUser: { enabled: true, beforeDelete } }` (`sendChangeEmailConfirmation` via `src/lib/email.ts`; `beforeDelete` deletes user's `rooms`, `subscribers`, and `activeUsers`)
  - **Email Provider (`src/lib/email.ts`):** Uses `resend` when `RESEND_API_KEY` is set, or `nodemailer` SMTP when `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` are set (controlled by `EMAIL_PROVIDER=auto|resend|smtp` and `EMAIL_FROM`). Logs email content to console when neither is configured in local dev.
  - `databaseHooks.user.update.after`: sync email changes to Stripe customer record
  - `session`: `{ expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 300, strategy: "compact" } }`
  - `rateLimit`: `{ enabled: true, storage: redis ? "secondary-storage" : "database" }`
  - `plugins: [nextCookies()]` (must be last plugin)
- **Route Handler:** `src/app/api/auth/[...all]/route.ts` exports `{ GET, POST } = toNextJsHandler(auth)`.
- **Client:** `src/lib/auth-client.ts` exports `authClient = createAuthClient()` from `better-auth/react`.
- **Discord Role Sync:** Replace the legacy `/discord/auth` popup with `authClient.linkSocial({ provider: "discord", callbackURL: "/..." })`. The `/api/schedules/sync-subs` job queries Better Auth's `account` collection (`providerId: "discord"`) and grants `DISCORD_ADMIN_BOT_SUB_ROLE_ID` via the **Discord REST API** (`fetch`, no `discord.js` gateway).
- **Self-hosting / fail-open mode:** Gate auth bypass behind explicit `AUTH_DISABLED=true`. Never hardcode production auth keys or configs as defaults.

### Room WebSocket Handshake (`POST /api/rooms/token` → `RoomDO`)
1. Client calls `POST /api/rooms/token` with `{ roomId, clientId, sessionId, password? }` (Better Auth cookies sent automatically).
2. Next.js:
   - Looks up room in MongoDB `rooms`.
   - Verifies room `password` (timing-safe) and room capacity (`ROOM_CAPACITY` / `ROOM_CAPACITY_SUB`).
   - Validates `clientId` as UUIDv4 and enforces Redis `session:<clientId>` anti-spoofing (`SET ... EX 7d NX`) for anonymous guests when Redis is enabled.
   - Resolves authenticated user via `await auth.api.getSession({ headers: req.headers })` and determines `isSub` / `isOwner`.
   - Mints a short-lived **HS256 JWT** (`ROOM_TOKEN_SECRET`, 2-minute TTL) containing `{ roomId, clientId, userId, isSub, isOwner, exp }`.
   - Returns `{ token, wsUrl, initialSnapshot, roomMeta }`.
3. Client opens `new WebSocket(`${wsUrl}?token=${encodeURIComponent(token)}`)` to the Cloudflare Worker.
4. Worker verifies the JWT via Web Crypto API (`crypto.subtle`) and routes the upgrade to `env.ROOM_DO.idFromName(roomId)`. `RoomDO` calls `ctx.acceptWebSocket(server, [clientId])` and stores `{ clientId, userId, isSub, isOwner }` via `ws.serializeAttachment(...)`.
5. On disconnect/network drop, `wsClient.ts` reconnects with exponential backoff and fetches a fresh token from `/api/rooms/token`.

## Realtime Room Protocol (`worker/src/roomDO.ts`) & HLS Relay (`worker/src/hlsRelay.ts`)

### `RoomDO` (Durable Object with WebSocket Hibernation)
- **Single-instance affinity:** Every user in a `roomId` connects to the exact same `RoomDO` instance globally — no `shardProxy.ts`, no `resolveShard.ts`, no Redis pub/sub.
- **State & Persistence:**
  - Keeps authoritative room state (`video`, `videoTS`, `paused`, `subtitle`, `loop`, `playbackRate`, `lock`, `playlist`, `chat` capped at 100, `nameMap`, `pictureMap`, `hlsStreamId`, `tsMap`, `roster`) in Durable Object SQLite storage so state survives hibernation and evictions.
  - Marks state `dirty = true` on mutations and schedules `ctx.storage.setAlarm(...)` (debounced 5–10s while active, and immediately when the last client disconnects) to flush snapshots to Next.js `POST /api/internal/rooms/sync` (authenticated via `Authorization: Bearer ${INTERNAL_SYNC_SECRET}`).
  - Owner mutations (`CMD:setRoomOwner`, `CMD:setRoomState`) call Next.js `/api/internal/rooms/sync` (or Next.js REST API directly + notify DO) so MongoDB remains authoritative for permanent room ownership, `FREE_ROOM_LIMIT`/`SUBSCRIBER_ROOM_LIMIT`, and unique `vanityLower`.
  - Handles `ping`/`pong` via `ctx.setWebSocketAutoResponse(...)` so keepalives don't wake the DO from hibernation.
- **Typed JSON Wire Protocol (`shared/protocol.ts`):**
  - Envelope: `{ type: string, data?: unknown }` (validated with Zod or strict runtime guards).
  - **Client → Server:** `CMD:name`, `CMD:picture`, `CMD:host`, `CMD:play`, `CMD:pause`, `CMD:seek`, `CMD:playbackRate`, `CMD:loop`, `CMD:ts`, `CMD:chat`, `CMD:chatV2`, `CMD:addReaction`, `CMD:removeReaction`, `CMD:joinVideo`, `CMD:leaveVideo`, `CMD:userMute`, `CMD:joinScreenShare`, `CMD:leaveScreenShare`, `CMD:subtitle`, `CMD:lock`, `CMD:askHost`, `CMD:getRoomState`, `CMD:setRoomOwner`, `CMD:setRoomState`, `CMD:playlistNext`, `CMD:playlistAdd`, `CMD:playlistMove`, `CMD:playlistDelete`, `CMD:kickUser`, `CMD:deleteChatMessages`, `signal`, `signalSS`, `ping`.
  - **Server → Client:** `REC:host`, `REC:play`, `REC:pause`, `REC:seek`, `REC:playbackRate`, `REC:loop`, `REC:tsMap`, `REC:nameMap`, `REC:pictureMap`, `REC:lock`, `REC:chat`, `REC:addReaction`, `REC:removeReaction`, `REC:subtitle`, `REC:hlsPublishToken`, `REC:getRoomState`, `chatinit`, `playlist`, `roster`, `signal`, `signalSS`, `kicked`, `errorMessage`, `successMessage`, `pong`.

### HLS Relay (`worker/src/hlsRelay.ts` + Cloudflare R2)
- When a Plus sharer emits `CMD:joinScreenShare({ file, relay: true })`, `RoomDO` generates `{ streamId, publishToken }`, stores the hashed publish token (sliding 2m TTL), emits `REC:hlsPublishToken` to the sharer, and hosts `screenshare://<clientId>@<WORKER_ORIGIN>/hls/<streamId>/master.m3u8` (or `fileshare://...`).
- **`PUT /hls/:streamId/:filename`:** Validates filename regex (`/^[a-zA-Z0-9._-]+\.(m3u8|m4s|mp4|ts)$/`, no `..`, <=128 chars), size `<= 10 MiB`, and `Authorization: Bearer <publishToken>` (timing-safe). Writes object to `HLS_BUCKET` (R2).
- **`GET /hls/:streamId/:filename`:** Serves from R2 with CORS headers for `APP_ORIGIN`, `Cache-Control: no-cache, no-store, must-revalidate` for `.m3u8`, and `public, max-age=60, immutable` for segments.
- **Cleanup:** Delete stream prefix on `CMD:leaveScreenShare` / `CMD:host` change, plus configure an R2 **24-hour lifecycle expiration rule** as a backstop.

### Discord `/watch` Slash Command (`worker/src/discordInteractions.ts`)
- Replaces persistent `discord.js` gateway bot with a stateless HTTP Interactions endpoint verifying `X-Signature-Ed25519` / `X-Signature-Timestamp` via Web Crypto API.
- On `/watch [video]`, calls Next.js `POST /api/rooms` (with optional internal key) and replies with `${APP_ORIGIN}/watch/<roomId>`.

## UI Architecture with shadcn/ui (Default Styling)

- Initialize shadcn/ui with **default** style, CSS variables enabled, neutral base palette, and `lucide-react` icons.
- Wrap `src/app/layout.tsx` in `next-themes` (`attribute="class"`, `defaultTheme="dark"`, `enableSystem={false}`).
- **Strictly use default shadcn component styling and semantic Tailwind tokens** (`bg-background`, `text-foreground`, `bg-card`, `bg-muted`, `border-border`, `bg-primary`, `text-muted-foreground`, `bg-destructive`). No custom CSS modules (`*.module.css`). Keep custom CSS in `globals.css` limited to minimal player/fullscreen rules (`#playerContainer:fullscreen`).

| Original Feature / Component | Next.js + shadcn/ui Component |
| --- | --- |
| `TopBar`, `NewRoomButton`, `SignInButton`, `ListRoomsButton` | `src/components/layout/TopBar.tsx` (`Button`, `DropdownMenu`, `Avatar`, `Badge`, `Tooltip`) |
| `Home` (3 heroes, feature grids, stepper, Discord bot CTA) | `src/app/page.tsx` (`Card`, `Button`, `Badge`, `Separator`) |
| `Terms`, `Privacy`, `FAQ` | `src/app/{terms,privacy,faq}/page.tsx` |
| `Announce` (GitHub issues banner) | `src/components/layout/AnnounceBanner.tsx` (`Alert`, dismiss `Button`) |
| `ComboBox` (media URL + YouTube search + examples/mediaPath) | `src/components/room/ComboBox.tsx` (`Command` + `Popover` + `ChatVideoCard`) |
| `SearchComponent` / `SearchResult` (StreamPath / YouTube) | `src/components/room/SearchComponent.tsx` (`Select`, `Input`, `Button`, `Card`) |
| `Controls` (play/pause, skip, sync, buffered bar, speed, loop, captions, audio tracks, convert, theater, fullscreen, volume) | `src/components/room/Controls.tsx` (`Button`, `Progress`, `DropdownMenu`, **controlled** `Slider`, `Badge`, `Tooltip`) |
| `Chat` (messages, system cmds, inline images, links, emoji-only sizing, replies, `@emoji-mart/react` reactions, jump-to-bottom) | `src/components/room/Chat.tsx` (`ScrollArea`, `Input`/`Textarea`, `Popover`, `Tooltip`, `Badge`, `Button`) |
| `UserMenu` (owner moderation: delete message(s), kick user) | `src/components/room/UserMenu.tsx` (`DropdownMenu`) |
| `VideoChat` (full-mesh WebRTC, voice/video join, mute, device picker, per-peer volume, speaking indicator) | `src/components/room/VideoChat.tsx` (`Card`, `Avatar`, `Button`, `Popover`, `Select`, `Slider`, `Tooltip`) |
| `Debug` (3 tabs: Overview & Charts, Counts, Active Rooms) | `src/components/debug/DebugDashboard.tsx` (`Tabs`, `Card`, `Table`, `Badge`, `Input`, `ScrollArea`, dynamic `recharts`) |
| `ErrorModal` | `modals/ErrorModal.tsx` (`AlertDialog`, non-dismissible) |
| `PasswordModal` (owner auto-fill from `/api/rooms` + `localStorage`) | `modals/PasswordModal.tsx` (`Dialog`, non-dismissible) |
| `InviteModal` | `modals/InviteModal.tsx` (`Dialog`, read-only `Input` + copy `Button`) |
| `LoginModal` / `CreateModal` / `ResetModal` | `modals/LoginModal.tsx` (`Dialog` + `Tabs`: Sign In / Sign Up / Reset) |
| `ProfileModal` (email verify/change, password reset, Discord link/unlink, Manage Sub, Delete Account) | `modals/ProfileModal.tsx` (`Dialog` + `AlertDialog` for account delete) |
| `SettingsModal` (lock, permanent room, local settings, password, `mediaPath`, disable/clear chat, vanity URL w/ check, title/desc/color) | `modals/SettingsModal.tsx` (`Dialog`, `Switch`, `Input`, `Separator`, `react-colorful` in `Popover`) |
| `PermanentRoomModal` | `modals/PermanentRoomModal.tsx` (`Dialog`, comparison `Table`) |
| `SubscribeModal` ($5/mo Plus vs Free comparison + Stripe Checkout) | `modals/SubscribeModal.tsx` (`Dialog`, `Table`, `Button`) |
| `FileShareModal` (Free P2P, Plus Relay HLS, Plus Direct Range + WebCodecs convert toggle) | `modals/FileShareModal.tsx` (`Dialog`, `Card`, `Checkbox`, `Badge`) |
| `ScreenShareModal` (Free P2P, Plus Relay HLS) | `modals/ScreenShareModal.tsx` (`Dialog`, `Card`, `Badge`) |
| `MultiStreamModal` (multi-file torrent picker with sizes) | `modals/MultiStreamModal.tsx` (`Dialog`, `ScrollArea`, `Button`) |
| `SubtitleModal` (toggle, room URL, `.srt`/`.vtt` upload, OpenSubtitles search & download) | `modals/SubtitleModal.tsx` (`Dialog`, `Switch`, `Input`, `Table`, `Button`) |

## Complete Feature Parity Checklist (Everything Except Virtual Browser)

- **All 7 Media & Streaming Modes:**
  1. YouTube IFrame API (500ms play/pause debounce, captions track toggle, auto-advance on end).
  2. Direct HTTP video (native `<video>` or optional `ClientTranscoder` WebCodecs → fragmented MP4 MSE with lazy `@mediabunny/ac3` decoder and multi-audio track switching).
  3. HLS (`.m3u8` via dynamically imported `hls.js`; native `<video>` fallback on iOS Safari; live vs VOD handling; 5 network retries).
  4. DASH (`.mpd` via dynamically imported `dashjs`; dynamic live-edge seekable detection).
  5. WebTorrent (`magnet:` via dynamically imported `webtorrent` + `public/sw.min.js` Service Worker + `MultiStreamModal` + `/stream?torrent=` server torrent progress polling & `&fileIndex=` auto-advance).
  6. Screen Share (`screenshare://`): P2P `WebRTCPeer` (`signalSS`, stereo/5.1 & Safari `extmap-allow-mixed` SDP handling) AND Plus CMAF HLS Relay (`HlsPublisher` → Worker/R2 `/hls/:streamId/:filename`).
  7. Local File Share (`fileshare://`): P2P MediaStream (`captureStream()`, optional `ClientTranscoder`), Plus Relay Event HLS (`#EXT-X-PLAYLIST-TYPE:EVENT`, infinite window on R2), AND Plus Direct P2P Byte-Range (`#direct`, `P2PRangeServer`/`P2PRangeClient` over `watchparty-file-range` DataChannel feeding `ClientTranscoder` `CustomSource`).
- **Dynamic Playback Sync:** Median leader time when `participants > 2` (else `Math.max`); smooth `min(1 + delta/10, 1.1)` catch-up when `delta > 0.5s` and `playbackRate === 0` (Auto); negative timestamp offset for live streams; `HTMLPlayer.syncSubtitles()` cue offset alignment for sharer/viewer sync.
- **Full-Mesh WebRTC Video Chat:** Deterministic offerer tie-breaker (`selfId < peerId`), shared `WebRTCPeer` (Perfect Negotiation + ICE restart + 8s prune grace period), 450 kbps video cap, separate `<audio>`/`<video>` remote `MediaStream`s, camera-off stops hardware track, `setSinkId` speaker selector, speaking ring (`AnalyserNode` RMS locally; `getSynchronizationSources()` remotely).
- **Subtitles:** Upload `.srt`/`.vtt` (`POST /api/subtitle` → SHA-256 hash, gzipped in Redis, 24h TTL, served from `/api/subtitle/[hash]` with `Content-Security-Policy: sandbox; default-src 'none'` & `X-Content-Type-Options: nosniff`), OpenSubtitles search/download with Redis caching, client `srt-webvtt` conversion, native `<track>` rendering.
- **Playlists:** Add (YouTube metadata enrichment), reorder (`playlistMove`), delete, play now/next, auto-advance on end with duplicate-event guard.
- **Room Persistence, Locking, Vanity URLs & Moderation:** Temporary vs permanent rooms (`FREE_ROOM_LIMIT=1`, `SUBSCRIBER_ROOM_LIMIT=20`), room lock (signed-in users only), password protection, disable chat, `mediaPath` presets, subscriber vanity URLs & custom branding (`roomTitle`, `roomDescription`, `roomTitleColor`), kick user, delete single/user/all chat messages.
- **Billing & Account:** Stripe Checkout (`$5/mo` Plus), Billing Portal, return-URL recording, email sync on Better Auth email update, Discord OAuth linking + REST subscriber role sync, account deletion cleaning up owned rooms & records.
- **ICE / TURN:** `GET /api/ice-servers?roomId=...` returning STUN + custom TURN for free rooms, and Cloudflare Realtime ephemeral TURN credentials (24h TTL, cached 1h with inflight dedupe) for subscriber rooms.
- **Scheduled Jobs (Vercel Schedules in `vercel.ts`):** `/api/schedules/cleanup` (every 5–15 min), `/api/schedules/sync-subs` (every 1–5 min), `/api/schedules/time-series` (every 5 min).
- **Observability:** `/api/stats`, `/api/time-series`, and `/debug` dashboard.

## Implementation Rules, Invariants & Legacy Bugs to Fix

### Platform & Build Rules
- **No Edge runtime on Next.js:** Use the default Node.js runtime on Fluid Compute for all Next.js routes and middleware (do not add `export const runtime = "edge"`). Streaming and Web Crypto APIs work on Node.js.
- **Client/Server boundaries:** Mark interactive/media components `"use client"`. Dynamically import heavy/browser-only libraries (`webtorrent`, `hls.js`, `dashjs`, `mediabunny`, `@mediabunny/ac3`, `recharts`) inside handlers or `next/dynamic(..., { ssr: false })`.
- **WebTorrent alias & external packages:** Configure `next.config.ts` to alias `webtorrent` to `"webtorrent/dist/webtorrent.min.js"`, set `serverExternalPackages: ["mongodb", "ioredis", "nodemailer"]`, and keep `public/sw.min.js` intact.
- **Subtitle body limit:** Vercel Functions cap request/response bodies at `4.5 MB`; `POST /api/subtitle` (`<= 1 MB`) fits well under the cap. HLS segments (`<= 10 MiB`) go straight to Cloudflare Workers + R2, bypassing Vercel completely.
- **Zero Node APIs in `worker/`:** Only use Web Standard APIs (`fetch`, `crypto.subtle`, `WebSocketPair`, `ReadableStream`) and Cloudflare bindings (`DurableObject`, `R2Bucket`).

### Preserved Invariants
- **`roomId` leading `/` invariant:** MongoDB `rooms.roomId` and `RoomDO` protocol keys consistently use a leading `/` (e.g. `"/happy-cat-run"`).
- **Fullscreen caption target:** Fullscreen `#playerContainer` (not `#leftVideo`) so native `<track>` captions remain visible in Firefox/Safari.
- **`words/*.txt` constraints:** Never add trailing newlines to `words/{adjectives,nouns,verbs}.txt` (and filter empty lines defensively).
- **Env var typing:** Coerce numeric env vars with `Number(...)`.

### Legacy WatchParty Bugs to Fix in This Build
1. **`redis.ts` `expireat` units:** Pass Unix **seconds** (`Math.floor(ms / 1000)`), not milliseconds.
2. **`REC:getRoomState` password leak:** Only include room `password` when `isOwner === true`.
3. **React lifecycle & state hygiene:** Clean up `fullscreenchange`, `keydown`, and `CMD:ts` interval in `useEffect`; update `Chat` messages/reactions immutably; run `/create` inside `useEffect` (not render); use a controlled shadcn `Slider` in `Controls` (no `key={controlsTimestamp}` remount hack).
4. **No hardcoded production auth fallbacks:** Gate self-host bypass behind explicit `AUTH_DISABLED=true`.
5. **Pooled database connection:** Use the pooled `MongoClient` singleton with automatic reconnection rather than a single unpooled connection.
6. **Dirty-flagged room persistence:** Flush `RoomDO` snapshots to MongoDB via debounced `alarm()` when dirty and on last disconnect, rather than unconditionally writing every active room every `1000ms`.
7. **Schedule endpoint security:** Verify Vercel Schedule / internal auth headers (`CRON_SECRET` / `INTERNAL_SYNC_SECRET`) using timing-safe comparison on `/api/schedules/*` and `/api/internal/*`.
