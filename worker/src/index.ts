import type { RoomTokenClaims } from "@shared/types";
import { handleDiscordInteraction } from "./discordInteractions";
import type { Env } from "./env";
import { handleHlsRequest } from "./hlsRelay";
import { verifyJwt } from "./jwt";
export { RoomDO } from "./roomDO";

function corsHeaders(origin: string): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(env.APP_ORIGIN) });
    }

    if (path === "/health") {
      return Response.json(
        { ok: true, service: "watchparty-realtime" },
        { headers: corsHeaders(env.APP_ORIGIN) }
      );
    }

    // Discord stateless HTTP interactions endpoint
    if (path === "/discord/interactions") {
      return handleDiscordInteraction(request, env);
    }

    // HLS relay: /hls/:streamId/:filename
    const hlsMatch = path.match(/^\/hls\/([^/]+)\/([^/]+)$/);
    if (hlsMatch) {
      return handleHlsRequest(
        request,
        env,
        decodeURIComponent(hlsMatch[1]),
        decodeURIComponent(hlsMatch[2])
      );
    }

    // WebSocket room endpoint: /rooms/:roomId/ws?token=...
    const roomWsMatch = path.match(/^\/rooms\/([^/]+)\/ws$/);
    if (roomWsMatch) {
      const token = url.searchParams.get("token");
      if (!token) {
        return new Response("Missing token", { status: 401 });
      }
      const claims = await verifyJwt<RoomTokenClaims>(
        token,
        env.ROOM_TOKEN_SECRET
      );
      if (!claims) {
        return new Response("Invalid or expired token", { status: 401 });
      }
      const requestedSlug = decodeURIComponent(roomWsMatch[1]);
      const normalizedRoomId = requestedSlug.startsWith("/")
        ? requestedSlug
        : `/${requestedSlug}`;
      if (claims.roomId !== normalizedRoomId) {
        return new Response("Token room mismatch", { status: 403 });
      }

      const id = env.ROOM_DO.idFromName(normalizedRoomId);
      const stub = env.ROOM_DO.get(id);
      const headers = new Headers(request.headers);
      headers.set("X-Room-Claims", JSON.stringify(claims));
      return stub.fetch(new Request(request.url, { method: "GET", headers }));
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
