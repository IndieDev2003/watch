import type { StatsResponse } from "@shared/types";
import { getCollections, isMongoConfigured } from "./mongodb";
import { getRedis, getRedisCountDay, getRedisCountDayDistinct } from "./redis";

const TRACKED_METRICS = [
  "roomsCreated",
  "subtitleUploads",
  "accountDeletes",
  "tokenMints",
];

export async function collectStats(): Promise<StatsResponse> {
  const counts: Record<string, number> = {};
  for (const m of TRACKED_METRICS) {
    counts[m] = await getRedisCountDay(m);
  }
  counts.uniqueRoomsTokened = await getRedisCountDayDistinct("tokenRoomIds");

  let totalRooms = 0;
  let permanentRooms = 0;
  let activeSubscribers = 0;
  let activeUsers24h = 0;
  let dbSizeBytes: number | undefined;
  let roomsList: StatsResponse["rooms"] = [];

  if (isMongoConfigured()) {
    const { db, rooms, subscribers, activeUsers } = await getCollections();
    const cutoff7d = new Date(Date.now() - 7 * 86400 * 1000);
    const cutoff24h = new Date(Date.now() - 86400 * 1000);

    const [tRooms, pRooms, subs, active24, recentRooms, dbStats] =
      await Promise.all([
        rooms.countDocuments({}),
        rooms.countDocuments({ owner: { $ne: null } }),
        subscribers.countDocuments({ status: { $in: ["active", "trialing"] } }),
        activeUsers.countDocuments({ lastActiveTime: { $gte: cutoff24h } }),
        rooms
          .find({ lastUpdateTime: { $gte: cutoff7d } })
          .sort({ lastUpdateTime: -1 })
          .limit(100)
          .toArray(),
        db.stats().catch(() => null),
      ]);

    totalRooms = tRooms;
    permanentRooms = pRooms;
    activeSubscribers = subs;
    activeUsers24h = active24;
    dbSizeBytes = dbStats?.dataSize;
    roomsList = recentRooms.map((r) => ({
      roomId: r.roomId,
      owner: r.owner,
      vanity: r.vanity,
      isSubRoom: r.isSubRoom,
      video: r.data?.video ?? "",
      lastUpdateTime: r.lastUpdateTime.toISOString(),
    }));
  }

  let redisMemoryBytes: number | undefined;
  const redis = getRedis();
  if (redis) {
    try {
      const info = await redis.info("memory");
      const match = info.match(/used_memory:(\d+)/);
      if (match) redisMemoryBytes = Number(match[1]);
    } catch {
      // Ignore
    }
  }

  return {
    timestamp: new Date().toISOString(),
    dbSizeBytes,
    redisMemoryBytes,
    counts,
    rooms: roomsList,
    totalRooms,
    permanentRooms,
    activeSubscribers,
    activeUsers24h,
  };
}
