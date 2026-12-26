# WatchParty

![screenshot](./public/screenshot4.png)

A synchronized multi-user video watching app built on **Next.js (App Router) + MongoDB + Better Auth + Resend/Nodemailer + shadcn/ui (default styling) + Cloudflare Workers (Durable Objects + R2)**.

> **Branch Note:** This branch (`nextjs-watch`) runs the zero-VPS Next.js + Cloudflare Workers stack (Virtual Browser is intentionally dropped for now). The original Vite + Express + PostgreSQL + Firebase + Mantine repository is preserved on branch `main`.

## Features

- Synchronized playback (play, pause, seek, speed, loop, auto-sync catch-up)
- Supported media sources:
  - YouTube videos & playlists
  - Direct HTTP videos (with optional browser WebCodecs conversion via Mediabunny & `@mediabunny/ac3`)
  - HLS (`.m3u8`) & DASH (`.mpd`) streams
  - Magnet links (via WebTorrent + `public/sw.min.js`)
  - Screen sharing (P2P WebRTC or Plus CMAF HLS Relay on Cloudflare R2)
  - Local file sharing (P2P MediaStream, Plus Event HLS Relay on R2, or Plus Direct P2P byte-range)
- Real-time chat with replies, emoji reactions, inline images, and owner moderation
- Full-mesh WebRTC voice & video chat with device picker and speaking indicator
- Subtitles (`.srt`/`.vtt` upload + OpenSubtitles search & download)
- Permanent rooms, room locking, passwords, custom vanity URLs & branding, and Stripe Plus billing
- Stateless Discord `/watch` slash command & REST subscriber role sync
- `/debug` observability dashboard

## Quick Start (Local Development)

1. Install dependencies with `pnpm`:
   ```bash
   pnpm install
   ```
2. Copy `.env.example` to `.env.local` and set `MONGODB_URI`, `BETTER_AUTH_SECRET`, `ROOM_TOKEN_SECRET`, and `INTERNAL_SYNC_SECRET`.
3. Create `worker/.dev.vars` with matching `ROOM_TOKEN_SECRET` and `INTERNAL_SYNC_SECRET`.
4. Run the Cloudflare Worker and Next.js dev server in two terminals:
   ```bash
   pnpm dev:worker   # http://localhost:8787
   pnpm dev          # http://localhost:3000
   ```

## Scripts

```bash
pnpm dev                 # Next.js dev server
pnpm build               # Production Next.js build
pnpm typecheck           # Typecheck app + shared
pnpm dev:worker          # Local Cloudflare Worker (Durable Objects + R2)
pnpm deploy:worker       # Deploy Cloudflare Worker
pnpm typecheck:worker    # Typecheck worker/
```

## Deployment

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the full step-by-step guide covering MongoDB Atlas, Upstash Redis (optional), Resend / Nodemailer SMTP, Cloudflare Workers (`RoomDO` + R2 HLS Relay + Discord `/watch`), and Vercel (Next.js + Cron Schedules).

## Tech Stack

- **App & Data Plane (Vercel):** Next.js App Router, TypeScript, MongoDB, Better Auth, Resend / Nodemailer, shadcn/ui, Tailwind CSS, Stripe, optional Upstash Redis
- **Realtime & Relay Plane (Cloudflare Workers):** Durable Objects (`RoomDO`, SQLite + WebSocket Hibernation), R2 (`HLS_BUCKET`), HTTP Interactions (Ed25519), Realtime TURN
- **Client Media:** Mediabunny (WebCodecs), WebTorrent, `hls.js`, `dashjs`, `srt-webvtt`, WebRTC
