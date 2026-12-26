import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { getRedis } from "@/lib/redis";
import { timingSafeEqualStr } from "@/lib/room-token";
import { collectStats } from "@/lib/stats";
import type { TimeSeriesEntry } from "@shared/types";

function checkCronAuth(request: Request): boolean {
  if (!serverConfig.CRON_SECRET) return true;
  const auth = request.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  return timingSafeEqualStr(auth.slice(7).trim(), serverConfig.CRON_SECRET);
}

export async function GET(request: Request) {
  if (!checkCronAuth(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const stats = await collectStats();
  const entry: TimeSeriesEntry = {
    timestamp: stats.timestamp,
    totalRooms: stats.totalRooms,
    permanentRooms: stats.permanentRooms,
    activeSubscribers: stats.activeSubscribers,
    activeUsers24h: stats.activeUsers24h,
    counts: stats.counts,
  };

  const redis = getRedis();
  if (redis) {
    await redis.rpush("timeSeries", JSON.stringify(entry));
    await redis.ltrim("timeSeries", -289, -1);
  } else if (isMongoConfigured()) {
    const { timeSeries } = await getCollections();
    await timeSeries.insertOne({ timestamp: new Date(), snapshot: entry });
    const oldDocs = await timeSeries
      .find({}, { projection: { _id: 1 } })
      .sort({ timestamp: -1 })
      .skip(289)
      .toArray();
    if (oldDocs.length > 0) {
      await timeSeries.deleteMany({
        _id: { $in: oldDocs.map((d) => d._id) },
      });
    }
  }

  return Response.json({ ok: true, entry });
}
