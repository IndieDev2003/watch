import type { HlsTokenClaims } from "@shared/types";
import type { Env } from "./env";
import { verifyJwt } from "./jwt";

const MAX_HLS_FILE_BYTES = 10 * 1024 * 1024;
const FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(m3u8|m4s|mp4|ts)$/;
const STREAM_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

function corsHeaders(appOrigin: string): HeadersInit {
  return {
    "Access-Control-Allow-Origin": appOrigin || "*",
    "Access-Control-Allow-Methods": "GET, HEAD, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function contentTypeFor(filename: string): string {
  if (filename.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
  if (filename.endsWith(".m4s") || filename.endsWith(".mp4")) return "video/mp4";
  if (filename.endsWith(".ts")) return "video/mp2t";
  return "application/octet-stream";
}

function isValidFilename(filename: string): boolean {
  return (
    filename.length <= 128 &&
    !filename.includes("..") &&
    FILENAME_REGEX.test(filename)
  );
}

export async function handleHlsRequest(
  request: Request,
  env: Env,
  streamId: string,
  filename: string
): Promise<Response> {
  const headers = corsHeaders(env.APP_ORIGIN);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (!STREAM_ID_REGEX.test(streamId) || !isValidFilename(filename)) {
    return new Response("Invalid HLS path", { status: 400, headers });
  }

  const key = `hls/${streamId}/${filename}`;

  if (request.method === "PUT") {
    const authHeader = request.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response("Missing bearer token", { status: 403, headers });
    }
    const token = authHeader.slice(7).trim();
    const claims = await verifyJwt<HlsTokenClaims>(
      token,
      env.ROOM_TOKEN_SECRET
    );
    if (!claims || claims.streamId !== streamId) {
      return new Response("Invalid HLS publish token", { status: 403, headers });
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_HLS_FILE_BYTES) {
      return new Response("Payload too large", { status: 413, headers });
    }

    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_HLS_FILE_BYTES) {
      return new Response("Payload too large", { status: 413, headers });
    }

    await env.HLS_BUCKET.put(key, body, {
      httpMetadata: {
        contentType: contentTypeFor(filename),
      },
    });
    return new Response(null, { status: 204, headers });
  }

  if (request.method === "GET" || request.method === "HEAD") {
    const obj = await env.HLS_BUCKET.get(key);
    if (!obj) {
      return new Response("Not found", { status: 404, headers });
    }
    const cacheControl = filename.endsWith(".m3u8")
      ? "no-cache, no-store, must-revalidate"
      : "public, max-age=60, immutable";
    const respHeaders: Record<string, string> = {
      ...(headers as Record<string, string>),
      "Content-Type": obj.httpMetadata?.contentType ?? contentTypeFor(filename),
      "Cache-Control": cacheControl,
    };
    if (request.method === "HEAD") {
      return new Response(null, { status: 200, headers: respHeaders });
    }
    return new Response(obj.body, { status: 200, headers: respHeaders });
  }

  return new Response("Method not allowed", { status: 405, headers });
}

export async function deleteHlsPrefix(
  bucket: R2Bucket,
  streamId: string
): Promise<void> {
  if (!STREAM_ID_REGEX.test(streamId)) return;
  const prefix = `hls/${streamId}/`;
  let cursor: string | undefined;
  do {
    const list = await bucket.list({ prefix, cursor });
    if (list.objects.length > 0) {
      await bucket.delete(list.objects.map((o) => o.key));
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
}
