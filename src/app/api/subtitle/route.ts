import crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import { getRedis, redisCount } from "@/lib/redis";

const MAX_SUBTITLE_BYTES = 1_000_000;

export async function POST(request: Request) {
  const redis = getRedis();
  if (!redis) {
    return Response.json(
      { error: "Subtitle storage requires Redis" },
      { status: 503 }
    );
  }

  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_SUBTITLE_BYTES) {
    return Response.json(
      { error: "Subtitle file must be between 1 byte and 1 MB" },
      { status: 400 }
    );
  }

  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  const gzipped = gzipSync(buf);
  await redis.set(`subtitle:${hash}`, gzipped, "EX", 86400);
  await redisCount("subtitleUploads");

  return Response.json({ hash });
}
