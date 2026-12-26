export interface Env {
  ROOM_DO: DurableObjectNamespace;
  HLS_BUCKET: R2Bucket;
  ROOM_TOKEN_SECRET: string;
  INTERNAL_SYNC_SECRET: string;
  DISCORD_PUBLIC_KEY?: string;
  APP_ORIGIN: string;
  WORKER_ORIGIN: string;
  ROOM_CAPACITY?: string;
  ROOM_CAPACITY_SUB?: string;
}
