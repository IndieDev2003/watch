export const serverConfig = {
  MONGODB_URI: process.env.MONGODB_URI ?? "",
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME ?? "watchparty",
  REDIS_URL: process.env.REDIS_URL ?? "",
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
  BETTER_AUTH_URL:
    process.env.BETTER_AUTH_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000",
  BETTER_AUTH_TRUSTED_ORIGINS: (
    process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? ""
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  AUTH_DISABLED: process.env.AUTH_DISABLED === "true",
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
  FACEBOOK_CLIENT_ID: process.env.FACEBOOK_CLIENT_ID ?? "",
  FACEBOOK_CLIENT_SECRET: process.env.FACEBOOK_CLIENT_SECRET ?? "",
  DISCORD_CLIENT_ID: process.env.DISCORD_CLIENT_ID ?? "",
  DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET ?? "",
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER ?? "auto",
  EMAIL_FROM: process.env.EMAIL_FROM ?? "WatchParty <onboarding@resend.dev>",
  RESEND_API_KEY: process.env.RESEND_API_KEY ?? "",
  SMTP_HOST: process.env.SMTP_HOST ?? "",
  SMTP_PORT: Number(process.env.SMTP_PORT ?? 587),
  SMTP_SECURE: process.env.SMTP_SECURE === "true",
  SMTP_USER: process.env.SMTP_USER ?? "",
  SMTP_PASS: process.env.SMTP_PASS ?? "",
  ROOM_TOKEN_SECRET:
    process.env.ROOM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    "dev-room-token-secret-change-in-production-32chars",
  INTERNAL_SYNC_SECRET:
    process.env.INTERNAL_SYNC_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    "dev-internal-sync-secret-change-in-production",
  CRON_SECRET: process.env.CRON_SECRET ?? "",
  NEXT_PUBLIC_APP_URL:
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  NEXT_PUBLIC_WORKER_URL:
    process.env.NEXT_PUBLIC_WORKER_URL ?? "http://localhost:8787",
  NEXT_PUBLIC_WORKER_WS_URL:
    process.env.NEXT_PUBLIC_WORKER_WS_URL ?? "ws://localhost:8787",
  NEXT_PUBLIC_STREAM_PATH: process.env.NEXT_PUBLIC_STREAM_PATH ?? "",
  ROOM_CAPACITY: Number(process.env.ROOM_CAPACITY ?? 0),
  ROOM_CAPACITY_SUB: Number(process.env.ROOM_CAPACITY_SUB ?? 0),
  FREE_ROOM_LIMIT: Number(process.env.FREE_ROOM_LIMIT ?? 1),
  SUBSCRIBER_ROOM_LIMIT: Number(process.env.SUBSCRIBER_ROOM_LIMIT ?? 20),
  BETA_USER_EMAILS: (process.env.BETA_USER_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  STATS_KEY: process.env.STATS_KEY ?? "",
  YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY ?? "",
  OPENSUBTITLES_KEY: process.env.OPENSUBTITLES_KEY ?? "",
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? "",
  STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID ?? "",
  DISCORD_ADMIN_BOT_TOKEN: process.env.DISCORD_ADMIN_BOT_TOKEN ?? "",
  DISCORD_ADMIN_BOT_SERVER_ID: process.env.DISCORD_ADMIN_BOT_SERVER_ID ?? "",
  DISCORD_ADMIN_BOT_SUB_ROLE_ID:
    process.env.DISCORD_ADMIN_BOT_SUB_ROLE_ID ?? "",
  CLOUDFLARE_TURN_KEY_ID: process.env.CLOUDFLARE_TURN_KEY_ID ?? "",
  CLOUDFLARE_TURN_API_TOKEN: process.env.CLOUDFLARE_TURN_API_TOKEN ?? "",
  CUSTOM_TURN_URL: process.env.CUSTOM_TURN_URL ?? "",
  CUSTOM_TURN_USERNAME: process.env.CUSTOM_TURN_USERNAME ?? "",
  CUSTOM_TURN_CREDENTIAL: process.env.CUSTOM_TURN_CREDENTIAL ?? "",
};
