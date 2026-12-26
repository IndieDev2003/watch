import { z } from "zod";
import { getSessionFromHeaders } from "@/lib/auth";
import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured, type RoomDoc } from "@/lib/mongodb";
import { getRedis, redisCount, redisCountDistinct } from "@/lib/redis";
import { mintRoomToken, timingSafeEqualStr } from "@/lib/room-token";
import { getIsSubscriberByUserId } from "@/lib/stripe";

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const tokenRequestSchema = z.object({
  roomId: z.string().min(1).max(200),
  clientId: z.string().regex(UUID_V4_RE),
  sessionId: z.string().min(16).max(200),
  password: z.string().max(100).optional(),
});

export async function POST(request: Request) {
  const raw = await request.json().catch(() => null);
  const parsed = tokenRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid token request" }, { status: 400 });
  }

  const normalizedRoomId = parsed.data.roomId.startsWith("/")
    ? parsed.data.roomId
    : `/${parsed.data.roomId}`;

  // Guest session anti-spoofing in Redis (7d TTL)
  const redis = getRedis();
  if (redis) {
    const key = `session:${parsed.data.clientId}`;
    const claimed = await redis.set(
      key,
      parsed.data.sessionId,
      "EX",
      60 * 60 * 24 * 7,
      "NX"
    );
    if (!claimed) {
      const existing = await redis.get(key);
      if (existing && !timingSafeEqualStr(existing, parsed.data.sessionId)) {
        return Response.json({ error: "Incorrect sessionId" }, { status: 403 });
      }
      await redis.expire(key, 60 * 60 * 24 * 7);
    }
  }

  const session = await getSessionFromHeaders(request.headers);
  const userId = session?.user?.id ?? null;
  const isSub = serverConfig.AUTH_DISABLED
    ? true
    : await getIsSubscriberByUserId(userId);

  let room: RoomDoc | null = null;
  if (isMongoConfigured()) {
    const { rooms } = await getCollections();
    room = await rooms.findOne({ roomId: normalizedRoomId });
    if (!room) {
      // Lazily create room if someone visits /watch/<slug> directly
      const now = new Date();
      const fresh: RoomDoc = {
        roomId: normalizedRoomId,
        creationTime: now,
        lastUpdateTime: now,
        password: null,
        owner: null,
        vanity: null,
        vanityLower: null,
        isChatDisabled: false,
        isSubRoom: false,
        roomTitle: null,
        roomDescription: null,
        roomTitleColor: null,
        mediaPath: null,
        data: {
          video: "",
          videoTS: 0,
          paused: false,
          subtitle: "",
          loop: false,
          playbackRate: 0,
          lock: "",
          playlist: [],
          chat: [],
          nameMap: {},
          pictureMap: {},
        },
      };
      try {
        await rooms.insertOne(fresh);
        room = fresh;
      } catch {
        room = await rooms.findOne({ roomId: normalizedRoomId });
      }
    }
  }

  if (
    room?.password &&
    (!parsed.data.password ||
      !timingSafeEqualStr(parsed.data.password, room.password))
  ) {
    return Response.json({ error: "password" }, { status: 403 });
  }

  const isOwner = Boolean(userId && room?.owner === userId);
  const token = await mintRoomToken({
    roomId: normalizedRoomId,
    clientId: parsed.data.clientId,
    userId,
    isSub,
    isOwner,
  });

  await Promise.all([
    redisCount("tokenMints"),
    redisCountDistinct("tokenRoomIds", normalizedRoomId),
  ]);

  const slug = normalizedRoomId.replace(/^\/+/, "");
  const wsBase = serverConfig.NEXT_PUBLIC_WORKER_WS_URL.replace(/\/+$/, "");

  return Response.json({
    token,
    wsUrl: `${wsBase}/rooms/${encodeURIComponent(slug)}/ws`,
    roomMeta: room
      ? {
          roomId: room.roomId,
          owner: room.owner,
          vanity: room.vanity,
          isChatDisabled: room.isChatDisabled,
          isSubRoom: room.isSubRoom,
          roomTitle: room.roomTitle,
          roomDescription: room.roomDescription,
          roomTitleColor: room.roomTitleColor,
          mediaPath: room.mediaPath,
          hasPassword: Boolean(room.password),
          ...(isOwner && room.password ? { password: room.password } : {}),
        }
      : null,
    initialSnapshot: room?.data ?? null,
  });
}
