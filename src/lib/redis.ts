import Redis from "ioredis";
import { serverConfig } from "./config";

const globalForRedis = globalThis as typeof globalThis & {
  __wpRedis?: Redis | null;
};

export function getRedis(): Redis | null {
  if (!serverConfig.REDIS_URL) return null;
  if (globalForRedis.__wpRedis === undefined) {
    try {
      const client = new Redis(serverConfig.REDIS_URL, {
        maxRetriesPerRequest: 2,
        lazyConnect: false,
      });
      client.on("error", (err) => {
        console.error("[redis] error:", err.message);
      });
      globalForRedis.__wpRedis = client;
    } catch (err) {
      console.error("[redis] init failed:", err);
      globalForRedis.__wpRedis = null;
    }
  }
  return globalForRedis.__wpRedis;
}

function getStartOfHourUnixSeconds(date = new Date()): number {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export async function redisCount(metric: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  const now = new Date();
  const dayKey = `count:${metric}:${getUtcDayKey(now)}`;
  const expireAtSeconds = getStartOfHourUnixSeconds(now) + 86400 * 7;
  try {
    await redis.incr(dayKey);
    await redis.expireat(dayKey, expireAtSeconds);
  } catch (err) {
    console.error("[redisCount] failed:", err);
  }
}

export async function getRedisCountDay(
  metric: string,
  date = new Date()
): Promise<number> {
  const redis = getRedis();
  if (!redis) return 0;
  try {
    const val = await redis.get(`count:${metric}:${getUtcDayKey(date)}`);
    return Number(val ?? 0);
  } catch {
    return 0;
  }
}

export async function redisCountDistinct(
  metric: string,
  value: string
): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  const now = new Date();
  const dayKey = `hll:${metric}:${getUtcDayKey(now)}`;
  const expireAtSeconds = getStartOfHourUnixSeconds(now) + 86400 * 7;
  try {
    await redis.pfadd(dayKey, value);
    await redis.expireat(dayKey, expireAtSeconds);
  } catch (err) {
    console.error("[redisCountDistinct] failed:", err);
  }
}

export async function getRedisCountDayDistinct(
  metric: string,
  date = new Date()
): Promise<number> {
  const redis = getRedis();
  if (!redis) return 0;
  try {
    return await redis.pfcount(`hll:${metric}:${getUtcDayKey(date)}`);
  } catch {
    return 0;
  }
}

export const betterAuthSecondaryStorage = {
  get: async (key: string) => {
    const redis = getRedis();
    if (!redis) return null;
    return await redis.get(`ba:${key}`);
  },
  set: async (key: string, value: string, ttl?: number) => {
    const redis = getRedis();
    if (!redis) return;
    if (ttl) {
      await redis.set(`ba:${key}`, value, "EX", ttl);
    } else {
      await redis.set(`ba:${key}`, value);
    }
  },
  delete: async (key: string) => {
    const redis = getRedis();
    if (!redis) return;
    await redis.del(`ba:${key}`);
  },
  getAndDelete: async (key: string) => {
    const redis = getRedis();
    if (!redis) return null;
    const val = await redis.get(`ba:${key}`);
    if (val !== null) {
      await redis.del(`ba:${key}`);
    }
    return val;
  },
  increment: async (key: string, amount = 1, ttl?: number) => {
    const redis = getRedis();
    if (!redis) return amount;
    const next = await redis.incrby(`ba:${key}`, amount);
    if (ttl) {
      await redis.expire(`ba:${key}`, ttl);
    }
    return next;
  },
};
