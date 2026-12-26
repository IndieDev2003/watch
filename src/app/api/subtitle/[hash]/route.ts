import { gunzipSync } from "node:zlib";
import { getRedis } from "@/lib/redis";

const HASH_RE = /^[0-9a-f]{64}$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ hash: string }> }
) {
  const { hash } = await context.params;
  if (!HASH_RE.test(hash)) {
    return new Response("Invalid subtitle hash", { status: 400 });
  }

  const redis = getRedis();
  if (!redis) {
    return new Response("Redis unavailable", { status: 503 });
  }

  const gzipped = await redis.getBuffer(`subtitle:${hash}`);
  if (!gzipped) {
    return new Response("Not found", { status: 404 });
  }

  await redis.expire(`subtitle:${hash}`, 86400);
  const plain = gunzipSync(gzipped);

  return new Response(plain, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
