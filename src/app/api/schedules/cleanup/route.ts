import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { timingSafeEqualStr } from "@/lib/room-token";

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
  if (!isMongoConfigured()) {
    return Response.json({ deleted: 0 });
  }
  const { rooms } = await getCollections();
  const cutoff = new Date(Date.now() - 86400 * 1000);
  const result = await rooms.deleteMany({
    owner: null,
    $or: [{ lastUpdateTime: { $lt: cutoff } }, { lastUpdateTime: null as never }],
  });
  return Response.json({ deleted: result.deletedCount });
}
