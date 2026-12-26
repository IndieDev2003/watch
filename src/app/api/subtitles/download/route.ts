import crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import { serverConfig } from "@/lib/config";
import { getRedis } from "@/lib/redis";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fileId = searchParams.get("file_id");
  if (!fileId || !serverConfig.OPENSUBTITLES_KEY) {
    return Response.json({ error: "Unavailable" }, { status: 400 });
  }

  const res = await fetch("https://api.opensubtitles.com/api/v1/download", {
    method: "POST",
    headers: {
      "Api-Key": serverConfig.OPENSUBTITLES_KEY,
      "Content-Type": "application/json",
      "User-Agent": "WatchParty v1.0",
    },
    body: JSON.stringify({ file_id: Number(fileId) }),
  });

  if (!res.ok) {
    return Response.json({ error: "Download failed" }, { status: 502 });
  }
  const data = (await res.json()) as { link?: string };
  if (!data.link) {
    return Response.json({ error: "No link returned" }, { status: 502 });
  }

  const redis = getRedis();
  if (!redis) {
    return Response.json({ link: data.link });
  }

  const fileRes = await fetch(data.link);
  if (!fileRes.ok) {
    return Response.json({ link: data.link });
  }
  const buf = Buffer.from(await fileRes.arrayBuffer());
  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  await redis.set(`subtitle:${hash}`, gzipSync(buf), "EX", 86400);
  return Response.json({ link: `/api/subtitle/${hash}` });
}
