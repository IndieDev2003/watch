import { serverConfig } from "@/lib/config";
import { timingSafeEqualStr } from "@/lib/room-token";
import { collectStats } from "@/lib/stats";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key") ?? "";
  if (
    serverConfig.STATS_KEY &&
    !timingSafeEqualStr(key, serverConfig.STATS_KEY)
  ) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const stats = await collectStats();
  return Response.json(stats);
}
