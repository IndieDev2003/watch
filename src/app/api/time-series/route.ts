import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { getRedis } from "@/lib/redis";
import { timingSafeEqualStr } from "@/lib/room-token";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key") ?? "";
  if (
    serverConfig.STATS_KEY &&
    !timingSafeEqualStr(key, serverConfig.STATS_KEY)
  ) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const redis = getRedis();
  if (redis) {
    const items = await redis.lrange("timeSeries", 0, -1);
    return Response.json(items.map((i) => JSON.parse(i)));
  }

  if (isMongoConfigured()) {
    const { timeSeries } = await getCollections();
    const docs = await timeSeries
      .find({})
      .sort({ timestamp: -1 })
      .limit(289)
      .toArray();
    return Response.json(docs.reverse().map((d) => d.snapshot));
  }

  return Response.json([]);
}
