import { z } from "zod";
import { getSessionFromHeaders } from "@/lib/auth";
import { serverConfig } from "@/lib/config";
import { makeRoomName } from "@/lib/moniker";
import { getCollections, isMongoConfigured, type RoomDoc } from "@/lib/mongodb";
import { redisCount } from "@/lib/redis";
import { getYoutubeVideoId, searchYoutube } from "@/lib/youtube";
import type { PlaylistVideo } from "@shared/types";

const createRoomSchema = z.object({
  video: z.string().max(20_000).optional(),
  playlist: z.array(z.string().max(5000)).max(25).optional(),
});

export async function GET(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return Response.json([]);
  }
  const { rooms } = await getCollections();
  const list = await rooms
    .find(
      { owner: session.user.id },
      { projection: { roomId: 1, vanity: 1, password: 1, roomTitle: 1 } }
    )
    .sort({ creationTime: -1 })
    .toArray();

  return Response.json(
    list.map((r) => ({
      roomId: r.roomId,
      vanity: r.vanity,
      password: r.password,
      roomTitle: r.roomTitle,
    }))
  );
}

export async function POST(request: Request) {
  const raw = await request.json().catch(() => ({}));
  const parsed = createRoomSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const video = parsed.data.video ?? "";
  const playlistUrls = parsed.data.playlist ?? [];
  const playlist: PlaylistVideo[] = [];

  for (const url of playlistUrls) {
    if (getYoutubeVideoId(url)) {
      const items = await searchYoutube(url).catch(() => []);
      if (items[0]) {
        playlist.push({ ...items[0], url });
        continue;
      }
    }
    playlist.push({ url, name: url, duration: 0, type: "file" });
  }

  if (!isMongoConfigured()) {
    const slug = makeRoomName();
    return Response.json({ name: `/${slug}` });
  }

  const { rooms } = await getCollections();
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = makeRoomName();
    const roomId = `/${slug}`;
    const now = new Date();
    const doc: RoomDoc = {
      roomId,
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
        video,
        videoTS: 0,
        paused: Boolean(video),
        subtitle: "",
        loop: false,
        playbackRate: 0,
        lock: "",
        playlist,
        chat: [],
        nameMap: {},
        pictureMap: {},
      },
    };
    try {
      await rooms.insertOne(doc);
      await redisCount("roomsCreated");
      return Response.json({ name: roomId });
    } catch (err) {
      const code = (err as { code?: number }).code;
      if (code !== 11000) {
        console.error("[POST /api/rooms] error:", err);
        return Response.json(
          { error: "Failed to create room" },
          { status: 500 }
        );
      }
    }
  }

  return Response.json(
    { error: "Could not allocate unique room name" },
    { status: 500 }
  );
}

export async function DELETE(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session?.user && !serverConfig.AUTH_DISABLED) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const rawRoomId = searchParams.get("roomId");
  if (!rawRoomId) {
    return Response.json({ error: "Missing roomId" }, { status: 400 });
  }
  if (!isMongoConfigured()) {
    return new Response(null, { status: 204 });
  }
  const normalized = rawRoomId.startsWith("/") ? rawRoomId : `/${rawRoomId}`;
  const { rooms } = await getCollections();
  await rooms.deleteOne({
    roomId: normalized,
    owner: session?.user?.id ?? null,
  });
  return new Response(null, { status: 204 });
}
